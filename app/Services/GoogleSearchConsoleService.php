<?php

namespace App\Services;

use App\Models\Setting;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;

class GoogleSearchConsoleService
{
    public const SETTING_KEY = 'gsc_oauth_config';
    public const OAUTH_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';

    public static function getConfig(): array
    {
        $defaults = [
            'clientId' => '',
            'clientSecret' => '',
            'siteUrl' => '',
            'accessToken' => '',
            'refreshToken' => '',
            'expiresAt' => 0,
            'connectedAt' => null,
        ];

        try {
            $setting = Setting::find(self::SETTING_KEY);
            if (!$setting || !is_string($setting->value) || $setting->value === '') {
                return $defaults;
            }
            $json = Crypt::decryptString($setting->value);
            $decoded = json_decode($json, true);
            if (!is_array($decoded)) {
                return $defaults;
            }
            return array_merge($defaults, $decoded);
        } catch (\Throwable) {
            return $defaults;
        }
    }

    public static function saveConfig(array $updates): array
    {
        $next = array_merge(self::getConfig(), $updates);
        Setting::updateOrCreate(
            ['key' => self::SETTING_KEY],
            ['value' => Crypt::encryptString(json_encode($next))]
        );
        return $next;
    }

    public static function disconnect(): void
    {
        $config = self::getConfig();
        if (!empty($config['accessToken'])) {
            try {
                \App\Support\HostingEnvironment::httpClient(10)
                    ->asForm()
                    ->post('https://oauth2.googleapis.com/revoke', [
                        'token' => $config['accessToken'],
                    ]);
            } catch (\Throwable) {
                // Ignore revoke errors
            }
        }

        self::saveConfig([
            'accessToken' => '',
            'refreshToken' => '',
            'expiresAt' => 0,
            'connectedAt' => null,
        ]);
        self::clearCache($config['siteUrl'] ?? '');
    }

    public static function clearCache(string $siteUrl = ''): void
    {
        foreach (['7d', '28d', '90d', '1y'] as $range) {
            Cache::forget('gsc_data_' . md5($siteUrl . '|' . $range));
        }
    }

    public static function getRedirectUri(): string
    {
        return rtrim(url('/admin/gsc/callback'), '/');
    }

    public static function getPublicStatus(): array
    {
        $cfg = self::getConfig();
        $hasClientId = trim((string) $cfg['clientId']) !== '';
        $hasClientSecret = trim((string) $cfg['clientSecret']) !== '';
        $connected = trim((string) $cfg['refreshToken']) !== '' || (
            trim((string) $cfg['accessToken']) !== '' && (int) $cfg['expiresAt'] > time()
        );

        return [
            'configured' => $hasClientId && $hasClientSecret,
            'connected' => $connected,
            'clientId' => (string) $cfg['clientId'],
            'hasClientSecret' => $hasClientSecret,
            'siteUrl' => (string) $cfg['siteUrl'],
            'connectedAt' => $cfg['connectedAt'],
            'redirectUri' => self::getRedirectUri(),
        ];
    }

    public static function buildAuthUrl(string $state): string
    {
        $cfg = self::getConfig();
        $params = http_build_query([
            'client_id' => trim((string) $cfg['clientId']),
            'redirect_uri' => self::getRedirectUri(),
            'response_type' => 'code',
            'scope' => self::OAUTH_SCOPE,
            'access_type' => 'offline',
            'prompt' => 'consent',
            'include_granted_scopes' => 'true',
            'state' => $state,
        ]);

        return 'https://accounts.google.com/o/oauth2/v2/auth?' . $params;
    }

    public static function exchangeCode(string $code): array
    {
        $cfg = self::getConfig();
        $response = \App\Support\HostingEnvironment::httpClient(20)
            ->asForm()
            ->post('https://oauth2.googleapis.com/token', [
                'code' => $code,
                'client_id' => trim((string) $cfg['clientId']),
                'client_secret' => trim((string) $cfg['clientSecret']),
                'redirect_uri' => self::getRedirectUri(),
                'grant_type' => 'authorization_code',
            ]);

        if (!$response->successful()) {
            $err = $response->json('error_description') ?: $response->json('error') ?: 'Token exchange failed';
            throw new \RuntimeException((string) $err);
        }

        $data = $response->json();
        $accessToken = (string) ($data['access_token'] ?? '');
        $refreshToken = (string) ($data['refresh_token'] ?? $cfg['refreshToken'] ?? '');
        $expiresIn = max(60, (int) ($data['expires_in'] ?? 3600));

        if ($accessToken === '') {
            throw new \RuntimeException('Google did not return an access token.');
        }

        $updated = self::saveConfig([
            'accessToken' => $accessToken,
            'refreshToken' => $refreshToken,
            'expiresAt' => time() + $expiresIn - 60,
            'connectedAt' => now()->toIso8601String(),
        ]);

        // Auto-select a property if none is selected yet
        if (trim((string) $updated['siteUrl']) === '') {
            try {
                $sites = self::listSites();
                if (!empty($sites)) {
                    $host = parse_url(url('/'), PHP_URL_HOST) ?: '';
                    $preferred = null;
                    foreach ($sites as $site) {
                        if ($host !== '' && str_contains(strtolower($site['siteUrl']), strtolower($host))) {
                            $preferred = $site['siteUrl'];
                            break;
                        }
                    }
                    self::saveConfig(['siteUrl' => $preferred ?: $sites[0]['siteUrl']]);
                }
            } catch (\Throwable) {
                // User can still pick manually
            }
        }

        return self::getConfig();
    }

    public static function getValidAccessToken(): ?string
    {
        $cfg = self::getConfig();
        if (trim((string) $cfg['accessToken']) !== '' && (int) $cfg['expiresAt'] > time()) {
            return (string) $cfg['accessToken'];
        }

        if (trim((string) $cfg['refreshToken']) === '') {
            return null;
        }

        $response = \App\Support\HostingEnvironment::httpClient(20)
            ->asForm()
            ->post('https://oauth2.googleapis.com/token', [
                'client_id' => trim((string) $cfg['clientId']),
                'client_secret' => trim((string) $cfg['clientSecret']),
                'refresh_token' => trim((string) $cfg['refreshToken']),
                'grant_type' => 'refresh_token',
            ]);

        if (!$response->successful()) {
            return null;
        }

        $data = $response->json();
        $accessToken = (string) ($data['access_token'] ?? '');
        if ($accessToken === '') {
            return null;
        }

        $expiresIn = max(60, (int) ($data['expires_in'] ?? 3600));
        self::saveConfig([
            'accessToken' => $accessToken,
            'expiresAt' => time() + $expiresIn - 60,
        ]);

        return $accessToken;
    }

    public static function listSites(): array
    {
        $token = self::getValidAccessToken();
        if (!$token) {
            throw new \RuntimeException('Not connected to Google Search Console.');
        }

        $response = \App\Support\HostingEnvironment::httpClient(20)
            ->withToken($token)
            ->get('https://www.googleapis.com/webmasters/v3/sites');

        if (!$response->successful()) {
            $err = $response->json('error.message') ?: 'Failed to list Search Console properties.';
            throw new \RuntimeException((string) $err);
        }

        $entries = $response->json('siteEntry') ?? [];
        $sites = [];
        foreach ($entries as $entry) {
            $siteUrl = (string) ($entry['siteUrl'] ?? '');
            if ($siteUrl !== '') {
                $sites[] = [
                    'siteUrl' => $siteUrl,
                    'permissionLevel' => (string) ($entry['permissionLevel'] ?? ''),
                ];
            }
        }
        return $sites;
    }

    private static function querySearchAnalytics(string $token, string $siteUrl, array $payload): array
    {
        $encoded = rawurlencode($siteUrl);
        $url = "https://www.googleapis.com/webmasters/v3/sites/{$encoded}/searchAnalytics/query";

        $response = \App\Support\HostingEnvironment::httpClient(25)
            ->withToken($token)
            ->post($url, $payload);

        if (!$response->successful()) {
            $err = $response->json('error.message') ?: 'Google Search Console API query failed.';
            throw new \RuntimeException((string) $err);
        }

        return $response->json('rows') ?? [];
    }

    public static function getAnalytics(string $range = '28d', bool $forceRefresh = false): array
    {
        $cfg = self::getConfig();
        $siteUrl = trim((string) ($cfg['siteUrl'] ?? ''));
        if ($siteUrl === '') {
            throw new \RuntimeException('Please select a Google Search Console property first.');
        }

        $allowedRanges = ['7d' => 7, '28d' => 28, '90d' => 90, '1y' => 365];
        $days = $allowedRanges[$range] ?? 28;
        $normalizedRange = array_key_exists($range, $allowedRanges) ? $range : '28d';

        $cacheKey = 'gsc_data_' . md5($siteUrl . '|' . $normalizedRange);
        if ($forceRefresh) {
            Cache::forget($cacheKey);
        }

        return Cache::remember($cacheKey, now()->addMinutes(30), function () use ($siteUrl, $days, $normalizedRange) {
            $token = self::getValidAccessToken();
            if (!$token) {
                throw new \RuntimeException('Google Search Console session expired. Please reconnect.');
            }

            // GSC data typically has a 2-3 day delay; endDate = yesterday captures latest available
            $endDate = now()->subDay()->format('Y-m-d');
            $startDate = now()->subDays($days)->format('Y-m-d');

            $dateRows = self::querySearchAnalytics($token, $siteUrl, [
                'startDate' => $startDate,
                'endDate' => $endDate,
                'dimensions' => ['date'],
                'rowLimit' => 400,
            ]);

            $queryRows = self::querySearchAnalytics($token, $siteUrl, [
                'startDate' => $startDate,
                'endDate' => $endDate,
                'dimensions' => ['query'],
                'rowLimit' => 50,
            ]);

            $pageRows = self::querySearchAnalytics($token, $siteUrl, [
                'startDate' => $startDate,
                'endDate' => $endDate,
                'dimensions' => ['page'],
                'rowLimit' => 30,
            ]);

            $countryRows = self::querySearchAnalytics($token, $siteUrl, [
                'startDate' => $startDate,
                'endDate' => $endDate,
                'dimensions' => ['country'],
                'rowLimit' => 15,
            ]);

            $deviceRows = self::querySearchAnalytics($token, $siteUrl, [
                'startDate' => $startDate,
                'endDate' => $endDate,
                'dimensions' => ['device'],
                'rowLimit' => 5,
            ]);

            $totalClicks = 0;
            $totalImpressions = 0;
            $weightedPos = 0.0;
            $timeline = [];

            foreach ($dateRows as $r) {
                $clicks = (int) round((float) ($r['clicks'] ?? 0));
                $impressions = (int) round((float) ($r['impressions'] ?? 0));
                $ctr = round(((float) ($r['ctr'] ?? 0)) * 100, 2);
                $pos = round((float) ($r['position'] ?? 0), 1);

                $totalClicks += $clicks;
                $totalImpressions += $impressions;
                $weightedPos += $pos * max(1, $impressions);

                $timeline[] = [
                    'date' => (string) ($r['keys'][0] ?? ''),
                    'clicks' => $clicks,
                    'impressions' => $impressions,
                    'ctr' => $ctr,
                    'position' => $pos,
                ];
            }

            $avgCtr = $totalImpressions > 0 ? round(($totalClicks / $totalImpressions) * 100, 2) : 0;
            $avgPosition = $totalImpressions > 0 ? round($weightedPos / $totalImpressions, 1) : 0;

            $formatRows = static function (array $rows): array {
                return array_map(static function ($r) {
                    return [
                        'key' => (string) ($r['keys'][0] ?? ''),
                        'clicks' => (int) round((float) ($r['clicks'] ?? 0)),
                        'impressions' => (int) round((float) ($r['impressions'] ?? 0)),
                        'ctr' => round(((float) ($r['ctr'] ?? 0)) * 100, 2),
                        'position' => round((float) ($r['position'] ?? 0), 1),
                    ];
                }, $rows);
            };

            return [
                'siteUrl' => $siteUrl,
                'range' => $normalizedRange,
                'startDate' => $startDate,
                'endDate' => $endDate,
                'fetchedAt' => now()->toIso8601String(),
                'kpis' => [
                    'clicks' => $totalClicks,
                    'impressions' => $totalImpressions,
                    'ctr' => $avgCtr,
                    'position' => $avgPosition,
                ],
                'timeline' => $timeline,
                'queries' => $formatRows($queryRows),
                'pages' => $formatRows($pageRows),
                'countries' => $formatRows($countryRows),
                'devices' => $formatRows($deviceRows),
            ];
        });
    }
}
