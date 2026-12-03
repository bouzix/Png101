<?php

namespace App\Http\Controllers;

use App\Models\Setting;
use App\Models\TeamMember;
use App\Services\CaptchaService;
use App\Services\ProfileSecurityService;
use App\Services\TeamService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Inertia\Inertia;

class AuthController extends Controller
{
    public function adminLoginPage()
    {
        $session = TeamService::getCurrentSession();
        if (!empty($session['authenticated'])) {
            return redirect('/admin/dashboard');
        }
        return Inertia::render('Admin/Login', [
            'captcha' => CaptchaService::getPublicConfig('admin_login'),
        ]);
    }

    public function teamLoginPage()
    {
        $session = TeamService::getCurrentSession();
        if (!empty($session['authenticated'])) {
            return redirect('/admin/dashboard');
        }
        return Inertia::render('Team/Login', [
            'captcha' => CaptchaService::getPublicConfig('team_login'),
        ]);
    }

    public function login(Request $request)
    {
        $email = strtolower(trim((string) $request->input('email', '')));
        $password = (string) $request->input('password', '');
        $setting = Setting::find('admin_password');

        if (!$setting) {
            return response()->json(['success' => false, 'error' => 'Admin password not configured'], 500);
        }

        if ($email === '' || $password === '') {
            return response()->json(['success' => false, 'error' => 'Email and password are required.'], 400);
        }

        $captchaCheck = CaptchaService::verify($request, 'admin_login');
        if (!$captchaCheck['ok']) {
            return response()->json([
                'success' => false,
                'error' => $captchaCheck['error'] ?? 'Captcha verification failed.',
                'freshChallenge' => CaptchaService::getProviderForContext('admin_login') === 'builtin_math'
                    ? CaptchaService::generateBuiltInChallenge('admin_login')
                    : null,
            ], 422);
        }

        $profile = ProfileSecurityService::getSuperAdminProfile();
        $expectedEmail = strtolower(trim((string) ($profile['email'] ?? ProfileSecurityService::DEFAULT_SUPER_ADMIN_EMAIL)));

        if (!hash_equals($expectedEmail, $email) || !password_verify($password, $setting->value)) {
            return response()->json([
                'success' => false,
                'error' => 'Invalid email or password',
                'freshChallenge' => CaptchaService::getProviderForContext('admin_login') === 'builtin_math'
                    ? CaptchaService::generateBuiltInChallenge('admin_login')
                    : null,
            ], 401);
        }

        $hasTotp = !empty($profile['twoFactorEnabled']) && !empty($profile['twoFactorSecret']);
        $hasEmailOtp = !empty($profile['emailOtpEnabled']);

        if ($hasTotp || $hasEmailOtp) {
            return $this->issueTwoFactorChallenge(
                'super_admin',
                'super_admin',
                $profile['email'],
                $profile['name'],
                $hasTotp,
                $hasEmailOtp,
                '/admin/dashboard'
            );
        }

        ProfileSecurityService::recordLogin('super_admin', null, $request->ip());
        $sv = max(1, (int) ($profile['sessionVersion'] ?? 1));

        return response()->json(['success' => true, 'redirectTo' => '/admin/dashboard'])
            ->withoutCookie('team_member_id')
            ->cookie('auth_token', 'authenticated', 60 * 24 * 7, '/', null, $request->isSecure(), true)
            ->cookie('auth_sv', (string) $sv, 60 * 24 * 7, '/', null, $request->isSecure(), true);
    }

    public function teamLogin(Request $request)
    {
        $email = strtolower(trim((string) $request->input('email', '')));
        $password = (string) $request->input('password', '');

        if ($email === '' || $password === '') {
            return response()->json(['success' => false, 'error' => 'Email and password are required.'], 400);
        }

        $captchaCheck = CaptchaService::verify($request, 'team_login');
        if (!$captchaCheck['ok']) {
            return response()->json([
                'success' => false,
                'error' => $captchaCheck['error'] ?? 'Captcha verification failed.',
                'freshChallenge' => CaptchaService::getProviderForContext('team_login') === 'builtin_math'
                    ? CaptchaService::generateBuiltInChallenge('team_login')
                    : null,
            ], 422);
        }

        $member = TeamMember::whereRaw('LOWER(email) = ?', [$email])->first();
        if (!$member) {
            return response()->json([
                'success' => false,
                'error' => 'Invalid email or password.',
                'freshChallenge' => CaptchaService::getProviderForContext('team_login') === 'builtin_math'
                    ? CaptchaService::generateBuiltInChallenge('team_login')
                    : null,
            ], 401);
        }

        if (!$member->isActive) {
            return response()->json(['success' => false, 'error' => 'This team account has been deactivated by the Super Admin.'], 403);
        }

        if (!password_verify($password, $member->passwordHash)) {
            return response()->json([
                'success' => false,
                'error' => 'Invalid email or password.',
                'freshChallenge' => CaptchaService::getProviderForContext('team_login') === 'builtin_math'
                    ? CaptchaService::generateBuiltInChallenge('team_login')
                    : null,
            ], 401);
        }

        $hasTotp = (bool) $member->twoFactorEnabled && !empty($member->twoFactorSecret);
        $hasEmailOtp = (bool) $member->emailOtpEnabled;

        if ($hasTotp || $hasEmailOtp) {
            return $this->issueTwoFactorChallenge(
                'team_member',
                $member->id,
                $member->email,
                $member->name,
                $hasTotp,
                $hasEmailOtp,
                '/admin/dashboard/workspace'
            );
        }

        ProfileSecurityService::recordLogin('team_member', $member->id, $request->ip());
        $sv = max(1, (int) ($member->sessionVersion ?? 1));
        $perms = is_array($member->permissions) ? $member->permissions : [];

        return response()->json([
            'success' => true,
            'redirectTo' => '/admin/dashboard/workspace',
            'member' => [
                'id' => $member->id,
                'name' => $member->name,
                'email' => $member->email,
                'permissions' => $perms,
            ],
        ])
            ->cookie('auth_token', 'team_member', 60 * 24 * 7, '/', null, $request->isSecure(), true)
            ->cookie('team_member_id', $member->id, 60 * 24 * 7, '/', null, $request->isSecure(), true)
            ->cookie('auth_sv', (string) $sv, 60 * 24 * 7, '/', null, $request->isSecure(), true);
    }

    private function issueTwoFactorChallenge(
        string $role,
        string $accountId,
        string $email,
        string $name,
        bool $hasTotp,
        bool $hasEmailOtp,
        string $redirectTo
    ) {
        $token = Str::random(48);
        $methods = [];
        if ($hasTotp) {
            $methods[] = 'totp';
            $methods[] = 'recovery';
        }
        if ($hasEmailOtp) {
            $methods[] = 'email';
        }

        Cache::put("pending_2fa:{$token}", [
            'role' => $role,
            'accountId' => $accountId,
            'email' => $email,
            'name' => $name,
            'methods' => $methods,
            'redirectTo' => $redirectTo,
        ], now()->addMinutes(10));

        if ($hasEmailOtp && !$hasTotp) {
            ProfileSecurityService::sendEmailOtp($role, $accountId, $email, $name);
        }

        $parts = explode('@', $email);
        $local = $parts[0] ?? '';
        $domain = $parts[1] ?? '';
        $masked = (strlen($local) > 2 ? substr($local, 0, 2) . '***' : '***') . ($domain ? '@' . $domain : '');

        return response()->json([
            'success' => true,
            'requiresTwoFactor' => true,
            'challengeToken' => $token,
            'methods' => $methods,
            'maskedEmail' => $masked,
        ]);
    }

    public function sendTwoFactorEmailOtp(Request $request)
    {
        $token = trim((string) $request->input('challengeToken', ''));
        $pending = $token ? Cache::get("pending_2fa:{$token}") : null;
        if (!is_array($pending) || !in_array('email', $pending['methods'] ?? [], true)) {
            return response()->json(['success' => false, 'error' => 'Invalid or expired 2FA session.'], 400);
        }

        $res = ProfileSecurityService::sendEmailOtp(
            $pending['role'],
            $pending['accountId'],
            $pending['email'],
            $pending['name']
        );

        if (empty($res['success'])) {
            return response()->json(['success' => false, 'error' => $res['error'] ?? 'Failed to send email code.'], 500);
        }

        return response()->json(['success' => true]);
    }

    public function verifyTwoFactor(Request $request)
    {
        $token = trim((string) $request->input('challengeToken', ''));
        $code = trim((string) $request->input('code', ''));
        $method = (string) $request->input('method', 'totp');

        $pending = $token ? Cache::get("pending_2fa:{$token}") : null;
        if (!is_array($pending)) {
            return response()->json(['success' => false, 'error' => '2FA session expired. Please sign in again.'], 401);
        }

        $role = $pending['role'];
        $accountId = $pending['accountId'];
        $verified = false;
        $sv = 1;

        if ($role === 'super_admin') {
            $profile = ProfileSecurityService::getSuperAdminProfile();
            $sv = max(1, (int) ($profile['sessionVersion'] ?? 1));

            if ($method === 'email' && !empty($profile['emailOtpEnabled'])) {
                $verified = ProfileSecurityService::verifyEmailOtp($role, $accountId, $code);
            } elseif ($method === 'recovery' && !empty($profile['twoFactorEnabled'])) {
                $res = ProfileSecurityService::consumeRecoveryCode($profile['twoFactorRecoveryCodes'] ?? [], $code);
                if ($res['matched']) {
                    $profile['twoFactorRecoveryCodes'] = $res['remaining'];
                    ProfileSecurityService::saveSuperAdminProfile($profile);
                    $verified = true;
                }
            } elseif (!empty($profile['twoFactorEnabled'])) {
                $secret = ProfileSecurityService::decryptSecret($profile['twoFactorSecret'] ?? null);
                $verified = $secret ? ProfileSecurityService::verifyTotpCode($secret, $code) : false;
            }
        } else {
            $member = TeamMember::find($accountId);
            if (!$member || !$member->isActive) {
                return response()->json(['success' => false, 'error' => 'Account not found or inactive.'], 403);
            }
            $sv = max(1, (int) ($member->sessionVersion ?? 1));

            if ($method === 'email' && $member->emailOtpEnabled) {
                $verified = ProfileSecurityService::verifyEmailOtp($role, $accountId, $code);
            } elseif ($method === 'recovery' && $member->twoFactorEnabled) {
                $res = ProfileSecurityService::consumeRecoveryCode(
                    is_array($member->twoFactorRecoveryCodes) ? $member->twoFactorRecoveryCodes : [],
                    $code
                );
                if ($res['matched']) {
                    $member->twoFactorRecoveryCodes = $res['remaining'];
                    $member->save();
                    $verified = true;
                }
            } elseif ($member->twoFactorEnabled) {
                $secret = ProfileSecurityService::decryptSecret($member->twoFactorSecret);
                $verified = $secret ? ProfileSecurityService::verifyTotpCode($secret, $code) : false;
            }
        }

        if (!$verified) {
            return response()->json(['success' => false, 'error' => 'Invalid verification code.'], 401);
        }

        Cache::forget("pending_2fa:{$token}");
        ProfileSecurityService::recordLogin($role, $accountId === 'super_admin' ? null : $accountId, $request->ip());

        $resp = response()->json([
            'success' => true,
            'redirectTo' => $pending['redirectTo'] ?? '/admin/dashboard',
        ]);

        if ($role === 'super_admin') {
            return $resp
                ->withoutCookie('team_member_id')
                ->cookie('auth_token', 'authenticated', 60 * 24 * 7, '/', null, $request->isSecure(), true)
                ->cookie('auth_sv', (string) $sv, 60 * 24 * 7, '/', null, $request->isSecure(), true);
        }

        return $resp
            ->cookie('auth_token', 'team_member', 60 * 24 * 7, '/', null, $request->isSecure(), true)
            ->cookie('team_member_id', $accountId, 60 * 24 * 7, '/', null, $request->isSecure(), true)
            ->cookie('auth_sv', (string) $sv, 60 * 24 * 7, '/', null, $request->isSecure(), true);
    }

    public function teamResetPasswordPage(Request $request)
    {
        $token = trim((string) $request->query('token', ''));
        $valid = $token !== '' && Cache::has('team_pwd_reset:' . hash('sha256', $token));

        return Inertia::render('Team/ResetPassword', [
            'token' => $token,
            'valid' => $valid,
        ]);
    }

    public function teamForgotPassword(Request $request)
    {
        $email = strtolower(trim((string) $request->input('email', '')));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return response()->json(['success' => false, 'error' => 'Please enter a valid email address.'], 400);
        }

        $member = TeamMember::whereRaw('LOWER(email) = ?', [$email])->where('isActive', true)->first();
        if ($member) {
            $token = Str::random(64);
            Cache::put(
                'team_pwd_reset:' . hash('sha256', $token),
                ['memberId' => $member->id, 'email' => $member->email],
                now()->addMinutes(60)
            );

            $resetUrl = url('/team/reset-password?token=' . urlencode($token));
            $tpl = \App\Services\EmailTemplateService::passwordResetLink($member->name ?: $member->email, $resetUrl);
            TeamService::sendDynamicMail($member->email, $tpl['subject'], $tpl['html'], $tpl['text']);
        }

        return response()->json([
            'success' => true,
            'message' => 'If an active team account exists for that email, a password reset link has been sent.',
        ]);
    }

    public function teamResetPassword(Request $request)
    {
        $token = trim((string) $request->input('token', ''));
        $password = (string) $request->input('password', '');
        $confirm = (string) $request->input('passwordConfirmation', '');

        if ($token === '') {
            return response()->json(['success' => false, 'error' => 'Invalid or missing reset token.'], 400);
        }
        if (strlen($password) < 8) {
            return response()->json(['success' => false, 'error' => 'Password must be at least 8 characters.'], 400);
        }
        if ($password !== $confirm) {
            return response()->json(['success' => false, 'error' => 'Password confirmation does not match.'], 400);
        }

        $cacheKey = 'team_pwd_reset:' . hash('sha256', $token);
        $pending = Cache::pull($cacheKey);
        if (!is_array($pending) || empty($pending['memberId'])) {
            return response()->json(['success' => false, 'error' => 'This password reset link is invalid or has expired.'], 410);
        }

        $member = TeamMember::find($pending['memberId']);
        if (!$member || !$member->isActive) {
            return response()->json(['success' => false, 'error' => 'Team account not found or inactive.'], 404);
        }

        $member->passwordHash = password_hash($password, PASSWORD_BCRYPT);
        $member->sessionVersion = max(1, (int) ($member->sessionVersion ?? 1)) + 1;
        $member->save();

        return response()->json(['success' => true]);
    }

    public function logout()
    {
        return response()->json(['success' => true])
            ->withoutCookie('auth_token')
            ->withoutCookie('team_member_id')
            ->withoutCookie('auth_sv');
    }

    public function me(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        return response()->json(array_merge($session, [
            'availablePermissions' => TeamService::PERMISSIONS,
        ]));
    }
}
