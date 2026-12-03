<?php

namespace App\Services;

use App\Models\Setting;
use App\Models\TeamMember;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;

class TeamService
{
    public const PERMISSIONS = [
        ['key' => 'upload_images', 'label' => 'Upload Images & AI Metadata', 'description' => 'Upload new PNGs, stage files, and use AI auto-metadata on the Upload page.', 'group' => 'Assets & Catalog'],
        ['key' => 'edit_images', 'label' => 'Edit Images', 'description' => 'Edit titles, tags, alt text, descriptions, and categories of staged or published images.', 'group' => 'Assets & Catalog'],
        ['key' => 'delete_images', 'label' => 'Delete Images', 'description' => 'Permanently delete staged or published images from the catalog.', 'group' => 'Assets & Catalog'],
        ['key' => 'manage_collections', 'label' => 'Manage Collections', 'description' => 'Create, edit, and delete categories/collections.', 'group' => 'Assets & Catalog'],
        ['key' => 'manage_editor', 'label' => 'Manage Image Editor', 'description' => 'Access Editor dashboard, templates, categories, presets, fonts, analytics, and settings.', 'group' => 'Image Editor'],
        ['key' => 'view_analytics', 'label' => 'View Analytics', 'description' => 'Access the Analytics dashboard, charts, and search intelligence.', 'group' => 'Analytics'],
        ['key' => 'export_analytics', 'label' => 'Export Analytics CSV', 'description' => 'Download analytics reports as CSV files.', 'group' => 'Analytics'],
        ['key' => 'manage_general_settings', 'label' => 'General Settings & Legal Pages', 'description' => 'Edit website branding, contact details, and legal/about pages.', 'group' => 'Settings'],
        ['key' => 'manage_api_keys', 'label' => 'Manage AI API Keys', 'description' => 'View, add, edit, or switch active Google Gemini API keys.', 'group' => 'Settings'],
        ['key' => 'manage_code_injection', 'label' => 'Manage Code Injection', 'description' => 'Edit custom Head, Body, and Footer HTML/scripts.', 'group' => 'Settings'],
        ['key' => 'manage_data_seo', 'label' => 'Data Management & SEO Sitemaps', 'description' => 'Export/import backups and regenerate SEO sitemaps.', 'group' => 'Settings'],
    ];

    public const SMTP_SETTING_KEY = 'smtp_config_v1';

    public static function getCurrentSession(?Request $request = null): array
    {
        $req = $request ?? request();
        $authToken = $req->cookie('auth_token') ?: session('auth_token');
        $teamMemberId = $req->cookie('team_member_id') ?: session('team_member_id');
        $cookieSv = $req->cookie('auth_sv');

        if ($authToken === 'authenticated') {
            $profile = ProfileSecurityService::getSuperAdminProfile();
            $expectedSv = (int) ($profile['sessionVersion'] ?? 1);
            if (($cookieSv !== null && (int) $cookieSv !== $expectedSv) || ($cookieSv === null && $expectedSv > 1)) {
                return ['authenticated' => false, 'role' => null, 'permissions' => []];
            }
            return [
                'authenticated' => true,
                'role' => 'super_admin',
                'id' => 'super_admin',
                'name' => $profile['name'],
                'email' => $profile['email'],
                'avatarPath' => $profile['avatarPath'],
                'twoFactorEnabled' => (bool) ($profile['twoFactorEnabled'] ?? false),
                'emailOtpEnabled' => (bool) ($profile['emailOtpEnabled'] ?? false),
                'permissions' => ['*'],
            ];
        }

        if ($authToken === 'team_member' && $teamMemberId) {
            try {
                $member = TeamMember::find($teamMemberId);
                if ($member && $member->isActive) {
                    $expectedSv = max(1, (int) ($member->sessionVersion ?? 1));
                    if (($cookieSv !== null && (int) $cookieSv !== $expectedSv) || ($cookieSv === null && $expectedSv > 1)) {
                        return ['authenticated' => false, 'role' => null, 'permissions' => []];
                    }
                    return [
                        'authenticated' => true,
                        'role' => 'team_member',
                        'id' => $member->id,
                        'name' => $member->name,
                        'email' => $member->email,
                        'avatarPath' => $member->avatarPath,
                        'twoFactorEnabled' => (bool) ($member->twoFactorEnabled ?? false),
                        'emailOtpEnabled' => (bool) ($member->emailOtpEnabled ?? false),
                        'permissions' => is_array($member->permissions) ? $member->permissions : [],
                    ];
                }
            } catch (\Throwable $e) {
                // Ignore
            }
        }

        return [
            'authenticated' => false,
            'role' => null,
            'permissions' => [],
        ];
    }

    public static function hasPermission(array $session, string $permission): bool
    {
        if (empty($session['authenticated'])) {
            return false;
        }
        if (($session['role'] ?? null) === 'super_admin') {
            return true;
        }
        $perms = $session['permissions'] ?? [];
        return in_array('*', $perms, true) || in_array($permission, $perms, true);
    }

    private static function formatMember(TeamMember $m): array
    {
        return [
            'id' => $m->id,
            'name' => $m->name,
            'email' => $m->email,
            'permissions' => is_array($m->permissions) ? $m->permissions : [],
            'isActive' => (bool) $m->isActive,
            'lastLoginAt' => $m->lastLoginAt?->toISOString(),
            'createdAt' => $m->createdAt?->toISOString(),
        ];
    }

    public static function getAllMembers(): array
    {
        return TeamMember::orderByDesc('createdAt')
            ->get()
            ->map(fn (TeamMember $m) => self::formatMember($m))
            ->all();
    }

    public static function getMemberById(string $id): ?array
    {
        $m = TeamMember::find($id);
        return $m ? self::formatMember($m) : null;
    }

    public static function getMemberByEmail(string $email): ?array
    {
        $normalized = strtolower(trim($email));
        $m = TeamMember::whereRaw('LOWER(email) = ?', [$normalized])->first();
        return $m ? self::formatMember($m) : null;
    }

    public static function createMember(array $data): array
    {
        $created = TeamMember::create([
            'name' => trim((string) ($data['name'] ?? '')),
            'email' => strtolower(trim((string) ($data['email'] ?? ''))),
            'passwordHash' => password_hash((string) ($data['passwordPlain'] ?? ''), PASSWORD_BCRYPT),
            'permissions' => array_values(array_map('strval', $data['permissions'] ?? [])),
            'isActive' => array_key_exists('isActive', $data) ? (bool) $data['isActive'] : true,
        ]);

        return self::formatMember($created);
    }

    public static function updateMember(string $id, array $data): ?array
    {
        $member = TeamMember::find($id);
        if (!$member) {
            return null;
        }

        if (array_key_exists('name', $data)) {
            $member->name = trim((string) $data['name']);
        }
        if (array_key_exists('email', $data)) {
            $newEmail = strtolower(trim((string) $data['email']));
            if ($newEmail !== strtolower($member->email)) {
                $conflict = TeamMember::whereRaw('LOWER(email) = ?', [$newEmail])
                    ->where('id', '!=', $id)
                    ->exists();
                if ($conflict) {
                    throw new \RuntimeException('A team member with this email already exists.');
                }
                $member->email = $newEmail;
            }
        }
        if (!empty($data['passwordPlain'])) {
            $member->passwordHash = password_hash((string) $data['passwordPlain'], PASSWORD_BCRYPT);
        }
        if (array_key_exists('permissions', $data) && is_array($data['permissions'])) {
            $member->permissions = array_values(array_map('strval', $data['permissions']));
        }
        if (array_key_exists('isActive', $data)) {
            $member->isActive = (bool) $data['isActive'];
        }

        $member->save();
        return self::formatMember($member);
    }

    public static function deleteMember(string $id): void
    {
        TeamMember::where('id', $id)->delete();
    }

    public static function hasAnyPermission(?array $session, array $permissions): bool
    {
        foreach ($permissions as $permission) {
            if (self::hasPermission($session, (string) $permission)) {
                return true;
            }
        }
        return false;
    }

    public static function getSmtpConfig(): array
    {
        $defaults = [
            'host' => env('MAIL_HOST', ''),
            'port' => (int) env('MAIL_PORT', 587),
            'secure' => false,
            'user' => env('MAIL_USERNAME', ''),
            'pass' => env('MAIL_PASSWORD', ''),
            'fromEmail' => env('MAIL_FROM_ADDRESS', 'noreply@png101.com'),
            'fromName' => env('MAIL_FROM_NAME', 'Png101 Admin'),
        ];

        try {
            $setting = Setting::find(self::SMTP_SETTING_KEY);
            if ($setting && $setting->value) {
                $parsed = json_decode($setting->value, true);
                if (is_array($parsed)) {
                    return [
                        'host' => $parsed['host'] ?? $defaults['host'],
                        'port' => (int) ($parsed['port'] ?? $defaults['port']),
                        'secure' => (bool) ($parsed['secure'] ?? $defaults['secure']),
                        'user' => $parsed['user'] ?? $defaults['user'],
                        'pass' => $parsed['pass'] ?? $defaults['pass'],
                        'fromEmail' => $parsed['fromEmail'] ?? $defaults['fromEmail'],
                        'fromName' => $parsed['fromName'] ?? $defaults['fromName'],
                    ];
                }
            }
        } catch (\Throwable $e) {
            // Ignore
        }

        return $defaults;
    }

    public static function saveSmtpConfig(array $config): void
    {
        Setting::updateOrCreate(
            ['key' => self::SMTP_SETTING_KEY],
            ['value' => json_encode($config)]
        );
    }

    public static function sendDynamicMail(string $to, string $subject, string $html, ?string $plainText = null): array
    {
        $smtp = self::getSmtpConfig();
        $host = trim((string) ($smtp['host'] ?? ''));
        $user = trim((string) ($smtp['user'] ?? ''));
        $pass = (string) ($smtp['pass'] ?? '');

        if ($host === '') {
            return [
                'sent' => false,
                'success' => false,
                'mode' => 'manual_only',
                'error' => 'SMTP host is not configured',
            ];
        }

        $hasAuth = $user !== '';
        if ($hasAuth && $pass === '') {
            return [
                'sent' => false,
                'success' => false,
                'mode' => 'manual_only',
                'error' => 'SMTP password is required when a username is specified',
            ];
        }

        try {
            $port = (int) ($smtp['port'] ?? 587) ?: 587;
            $isSsl = !empty($smtp['secure']) || $port === 465;
            $scheme = $isSsl ? 'smtps' : 'smtp';
            $isLocalPlain = !$isSsl && ($port === 1025 || in_array(strtolower($host), ['127.0.0.1', 'localhost', '::1', 'mailpit'], true));

            $mailerConfig = [
                'transport' => 'smtp',
                'scheme' => $scheme,
                'host' => $host,
                'port' => $port,
                'username' => $hasAuth ? $user : null,
                'password' => $hasAuth ? $pass : null,
            ];
            if ($isLocalPlain) {
                $mailerConfig['auto_tls'] = false;
            }

            Mail::purge('dynamic_smtp');
            config(['mail.mailers.dynamic_smtp' => $mailerConfig]);

            $fromEmail = trim((string) ($smtp['fromEmail'] ?? ''));
            if ($fromEmail === '') {
                $fromEmail = $hasAuth ? $user : 'noreply@png101.local';
            }
            $fromName = trim((string) ($smtp['fromName'] ?? '')) ?: 'Png101';

            $brand = EmailTemplateService::getBrandContext();
            $replyTo = !empty($brand['supportEmail']) && filter_var($brand['supportEmail'], FILTER_VALIDATE_EMAIL)
                ? $brand['supportEmail']
                : $fromEmail;

            $textBody = $plainText !== null && trim($plainText) !== ''
                ? $plainText
                : trim(preg_replace('/\n{3,}/', "\n\n", html_entity_decode(strip_tags(str_replace(['<br>', '<br/>', '<br />', '</p>', '</tr>'], "\n", $html)), ENT_QUOTES, 'UTF-8')));

            Mail::mailer('dynamic_smtp')->send([], [], function ($message) use ($fromEmail, $fromName, $replyTo, $to, $subject, $html, $textBody) {
                $message->from($fromEmail, $fromName)
                    ->replyTo($replyTo, $fromName)
                    ->to($to)
                    ->subject($subject)
                    ->html($html)
                    ->text($textBody);
            });

            return ['sent' => true, 'success' => true, 'mode' => 'smtp'];
        } catch (\Throwable $e) {
            return [
                'sent' => false,
                'success' => false,
                'mode' => 'manual_only',
                'error' => $e->getMessage(),
            ];
        }
    }

    public static function sendTestEmail(string $toEmail): array
    {
        $tpl = EmailTemplateService::smtpTest();
        return self::sendDynamicMail($toEmail, $tpl['subject'], $tpl['html'], $tpl['text']);
    }

    public static function sendTeamInviteEmail(array $params): array
    {
        $tpl = EmailTemplateService::teamInvite(
            (string) ($params['name'] ?? $params['email'] ?? ''),
            (string) ($params['email'] ?? ''),
            (string) ($params['passwordPlain'] ?? ''),
            (string) ($params['loginUrl'] ?? '')
        );

        return self::sendDynamicMail((string) $params['email'], $tpl['subject'], $tpl['html'], $tpl['text']);
    }
}

