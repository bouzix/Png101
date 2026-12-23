<?php

namespace App\Services;

use App\Models\ApiKey;
use App\Models\Setting;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class GeminiService
{
    public static function activeKeySettingName(?array $session): ?string
    {
        if (!$session || empty($session['authenticated'])) {
            return null;
        }
        if (($session['role'] ?? null) === 'super_admin') {
            return 'active_api_key_id:super_admin';
        }
        $memberId = trim((string) ($session['id'] ?? ''));
        return $memberId !== '' ? 'active_api_key_id:member:' . $memberId : null;
    }

    public static function getUserActiveKeyId(?array $session): ?string
    {
        $settingName = self::activeKeySettingName($session);
        if ($settingName) {
            $setting = Setting::find($settingName);
            if ($setting !== null) {
                $savedId = trim((string) $setting->value);
                if ($savedId === '') {
                    return null;
                }
                $key = ApiKey::find($savedId);
                if ($key && $key->isAccessibleBy($session)) {
                    return $key->id;
                }
                return null;
            }
        }

        $fallback = ApiKey::where('isActive', true)->first();
        if ($fallback && ($session === null || $fallback->isAccessibleBy($session))) {
            return $fallback->id;
        }

        return null;
    }

    public static function setUserActiveKeyId(?array $session, ?string $apiKeyId): void
    {
        $settingName = self::activeKeySettingName($session);
        if (!$settingName) {
            return;
        }
        Setting::updateOrCreate(
            ['key' => $settingName],
            ['value' => trim((string) ($apiKeyId ?? ''))]
        );
    }

    public static function getActiveApiKey(?array $session = null): ?ApiKey
    {
        if ($session === null && app()->bound('request')) {
            try {
                $session = TeamService::getCurrentSession(request());
            } catch (\Throwable) {
                $session = null;
            }
        }

        $userActiveId = self::getUserActiveKeyId($session);
        if ($userActiveId !== null) {
            $active = ApiKey::find($userActiveId);
            if ($active) {
                return $active;
            }
        }

        if ($session !== null) {
            return ApiKey::orderBy('createdAt', 'desc')
                ->get()
                ->first(fn(ApiKey $k) => $k->isAccessibleBy($session));
        }

        return ApiKey::where('isActive', true)->first();
    }

    /**
     * Map UI / database model versions to active upstream Gemini endpoints
     * (matching F:\Antigravity Projects\png-finder V4).
     */
    public static function resolveModel(?string $modelName = null): string
    {
        $clean = trim((string) $modelName);

        return match ($clean) {
            'gemini-3.8-flash', '3.8' => 'gemini-3-flash-preview',
            'gemini-3.0-pro', '3.0' => 'gemini-3.1-pro-preview',
            '2.5', '' => 'gemini-2.5-flash',
            default => $clean,
        };
    }

    /**
     * Build an HTTP client with strict TLS verification, falling back to an
     * installed Windows CA bundle when local Windows PHP has no curl.cainfo.
     */
    private static function httpClient(): PendingRequest
    {
        return \App\Support\HostingEnvironment::httpClient(60);
    }

    private static function classifyApiError(Response $response): array
    {
        $status = $response->status();
        $apiStatus = strtoupper((string) ($response->json('error.status') ?? ''));
        $rawMessage = (string) ($response->json('error.message') ?? $response->body());
        $detailsJson = strtolower((string) json_encode($response->json('error.details') ?? []));
        $haystack = strtolower($rawMessage) . ' ' . $detailsJson;

        Log::warning('Gemini API error', [
            'status' => $status,
            'api_status' => $apiStatus,
            'message' => $rawMessage,
        ]);

        if (
            in_array($status, [401, 403], true) ||
            $apiStatus === 'PERMISSION_DENIED' ||
            str_contains($haystack, 'api_key_invalid') ||
            str_contains($haystack, 'api key not valid') ||
            str_contains($haystack, 'api key expired')
        ) {
            return [
                'errorType' => 'invalid_key',
                'retrySeconds' => null,
                'message' => 'Invalid or disabled API key. Please switch or update your key.',
            ];
        }

        if (
            $status === 429 ||
            $apiStatus === 'RESOURCE_EXHAUSTED' ||
            str_contains($haystack, 'quota') ||
            str_contains($haystack, 'rate limit')
        ) {
            $isPerDay = str_contains($haystack, 'per day') ||
                str_contains($haystack, 'perday') ||
                str_contains($haystack, 'requests per day') ||
                preg_match('/retry in\s+\d+h/i', $rawMessage) === 1;

            if ($isPerDay) {
                return [
                    'errorType' => 'rate_limit_day',
                    'retrySeconds' => null,
                    'message' => 'Daily limit reached (20 requests/day). Switch API key or try again later.',
                ];
            }

            $isPerMinute = str_contains($haystack, 'per minute') ||
                str_contains($haystack, 'perminute') ||
                str_contains($haystack, 'requests per minute') ||
                preg_match('/retry in\s+\d+(?:\.\d+)?s\b/i', $rawMessage) === 1;

            if ($isPerMinute) {
                if (preg_match('/retry in\s+(\d+)(?:\.\d+)?s\b/i', $rawMessage, $m)) {
                    $secs = max(5, (int) $m[1]);
                    return [
                        'errorType' => 'rate_limit_minute',
                        'retrySeconds' => $secs,
                        'message' => "Rate limit reached (requests/min). Please wait {$m[1]}s and try again.",
                    ];
                }
                return [
                    'errorType' => 'rate_limit_minute',
                    'retrySeconds' => 60,
                    'message' => 'Rate limit reached (requests/min). Please wait a few seconds and try again.',
                ];
            }

            return [
                'errorType' => 'quota_exceeded',
                'retrySeconds' => null,
                'message' => 'API quota exceeded. Switch to another API key or check your plan.',
            ];
        }

        if (
            in_array($status, [500, 502, 503, 504], true) ||
            $apiStatus === 'UNAVAILABLE' ||
            str_contains($haystack, 'overloaded') ||
            str_contains($haystack, 'high demand') ||
            str_contains($haystack, 'try again later')
        ) {
            return [
                'errorType' => 'busy',
                'retrySeconds' => 15,
                'message' => 'AI model is busy right now. Please try again in a moment.',
            ];
        }

        if (
            $status === 404 ||
            $apiStatus === 'NOT_FOUND' ||
            str_contains($haystack, 'not found for api version') ||
            str_contains($haystack, 'not supported')
        ) {
            return [
                'errorType' => 'unavailable_model',
                'retrySeconds' => null,
                'message' => 'Selected AI model is unavailable. Try another model version.',
            ];
        }

        return [
            'errorType' => 'other',
            'retrySeconds' => null,
            'message' => 'AI generation failed. Please try again or switch API key.',
        ];
    }

    private static function formatApiError(Response $response): string
    {
        return self::classifyApiError($response)['message'];
    }

    private static function postGenerateContent(string $resolvedModel, string $apiKey, array $parts): array
    {
        $endpoint = "https://generativelanguage.googleapis.com/v1beta/models/{$resolvedModel}:generateContent?key=" . urlencode($apiKey);

        try {
            $response = self::httpClient()->post($endpoint, [
                'contents' => [
                    ['parts' => $parts],
                ],
                'generationConfig' => [
                    'responseMimeType' => 'application/json',
                ],
            ]);
        } catch (ConnectionException $e) {
            Log::warning('Gemini API connection/timeout error', ['message' => $e->getMessage()]);
            throw new \RuntimeException('AI request timed out. Please try again.');
        }

        if (!$response->successful()) {
            throw new \RuntimeException(self::formatApiError($response));
        }

        $text = $response->json('candidates.0.content.parts.0.text');
        if (!is_string($text) || trim($text) === '') {
            $finishReason = strtoupper((string) (
                $response->json('candidates.0.finishReason') ??
                $response->json('promptFeedback.blockReason') ??
                ''
            ));
            if (in_array($finishReason, ['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII'], true)) {
                throw new \RuntimeException('Image was blocked by AI safety filters. Try adding manual hints.');
            }
            throw new \RuntimeException('AI returned an empty response. Please try again.');
        }

        $cleaned = preg_replace('/^```(?:json)?\s*|\s*```$/i', '', trim($text)) ?? trim($text);
        $decoded = json_decode($cleaned, true);
        if (!is_array($decoded)) {
            throw new \RuntimeException('AI returned an unexpected format. Please try again.');
        }

        return $decoded;
    }

    private static function buildMetadataParts(string $imageBase64, array $hints = []): array
    {
        $mimeType = 'image/png';
        $base64Data = $imageBase64;

        if (preg_match('/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s', $imageBase64, $matches)) {
            $mimeType = $matches[1];
            $base64Data = $matches[2];
        }

        $cleanHints = array_values(array_filter(array_map(
            fn ($h) => is_string($h) ? trim($h) : '',
            $hints
        ), fn ($h) => $h !== ''));

        $hintsSection = '';
        if (!empty($cleanHints)) {
            $hintsList = implode(', ', array_map(fn ($h) => '"' . addslashes($h) . '"', $cleanHints));
            $hintsSection = "\n\nIMPORTANT USER HINTS / CONTEXT:\n"
                . "The user has provided the following factual hints identifying this specific image: [{$hintsList}].\n"
                . "You MUST use these hints as the primary context to accurately identify the subject, brand, character, logo, or object in the image, and reflect this identity in the title, altText, description, and tags.";
        }

        $prompt = <<<PROMPT
You are an SEO and visual-description specialist for a transparent PNG library (for personal and educational non-commercial use).
Analyze the provided image carefully and generate accurate, unique metadata.{$hintsSection}

Guidelines:
- title: Clear, accurate, natural SEO title describing the exact subject (avoid keyword stuffing).
- shortTitle: Very short, clean 2-4 word card label ending with PNG (e.g. if title is 'Official TikTok Logo PNG Transparent - Social Media App Icon Download', shortTitle must be 'TikTok Logo PNG').
- altText: Concise, literal accessibility description of what is visually depicted in the image.
- description: Write 2 to 3 natural, genuinely unique sentences (45-75 words) describing the specific visual details you actually see (colors, shapes, style, typography, composition, and clean transparent cutout edges) along with practical personal or educational use cases (such as school slides, fan art, personal projects, or mockups). Do NOT use repetitive robotic openings like "Download this high-quality..." or "Perfect for A, B, and C." Never suggest commercial or professional branding use for third-party logos, brands, or copyrighted characters.
- tags: Generate ONLY genuinely specific, high-value tags for this image (aim for 12-20 tags for rich subjects, 8-12 for simple shapes/icons, strict maximum 30 — NEVER pad with generic filler). Cover these 5 specific angles where applicable:
  1. Exact subject name, common aliases, or search variants (e.g. "Audi", "Audi Logo", "Four Rings").
  2. Parent category, niche, industry, or franchise (e.g. "Automotive Emblem", "German Car Brand", "One Piece", "Straw Hat Pirates").
  3. Specific visual details actually depicted: objects, pose, expression, shapes, or symbols (e.g. "Chrome Rings", "Red Wordmark", "Cloud Aura", "Tribal Wings").
  4. Specific visual style & dominant color combos as concrete phrases (e.g. "3D Metallic", "Silver and Red", "Black Tribal Silhouette", "Watercolor Floral") — never bare vague words.
  5. Real-world theme, topic, or occasion people actually search for (e.g. "Road Safety", "Bicycle Lane", "Wedding Invitation", "Autumn Leaves").
  Strictly DO NOT include vague or site-wide generic filler tags such as "digital art", "digital asset", "transparent", "transparent background", "transparent png", "transparent image", "png", "png image", "high quality", "hd", "free", "download", "clipart", "cutout", "character cutout", "graphic design", "design element", "vector", "vector style", "graphic", "design", "fan art asset", "overlay", "background", "image", "photo", "picture", "web design", "clean", or "professional", and do not append "PNG" to every tag.

Required Output Format (JSON):
{
  "title": "...",
  "shortTitle": "...",
  "altText": "...",
  "description": "...",
  "tags": ["tag1", "tag2", ...]
}
PROMPT;

        return [
            ['text' => $prompt],
            [
                'inlineData' => [
                    'mimeType' => $mimeType,
                    'data' => $base64Data,
                ],
            ],
        ];
    }

    private const GENERIC_FILLER_TAGS = [
        'transparent', 'transparent background', 'transparent png', 'transparent image', 'transparent cutout',
        'png', 'png image', 'png file', 'png transparent', 'no background', 'isolated',
        'digital art', 'digital asset', 'graphic design', 'graphic design element', 'design element',
        'design', 'graphic', 'graphics', 'art', 'artwork', 'asset', 'illustration',
        'clipart', 'clip art', 'cutout', 'character cutout', 'image cutout',
        'high quality', 'high resolution', 'high res', 'hd', '4k', 'ultra hd',
        'free', 'download', 'free download', 'free png', 'vector style', 'vector',
        'background', 'image', 'images', 'photo', 'picture', 'overlay',
        'web design', 'clean', 'professional', 'fan art asset', 'anime graphic', 'anime edit', 'anime png',
    ];

    private static function sanitizeGeneratedMetadata(array $decoded): array
    {
        if (isset($decoded['tags']) && is_array($decoded['tags'])) {
            $blocklist = array_flip(self::GENERIC_FILLER_TAGS);
            $seen = [];
            $cleanTags = [];

            foreach ($decoded['tags'] as $rawTag) {
                if (!is_string($rawTag)) {
                    continue;
                }
                $tag = trim(preg_replace('/\s+/', ' ', $rawTag) ?? '');
                if ($tag === '' || mb_strlen($tag, 'UTF-8') < 2) {
                    continue;
                }
                $lower = mb_strtolower($tag, 'UTF-8');
                if (isset($blocklist[$lower]) || isset($seen[$lower])) {
                    continue;
                }
                $seen[$lower] = true;
                $cleanTags[] = $tag;
                if (count($cleanTags) >= 30) {
                    break;
                }
            }

            $decoded['tags'] = $cleanTags;
        }

        return $decoded;
    }

    public static function generateImageMetadata(string $imageBase64, ?string $modelName = null, array $hints = []): array
    {
        $activeKey = self::getActiveApiKey();
        if (!$activeKey || !$activeKey->key) {
            throw new \RuntimeException('No active API key found. Please add and activate an API key in Settings > API Keys.');
        }

        $resolvedModel = trim((string) $modelName) !== ''
            ? self::resolveModel($modelName)
            : self::resolveModel($activeKey->modelVersion ?? '2.5');

        return self::sanitizeGeneratedMetadata(
            self::postGenerateContent($resolvedModel, $activeKey->key, self::buildMetadataParts($imageBase64, $hints))
        );
    }

    public static function generateImageMetadataForBatch(string $imageBase64, ApiKey $apiKey, array $hints = []): array
    {
        if (!$apiKey->key) {
            return [
                'success' => false,
                'error' => 'API key is empty.',
                'errorType' => 'invalid_key',
                'retrySeconds' => null,
            ];
        }

        $resolvedModel = self::resolveModel($apiKey->modelVersion ?? '2.5');
        $endpoint = "https://generativelanguage.googleapis.com/v1beta/models/{$resolvedModel}:generateContent?key=" . urlencode($apiKey->key);

        try {
            $response = self::httpClient()->post($endpoint, [
                'contents' => [
                    ['parts' => self::buildMetadataParts($imageBase64, $hints)],
                ],
                'generationConfig' => [
                    'responseMimeType' => 'application/json',
                ],
            ]);
        } catch (ConnectionException $e) {
            Log::warning('Gemini API batch connection/timeout error', ['message' => $e->getMessage()]);
            return [
                'success' => false,
                'error' => 'AI request timed out. Please try again.',
                'errorType' => 'timeout',
                'retrySeconds' => 10,
            ];
        }

        if (!$response->successful()) {
            $classified = self::classifyApiError($response);
            return [
                'success' => false,
                'error' => $classified['message'],
                'errorType' => $classified['errorType'],
                'retrySeconds' => $classified['retrySeconds'],
            ];
        }

        $text = $response->json('candidates.0.content.parts.0.text');
        if (!is_string($text) || trim($text) === '') {
            $finishReason = strtoupper((string) (
                $response->json('candidates.0.finishReason') ??
                $response->json('promptFeedback.blockReason') ??
                ''
            ));
            if (in_array($finishReason, ['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII'], true)) {
                return [
                    'success' => false,
                    'error' => 'Image was blocked by AI safety filters.',
                    'errorType' => 'safety',
                    'retrySeconds' => null,
                ];
            }
            return [
                'success' => false,
                'error' => 'AI returned an empty response.',
                'errorType' => 'other',
                'retrySeconds' => null,
            ];
        }

        $cleaned = preg_replace('/^```(?:json)?\s*|\s*```$/i', '', trim($text)) ?? trim($text);
        $decoded = json_decode($cleaned, true);
        if (!is_array($decoded)) {
            return [
                'success' => false,
                'error' => 'AI returned an unexpected format.',
                'errorType' => 'other',
                'retrySeconds' => null,
            ];
        }

        return [
            'success' => true,
            'data' => self::sanitizeGeneratedMetadata($decoded),
        ];
    }

    public static function generateTextJson(string $prompt, ?string $modelName = null): array
    {
        $activeKey = self::getActiveApiKey();
        if (!$activeKey || !$activeKey->key) {
            throw new \RuntimeException('No active API key found. Please add and activate an API key in Settings > API Keys.');
        }

        $resolvedModel = trim((string) $modelName) !== ''
            ? self::resolveModel($modelName)
            : self::resolveModel($activeKey->modelVersion ?? '2.5');

        return self::postGenerateContent($resolvedModel, $activeKey->key, [
            ['text' => $prompt],
        ]);
    }
}
