<?php

namespace App\Services;

use App\Models\Setting;
use App\Models\TeamMember;
use App\Models\UserPasskey;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;
use lbuchs\WebAuthn\WebAuthn;

class ProfileSecurityService
{
    public const SUPER_ADMIN_PROFILE_KEY = 'super_admin_profile_v1';
    public const DEFAULT_SUPER_ADMIN_EMAIL = 'yassine.bouzite@gmail.com';
    private const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    public static function getSuperAdminProfile(): array
    {
        $defaults = [
            'name' => 'Super Admin',
            'email' => self::DEFAULT_SUPER_ADMIN_EMAIL,
            'avatarPath' => null,
            'twoFactorEnabled' => false,
            'twoFactorSecret' => null,
            'twoFactorRecoveryCodes' => [],
            'emailOtpEnabled' => false,
            'sessionVersion' => 1,
            'lastLoginAt' => null,
            'lastLoginIp' => null,
        ];

        try {
            $setting = Setting::find(self::SUPER_ADMIN_PROFILE_KEY);
            if ($setting && $setting->value) {
                $decoded = json_decode($setting->value, true);
                if (is_array($decoded)) {
                    $merged = array_merge($defaults, $decoded);
                    if (empty($merged['email'])) {
                        $merged['email'] = self::DEFAULT_SUPER_ADMIN_EMAIL;
                    }
                    if (empty($merged['name'])) {
                        $merged['name'] = 'Super Admin';
                    }
                    $merged['sessionVersion'] = max(1, (int) ($merged['sessionVersion'] ?? 1));
                    return $merged;
                }
            }
        } catch (\Throwable $e) {
            // Fallback to defaults
        }

        return $defaults;
    }

    public static function saveSuperAdminProfile(array $profile): void
    {
        Setting::updateOrCreate(
            ['key' => self::SUPER_ADMIN_PROFILE_KEY],
            ['value' => json_encode($profile)]
        );
    }

    public static function getProfileForSession(array $session): ?array
    {
        if (empty($session['authenticated'])) {
            return null;
        }

        $role = $session['role'] ?? null;
        $smtp = TeamService::getSmtpConfig();
        $smtpConfigured = !empty($smtp['host']) && !empty($smtp['fromEmail']);

        if ($role === 'super_admin') {
            $profile = self::getSuperAdminProfile();
            $passkeys = UserPasskey::where('userRole', 'super_admin')
                ->orderByDesc('createdAt')
                ->get()
                ->map(fn(UserPasskey $pk) => self::formatPasskey($pk))
                ->values()
                ->all();

            return [
                'role' => 'super_admin',
                'id' => 'super_admin',
                'name' => $profile['name'],
                'email' => $profile['email'],
                'avatarPath' => $profile['avatarPath'],
                'twoFactorEnabled' => (bool) $profile['twoFactorEnabled'],
                'recoveryCodesRemaining' => count($profile['twoFactorRecoveryCodes'] ?? []),
                'emailOtpEnabled' => (bool) $profile['emailOtpEnabled'],
                'smtpConfigured' => $smtpConfigured,
                'passkeys' => $passkeys,
                'sessionVersion' => (int) ($profile['sessionVersion'] ?? 1),
                'lastLoginAt' => $profile['lastLoginAt'],
                'lastLoginIp' => $profile['lastLoginIp'],
            ];
        }

        if ($role === 'team_member' && !empty($session['id'])) {
            $member = TeamMember::find($session['id']);
            if (!$member) {
                return null;
            }
            $passkeys = UserPasskey::where('userRole', 'team_member')
                ->where('teamMemberId', $member->id)
                ->orderByDesc('createdAt')
                ->get()
                ->map(fn(UserPasskey $pk) => self::formatPasskey($pk))
                ->values()
                ->all();

            return [
                'role' => 'team_member',
                'id' => $member->id,
                'name' => $member->name,
                'email' => $member->email,
                'avatarPath' => $member->avatarPath,
                'twoFactorEnabled' => (bool) $member->twoFactorEnabled,
                'recoveryCodesRemaining' => count(is_array($member->twoFactorRecoveryCodes) ? $member->twoFactorRecoveryCodes : []),
                'emailOtpEnabled' => (bool) $member->emailOtpEnabled,
                'smtpConfigured' => $smtpConfigured,
                'passkeys' => $passkeys,
                'sessionVersion' => max(1, (int) ($member->sessionVersion ?? 1)),
                'lastLoginAt' => $member->lastLoginAt?->toISOString(),
                'lastLoginIp' => $member->lastLoginIp,
            ];
        }

        return null;
    }

    public static function formatPasskey(UserPasskey $pk): array
    {
        return [
            'id' => $pk->id,
            'name' => $pk->name,
            'lastUsedAt' => $pk->lastUsedAt?->toISOString(),
            'createdAt' => $pk->createdAt?->toISOString(),
        ];
    }

    public static function encryptSecret(?string $plain): ?string
    {
        if (!$plain) {
            return null;
        }
        return Crypt::encryptString($plain);
    }

    public static function decryptSecret(?string $encrypted): ?string
    {
        if (!$encrypted) {
            return null;
        }
        try {
            return Crypt::decryptString($encrypted);
        } catch (\Throwable $e) {
            return null;
        }
    }

    public static function generateTotpSecret(int $bytes = 20): string
    {
        $random = random_bytes($bytes);
        $bits = '';
        for ($i = 0; $i < strlen($random); $i++) {
            $bits .= str_pad(decbin(ord($random[$i])), 8, '0', STR_PAD_LEFT);
        }
        $secret = '';
        foreach (str_split($bits, 5) as $chunk) {
            if (strlen($chunk) < 5) {
                $chunk = str_pad($chunk, 5, '0', STR_PAD_RIGHT);
            }
            $secret .= self::BASE32_ALPHABET[bindec($chunk)];
        }
        return $secret;
    }

    private static function base32Decode(string $secret): string
    {
        $secret = strtoupper(preg_replace('/[^A-Z2-7]/', '', $secret));
        $bits = '';
        for ($i = 0; $i < strlen($secret); $i++) {
            $pos = strpos(self::BASE32_ALPHABET, $secret[$i]);
            if ($pos === false) {
                continue;
            }
            $bits .= str_pad(decbin($pos), 5, '0', STR_PAD_LEFT);
        }
        $output = '';
        foreach (str_split($bits, 8) as $byte) {
            if (strlen($byte) === 8) {
                $output .= chr(bindec($byte));
            }
        }
        return $output;
    }

    public static function getTotpCode(string $base32Secret, ?int $timeSlice = null): string
    {
        $timeSlice = $timeSlice ?? (int) floor(time() / 30);
        $secretKey = self::base32Decode($base32Secret);
        $time = pack('N*', 0) . pack('N*', $timeSlice);
        $hmac = hash_hmac('sha1', $time, $secretKey, true);
        $offset = ord(substr($hmac, -1)) & 0x0F;
        $hashPart = substr($hmac, $offset, 4);
        $value = unpack('N', $hashPart)[1] & 0x7FFFFFFF;
        $modulo = $value % 1000000;
        return str_pad((string) $modulo, 6, '0', STR_PAD_LEFT);
    }

    public static function verifyTotpCode(string $base32Secret, string $code, int $discrepancy = 1): bool
    {
        $clean = preg_replace('/\D/', '', $code);
        if (strlen($clean) !== 6) {
            return false;
        }
        $currentSlice = (int) floor(time() / 30);
        for ($i = -$discrepancy; $i <= $discrepancy; $i++) {
            if (hash_equals(self::getTotpCode($base32Secret, $currentSlice + $i), $clean)) {
                return true;
            }
        }
        return false;
    }

    public static function buildOtpAuthUri(string $secret, string $email, string $issuer = 'Png101'): string
    {
        $label = rawurlencode($issuer . ':' . $email);
        $issuerEnc = rawurlencode($issuer);
        return "otpauth://totp/{$label}?secret={$secret}&issuer={$issuerEnc}&algorithm=SHA1&digits=6&period=30";
    }

    public static function generateRecoveryCodes(int $count = 8): array
    {
        $plain = [];
        $hashed = [];
        for ($i = 0; $i < $count; $i++) {
            $part1 = strtoupper(Str::random(4));
            $part2 = strtoupper(Str::random(4));
            $code = "{$part1}-{$part2}";
            $plain[] = $code;
            $hashed[] = password_hash(str_replace('-', '', $code), PASSWORD_BCRYPT);
        }
        return ['plain' => $plain, 'hashed' => $hashed];
    }

    public static function consumeRecoveryCode(array $hashedCodes, string $inputCode): array
    {
        $normalized = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $inputCode));
        if (strlen($normalized) < 6) {
            return ['matched' => false, 'remaining' => $hashedCodes];
        }

        foreach ($hashedCodes as $idx => $hash) {
            if (is_string($hash) && password_verify($normalized, $hash)) {
                unset($hashedCodes[$idx]);
                return ['matched' => true, 'remaining' => array_values($hashedCodes)];
            }
        }

        return ['matched' => false, 'remaining' => $hashedCodes];
    }

    public static function sendEmailOtp(string $role, string $accountId, string $email, string $name): array
    {
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $cacheKey = "profile_email_otp:{$role}:{$accountId}";
        Cache::put($cacheKey, password_hash($code, PASSWORD_BCRYPT), now()->addMinutes(10));

        $tpl = EmailTemplateService::loginVerificationCode($name ?: 'Admin', $code);
        return TeamService::sendDynamicMail($email, $tpl['subject'], $tpl['html'], $tpl['text']);
    }

    public static function verifyEmailOtp(string $role, string $accountId, string $code): bool
    {
        $clean = preg_replace('/\D/', '', $code);
        if (strlen($clean) !== 6) {
            return false;
        }
        $cacheKey = "profile_email_otp:{$role}:{$accountId}";
        $hash = Cache::get($cacheKey);
        if (!is_string($hash)) {
            return false;
        }
        if (password_verify($clean, $hash)) {
            Cache::forget($cacheKey);
            return true;
        }
        return false;
    }

    public static function storeAvatar(UploadedFile $file, ?string $oldAvatarPath = null): string
    {
        $dir = public_path('uploads/avatars');
        if (!is_dir($dir)) {
            mkdir($dir, 0755, true);
        }

        if ($oldAvatarPath && str_starts_with($oldAvatarPath, '/uploads/avatars/')) {
            $oldFull = public_path(ltrim($oldAvatarPath, '/'));
            if (is_file($oldFull)) {
                @unlink($oldFull);
            }
        }

        $filenameBase = 'avatar_' . Str::uuid();
        $raw = @file_get_contents($file->getRealPath());
        $src = $raw ? @imagecreatefromstring($raw) : false;

        if ($src && function_exists('imagewebp')) {
            $w = imagesx($src);
            $h = imagesy($src);
            $size = min($w, $h);
            $srcX = (int) floor(($w - $size) / 2);
            $srcY = (int) floor(($h - $size) / 2);

            $dst = imagecreatetruecolor(256, 256);
            imagealphablending($dst, false);
            imagesavealpha($dst, true);
            $transparent = imagecolorallocatealpha($dst, 0, 0, 0, 127);
            imagefilledrectangle($dst, 0, 0, 256, 256, $transparent);
            imagecopyresampled($dst, $src, 0, 0, $srcX, $srcY, 256, 256, $size, $size);

            $outName = $filenameBase . '.webp';
            imagewebp($dst, $dir . DIRECTORY_SEPARATOR . $outName, 88);
            imagedestroy($dst);
            imagedestroy($src);
            return '/uploads/avatars/' . $outName;
        }

        if ($src) {
            imagedestroy($src);
        }

        $ext = strtolower($file->getClientOriginalExtension() ?: 'png');
        if (!in_array($ext, ['png', 'jpg', 'jpeg', 'webp', 'gif'], true)) {
            $ext = 'png';
        }
        $outName = $filenameBase . '.' . $ext;
        $file->move($dir, $outName);
        return '/uploads/avatars/' . $outName;
    }

    public static function deleteAvatar(?string $avatarPath): void
    {
        if ($avatarPath && str_starts_with($avatarPath, '/uploads/avatars/')) {
            $full = public_path(ltrim($avatarPath, '/'));
            if (is_file($full)) {
                @unlink($full);
            }
        }
    }

    public static function recordLogin(string $role, ?string $memberId, ?string $ip): void
    {
        if ($role === 'super_admin') {
            $profile = self::getSuperAdminProfile();
            $profile['lastLoginAt'] = now()->toISOString();
            $profile['lastLoginIp'] = $ip;
            self::saveSuperAdminProfile($profile);
            return;
        }

        if ($role === 'team_member' && $memberId) {
            TeamMember::where('id', $memberId)->update([
                'lastLoginAt' => now(),
                'lastLoginIp' => $ip,
            ]);
        }
    }

    public static function makeWebAuthn(Request $request): WebAuthn
    {
        $rpId = $request->getHost();
        return new WebAuthn('Png101', $rpId, ['none', 'packed', 'apple', 'android-key', 'android-safetynet', 'fido-u2f', 'tpm'], true);
    }
}
