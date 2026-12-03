<?php

namespace App\Http\Controllers;

use App\Models\Setting;
use App\Models\TeamMember;
use App\Services\ProfileSecurityService;
use App\Services\TeamService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Inertia\Inertia;

class ProfileController extends Controller
{
    public function page(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return redirect('/admin/login');
        }

        return Inertia::render('Admin/Profile', [
            'initialProfile' => ProfileSecurityService::getProfileForSession($session),
        ]);
    }

    public function show(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        return response()->json([
            'profile' => ProfileSecurityService::getProfileForSession($session),
        ]);
    }

    private function verifyPasswordForSession(array $session, string $plainPassword): bool
    {
        if ($plainPassword === '') {
            return false;
        }
        if (($session['role'] ?? '') === 'super_admin') {
            $setting = Setting::find('admin_password');
            return $setting ? password_verify($plainPassword, $setting->value) : false;
        }
        $member = TeamMember::find($session['id'] ?? '');
        return $member ? password_verify($plainPassword, $member->passwordHash) : false;
    }

    public function updateInfo(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $role = $session['role'];
        $accountId = $role === 'super_admin' ? 'super_admin' : (string) $session['id'];
        $cacheKey = "email_change_otp:{$role}:{$accountId}";
        $verificationCode = trim((string) $request->input('verificationCode', ''));

        if ($verificationCode !== '') {
            $pending = Cache::get($cacheKey);
            if (!is_array($pending) || empty($pending['codeHash']) || empty($pending['newEmail'])) {
                return response()->json(['error' => 'Email verification code expired. Please try again.'], 400);
            }
            $cleanCode = preg_replace('/\D/', '', $verificationCode);
            if (strlen($cleanCode) !== 6 || !password_verify($cleanCode, $pending['codeHash'])) {
                return response()->json(['error' => 'Invalid 6-digit verification code.'], 422);
            }

            Cache::forget($cacheKey);
            $newEmail = $pending['newEmail'];
            $newName = $pending['newName'] ?: ($session['name'] ?? 'Admin');

            if ($role === 'super_admin') {
                $profile = ProfileSecurityService::getSuperAdminProfile();
                $profile['name'] = $newName;
                $profile['email'] = $newEmail;
                $profile['sessionVersion'] = max(1, (int) ($profile['sessionVersion'] ?? 1)) + 1;
                ProfileSecurityService::saveSuperAdminProfile($profile);
            } else {
                $member = TeamMember::find($session['id']);
                if (!$member) {
                    return response()->json(['error' => 'Account not found.'], 404);
                }
                $member->name = $newName;
                $member->email = $newEmail;
                $member->sessionVersion = max(1, (int) ($member->sessionVersion ?? 1)) + 1;
                $member->save();
            }

            return response()->json([
                'success' => true,
                'signedOut' => true,
                'loginUrl' => $role === 'super_admin' ? '/admin' : '/team/login',
            ])
                ->withoutCookie('auth_token')
                ->withoutCookie('team_member_id')
                ->withoutCookie('auth_sv');
        }

        $name = trim((string) $request->input('name', ''));
        $email = strtolower(trim((string) $request->input('email', '')));
        $currentPassword = (string) $request->input('currentPassword', '');

        if ($name === '') {
            return response()->json(['error' => 'Display name is required.'], 400);
        }

        $currentEmail = strtolower(trim((string) ($session['email'] ?? '')));
        $emailChanged = $email !== '' && $email !== $currentEmail;

        if (!$emailChanged) {
            if ($role === 'super_admin') {
                $profile = ProfileSecurityService::getSuperAdminProfile();
                $profile['name'] = $name;
                ProfileSecurityService::saveSuperAdminProfile($profile);
            } else {
                $member = TeamMember::find($session['id']);
                if (!$member) {
                    return response()->json(['error' => 'Account not found.'], 404);
                }
                $member->name = $name;
                $member->save();
            }

            return response()->json([
                'success' => true,
                'profile' => ProfileSecurityService::getProfileForSession(TeamService::getCurrentSession($request)),
            ]);
        }

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return response()->json(['error' => 'Please enter a valid email address.'], 400);
        }

        if (!$this->verifyPasswordForSession($session, $currentPassword)) {
            return response()->json(['error' => 'Current password is required to change your login email.'], 422);
        }

        if ($role === 'super_admin') {
            $conflict = TeamMember::whereRaw('LOWER(email) = ?', [$email])->first();
            if ($conflict) {
                return response()->json(['error' => 'This email is already used by a team member.'], 409);
            }
        } else {
            $superProfile = ProfileSecurityService::getSuperAdminProfile();
            if (strtolower(trim($superProfile['email'])) === $email) {
                return response()->json(['error' => 'This email is reserved for the Super Admin.'], 409);
            }
            $conflict = TeamMember::whereRaw('LOWER(email) = ?', [$email])
                ->where('id', '!=', $session['id'])
                ->first();
            if ($conflict) {
                return response()->json(['error' => 'Another team member is already using this email.'], 409);
            }
        }

        $smtp = TeamService::getSmtpConfig();
        $smtpConfigured = !empty($smtp['host']) && !empty($smtp['fromEmail']);

        if ($smtpConfigured && filter_var($currentEmail, FILTER_VALIDATE_EMAIL)) {
            $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
            $tpl = \App\Services\EmailTemplateService::emailChangeVerification($name, $email, $code);
            $mailRes = TeamService::sendDynamicMail($currentEmail, $tpl['subject'], $tpl['html'], $tpl['text']);
            if (empty($mailRes['success'])) {
                return response()->json(['error' => $mailRes['error'] ?? 'Failed to send verification email.'], 500);
            }

            Cache::put($cacheKey, [
                'codeHash' => password_hash($code, PASSWORD_BCRYPT),
                'newEmail' => $email,
                'newName' => $name,
            ], now()->addMinutes(10));

            $parts = explode('@', $currentEmail);
            $local = $parts[0] ?? '';
            $domain = $parts[1] ?? '';
            $masked = (strlen($local) > 2 ? substr($local, 0, 2) . '***' : '***') . ($domain ? '@' . $domain : '');

            return response()->json([
                'success' => true,
                'requiresEmailVerification' => true,
                'maskedEmail' => $masked,
            ]);
        }

        // Fallback if SMTP is not configured
        if ($role === 'super_admin') {
            $profile = ProfileSecurityService::getSuperAdminProfile();
            $profile['name'] = $name;
            $profile['email'] = $email;
            $profile['sessionVersion'] = max(1, (int) ($profile['sessionVersion'] ?? 1)) + 1;
            ProfileSecurityService::saveSuperAdminProfile($profile);
        } else {
            $member = TeamMember::find($session['id']);
            if (!$member) {
                return response()->json(['error' => 'Account not found.'], 404);
            }
            $member->name = $name;
            $member->email = $email;
            $member->sessionVersion = max(1, (int) ($member->sessionVersion ?? 1)) + 1;
            $member->save();
        }

        return response()->json([
            'success' => true,
            'signedOut' => true,
            'loginUrl' => $role === 'super_admin' ? '/admin' : '/team/login',
        ])
            ->withoutCookie('auth_token')
            ->withoutCookie('team_member_id')
            ->withoutCookie('auth_sv');
    }

    public function uploadAvatar(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        if (!$request->hasFile('avatar')) {
            return response()->json(['error' => 'Please choose an image file.'], 400);
        }

        $file = $request->file('avatar');
        if (!$file->isValid()) {
            return response()->json(['error' => 'Invalid file upload.'], 400);
        }

        $ext = strtolower($file->getClientOriginalExtension() ?: '');
        if (!in_array($ext, ['png', 'jpg', 'jpeg', 'webp', 'gif'], true)) {
            return response()->json(['error' => 'Supported formats: PNG, JPG, WebP, GIF.'], 400);
        }
        if ($file->getSize() > 5 * 1024 * 1024) {
            return response()->json(['error' => 'Avatar must be 5 MB or smaller.'], 400);
        }

        if ($session['role'] === 'super_admin') {
            $profile = ProfileSecurityService::getSuperAdminProfile();
            $path = ProfileSecurityService::storeAvatar($file, $profile['avatarPath'] ?? null);
            $profile['avatarPath'] = $path;
            ProfileSecurityService::saveSuperAdminProfile($profile);
        } else {
            $member = TeamMember::find($session['id']);
            if (!$member) {
                return response()->json(['error' => 'Account not found.'], 404);
            }
            $path = ProfileSecurityService::storeAvatar($file, $member->avatarPath);
            $member->avatarPath = $path;
            $member->save();
        }

        return response()->json([
            'success' => true,
            'avatarPath' => $path,
            'profile' => ProfileSecurityService::getProfileForSession(TeamService::getCurrentSession($request)),
        ]);
    }

    public function removeAvatar(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        if ($session['role'] === 'super_admin') {
            $profile = ProfileSecurityService::getSuperAdminProfile();
            ProfileSecurityService::deleteAvatar($profile['avatarPath'] ?? null);
            $profile['avatarPath'] = null;
            ProfileSecurityService::saveSuperAdminProfile($profile);
        } else {
            $member = TeamMember::find($session['id']);
            if ($member) {
                ProfileSecurityService::deleteAvatar($member->avatarPath);
                $member->avatarPath = null;
                $member->save();
            }
        }

        return response()->json([
            'success' => true,
            'profile' => ProfileSecurityService::getProfileForSession(TeamService::getCurrentSession($request)),
        ]);
    }

    public function changePassword(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $role = $session['role'];
        $accountId = $role === 'super_admin' ? 'super_admin' : (string) $session['id'];
        $cacheKey = "pwd_change_otp:{$role}:{$accountId}";
        $verificationCode = trim((string) $request->input('verificationCode', ''));

        if ($verificationCode !== '') {
            $pending = Cache::get($cacheKey);
            if (!is_array($pending) || empty($pending['codeHash']) || empty($pending['newPasswordHash'])) {
                return response()->json(['error' => 'Verification code expired. Please submit your password change again.'], 400);
            }
            $cleanCode = preg_replace('/\D/', '', $verificationCode);
            if (strlen($cleanCode) !== 6 || !password_verify($cleanCode, $pending['codeHash'])) {
                return response()->json(['error' => 'Invalid 6-digit verification code.'], 422);
            }

            Cache::forget($cacheKey);
            $newSv = $this->applyPasswordHash($session, $pending['newPasswordHash']);
            if ($newSv === null) {
                return response()->json(['error' => 'Account not found.'], 404);
            }

            return response()->json(['success' => true])
                ->cookie('auth_sv', (string) $newSv, 60 * 24 * 7, '/', null, $request->isSecure(), true);
        }

        $current = (string) $request->input('currentPassword', '');
        $next = (string) $request->input('newPassword', '');
        $confirm = (string) $request->input('confirmPassword', '');

        if (!$this->verifyPasswordForSession($session, $current)) {
            return response()->json(['error' => 'Current password is incorrect.'], 422);
        }
        if (strlen($next) < 8) {
            return response()->json(['error' => 'New password must be at least 8 characters.'], 400);
        }
        if ($next !== $confirm) {
            return response()->json(['error' => 'New password confirmation does not match.'], 400);
        }

        $newHash = password_hash($next, PASSWORD_BCRYPT);
        $smtp = TeamService::getSmtpConfig();
        $smtpConfigured = !empty($smtp['host']) && !empty($smtp['fromEmail']);
        $email = (string) ($session['email'] ?: ProfileSecurityService::DEFAULT_SUPER_ADMIN_EMAIL);

        if ($smtpConfigured && filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
            $tpl = \App\Services\EmailTemplateService::passwordChangeVerification((string) ($session['name'] ?: 'Admin'), $code);
            $mailRes = TeamService::sendDynamicMail($email, $tpl['subject'], $tpl['html'], $tpl['text']);
            if (empty($mailRes['success'])) {
                return response()->json(['error' => $mailRes['error'] ?? 'Failed to send verification email.'], 500);
            }

            Cache::put($cacheKey, [
                'codeHash' => password_hash($code, PASSWORD_BCRYPT),
                'newPasswordHash' => $newHash,
            ], now()->addMinutes(10));

            $parts = explode('@', $email);
            $local = $parts[0] ?? '';
            $domain = $parts[1] ?? '';
            $masked = (strlen($local) > 2 ? substr($local, 0, 2) . '***' : '***') . ($domain ? '@' . $domain : '');

            return response()->json([
                'success' => true,
                'requiresVerification' => true,
                'maskedEmail' => $masked,
            ]);
        }

        $newSv = $this->applyPasswordHash($session, $newHash);
        if ($newSv === null) {
            return response()->json(['error' => 'Account not found.'], 404);
        }

        return response()->json(['success' => true])
            ->cookie('auth_sv', (string) $newSv, 60 * 24 * 7, '/', null, $request->isSecure(), true);
    }

    private function applyPasswordHash(array $session, string $hash): ?int
    {
        if ($session['role'] === 'super_admin') {
            Setting::updateOrCreate(['key' => 'admin_password'], ['value' => $hash]);
            $profile = ProfileSecurityService::getSuperAdminProfile();
            $newSv = max(1, (int) ($profile['sessionVersion'] ?? 1)) + 1;
            $profile['sessionVersion'] = $newSv;
            ProfileSecurityService::saveSuperAdminProfile($profile);
            return $newSv;
        }

        $member = TeamMember::find($session['id']);
        if (!$member) {
            return null;
        }
        $newSv = max(1, (int) ($member->sessionVersion ?? 1)) + 1;
        $member->passwordHash = $hash;
        $member->sessionVersion = $newSv;
        $member->save();
        return $newSv;
    }

    public function setupTotp(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $secret = ProfileSecurityService::generateTotpSecret();
        $accountKey = $session['role'] . ':' . ($session['id'] ?? 'super_admin');
        Cache::put("pending_totp_setup:{$accountKey}", $secret, now()->addMinutes(15));

        $email = $session['email'] ?: ProfileSecurityService::DEFAULT_SUPER_ADMIN_EMAIL;
        $otpAuthUri = ProfileSecurityService::buildOtpAuthUri($secret, $email);

        return response()->json([
            'secret' => $secret,
            'otpAuthUri' => $otpAuthUri,
        ]);
    }

    public function enableTotp(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $code = trim((string) $request->input('code', ''));
        $accountKey = $session['role'] . ':' . ($session['id'] ?? 'super_admin');
        $pendingSecret = Cache::get("pending_totp_setup:{$accountKey}");

        if (!is_string($pendingSecret) || $pendingSecret === '') {
            return response()->json(['error' => '2FA setup session expired. Please click Setup again.'], 400);
        }

        if (!ProfileSecurityService::verifyTotpCode($pendingSecret, $code)) {
            return response()->json(['error' => 'Invalid 6-digit code. Please check your Authenticator app and try again.'], 422);
        }

        $recovery = ProfileSecurityService::generateRecoveryCodes(8);
        $encrypted = ProfileSecurityService::encryptSecret($pendingSecret);

        if ($session['role'] === 'super_admin') {
            $profile = ProfileSecurityService::getSuperAdminProfile();
            $profile['twoFactorEnabled'] = true;
            $profile['twoFactorSecret'] = $encrypted;
            $profile['twoFactorRecoveryCodes'] = $recovery['hashed'];
            ProfileSecurityService::saveSuperAdminProfile($profile);
        } else {
            $member = TeamMember::find($session['id']);
            if (!$member) {
                return response()->json(['error' => 'Account not found.'], 404);
            }
            $member->twoFactorEnabled = true;
            $member->twoFactorSecret = $encrypted;
            $member->twoFactorRecoveryCodes = $recovery['hashed'];
            $member->save();
        }

        Cache::forget("pending_totp_setup:{$accountKey}");

        return response()->json([
            'success' => true,
            'recoveryCodes' => $recovery['plain'],
            'profile' => ProfileSecurityService::getProfileForSession(TeamService::getCurrentSession($request)),
        ]);
    }

    public function disableTotp(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $password = (string) $request->input('currentPassword', '');
        if (!$this->verifyPasswordForSession($session, $password)) {
            return response()->json(['error' => 'Current password is required to disable 2FA.'], 422);
        }

        if ($session['role'] === 'super_admin') {
            $profile = ProfileSecurityService::getSuperAdminProfile();
            $profile['twoFactorEnabled'] = false;
            $profile['twoFactorSecret'] = null;
            $profile['twoFactorRecoveryCodes'] = [];
            ProfileSecurityService::saveSuperAdminProfile($profile);
        } else {
            $member = TeamMember::find($session['id']);
            if ($member) {
                $member->twoFactorEnabled = false;
                $member->twoFactorSecret = null;
                $member->twoFactorRecoveryCodes = [];
                $member->save();
            }
        }

        return response()->json([
            'success' => true,
            'profile' => ProfileSecurityService::getProfileForSession(TeamService::getCurrentSession($request)),
        ]);
    }

    public function regenerateRecoveryCodes(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $password = (string) $request->input('currentPassword', '');
        if (!$this->verifyPasswordForSession($session, $password)) {
            return response()->json(['error' => 'Current password is required to regenerate recovery codes.'], 422);
        }

        $recovery = ProfileSecurityService::generateRecoveryCodes(8);

        if ($session['role'] === 'super_admin') {
            $profile = ProfileSecurityService::getSuperAdminProfile();
            if (empty($profile['twoFactorEnabled'])) {
                return response()->json(['error' => 'Enable Authenticator 2FA first.'], 400);
            }
            $profile['twoFactorRecoveryCodes'] = $recovery['hashed'];
            ProfileSecurityService::saveSuperAdminProfile($profile);
        } else {
            $member = TeamMember::find($session['id']);
            if (!$member || !$member->twoFactorEnabled) {
                return response()->json(['error' => 'Enable Authenticator 2FA first.'], 400);
            }
            $member->twoFactorRecoveryCodes = $recovery['hashed'];
            $member->save();
        }

        return response()->json([
            'success' => true,
            'recoveryCodes' => $recovery['plain'],
            'profile' => ProfileSecurityService::getProfileForSession(TeamService::getCurrentSession($request)),
        ]);
    }

    public function toggleEmailOtp(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $enabled = (bool) $request->input('enabled', false);
        if ($enabled) {
            $smtp = TeamService::getSmtpConfig();
            if (empty($smtp['host']) || empty($smtp['fromEmail'])) {
                return response()->json(['error' => 'Configure SMTP in Team & Email Settings before enabling Email OTP.'], 400);
            }
        }

        if ($session['role'] === 'super_admin') {
            $profile = ProfileSecurityService::getSuperAdminProfile();
            $profile['emailOtpEnabled'] = $enabled;
            ProfileSecurityService::saveSuperAdminProfile($profile);
        } else {
            $member = TeamMember::find($session['id']);
            if ($member) {
                $member->emailOtpEnabled = $enabled;
                $member->save();
            }
        }

        return response()->json([
            'success' => true,
            'profile' => ProfileSecurityService::getProfileForSession(TeamService::getCurrentSession($request)),
        ]);
    }

    public function signOutAllDevices(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $newSv = 1;
        if ($session['role'] === 'super_admin') {
            $profile = ProfileSecurityService::getSuperAdminProfile();
            $newSv = max(1, (int) ($profile['sessionVersion'] ?? 1)) + 1;
            $profile['sessionVersion'] = $newSv;
            ProfileSecurityService::saveSuperAdminProfile($profile);
        } else {
            $member = TeamMember::find($session['id']);
            if ($member) {
                $newSv = max(1, (int) ($member->sessionVersion ?? 1)) + 1;
                $member->sessionVersion = $newSv;
                $member->save();
            }
        }

        return response()->json([
            'success' => true,
            'sessionVersion' => $newSv,
        ])->cookie('auth_sv', (string) $newSv, 60 * 24 * 7, '/', null, $request->isSecure(), true);
    }
}
