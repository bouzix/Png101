<?php

namespace App\Http\Controllers;

use App\Models\Collection;
use App\Models\Download;
use App\Models\Image;
use App\Models\ImageView;
use App\Models\SearchLog;
use App\Services\AnalyticsService;
use App\Services\CollectionService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AnalyticsController extends Controller
{
    public function track(Request $request)
    {
        try {
            $imageId = $request->input('imageId');
            $eventType = $request->input('eventType');

            if ($eventType === 'view' && $imageId) {
                AnalyticsService::recordImageView($imageId);
                return response()->json(['success' => true]);
            }

            $deviceType = AnalyticsService::detectDevice($request->userAgent());
            $country = AnalyticsService::detectCountryForRequest($request);

            AnalyticsService::recordDownload([
                'imageId' => $imageId,
                'deviceType' => $deviceType,
                'country' => $country['countryCode'],
                'countryName' => $country['countryName'],
                'isCustomSize' => (bool) $request->input('isCustomSize', false),
                'resolution' => $request->input('resolution'),
            ]);

            return response()->json(['success' => true]);
        } catch (\Throwable $e) {
            return response()->json(['success' => false], 500);
        }
    }

    private function countryFlag(?string $code): string
    {
        $c = strtoupper(trim((string) $code));
        if (strlen($c) === 2 && ctype_alpha($c) && !in_array($c, ['XX', 'T1'], true)) {
            return mb_chr(0x1F1E6 + ord($c[0]) - 65, 'UTF-8')
                . mb_chr(0x1F1E6 + ord($c[1]) - 65, 'UTF-8');
        }
        return '🌐';
    }

    public function stats(Request $request)
    {
        $session = \App\Services\TeamService::getCurrentSession($request);
        if (!\App\Services\TeamService::hasPermission($session, 'view_analytics')) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        try {
            $includeBots = $this->parseIncludeBots($request);
            $range = $request->query('range', '7d');
            $searchRange = $request->query('searchRange', $range);
            $deviceFilter = $request->query('device');
            $countryFilter = $request->query('country');
            $tagsParam = $request->query('tags', '');
            $filterTags = array_values(array_filter(array_map(fn($t) => strtolower(trim($t)), explode(',', (string) $tagsParam))));
            $minDownloads = max(0, (int) $request->query('minDownloads', 0));
            $sortBy = $request->query('sortBy', 'downloads_desc');
            $page = max(1, (int) $request->query('page', 1));
            $limit = max(1, min(100, (int) $request->query('limit', 10)));

            $dateThreshold = AnalyticsService::getRangeStartDate($range);
            $searchDateThreshold = AnalyticsService::getRangeStartDate($searchRange);
            $diffSeconds = max(1, (int) abs(now()->diffInSeconds($dateThreshold, false)));
            $prevStart = $dateThreshold->copy()->subSeconds($diffSeconds);

            $totalImages = Image::count();
            $totalDownloads = Download::when(!$includeBots, fn($q) => $q->where('isBot', false))->count();
            $publishedImages = Image::where('status', 'published')->count();
            $draftImages = Image::where('status', 'draft')->count();

            $allPublished = Image::withCount([
                'downloads' => fn($q) => $q->when(!$includeBots, fn($dq) => $dq->where('isBot', false)),
            ])
                ->where('status', 'published')
                ->get();

            $periodDownloads = Download::where('createdAt', '>=', $dateThreshold)
                ->when(!$includeBots, fn($q) => $q->where('isBot', false))
                ->get();
            $prevPeriodDownloadsCount = Download::where('createdAt', '>=', $prevStart)
                ->where('createdAt', '<', $dateThreshold)
                ->when(!$includeBots, fn($q) => $q->where('isBot', false))
                ->count();

            $filteredDownloads = $periodDownloads->filter(function ($d) use ($deviceFilter, $countryFilter) {
                if ($deviceFilter && $deviceFilter !== 'all' && $d->deviceType !== $deviceFilter) {
                    return false;
                }
                if ($countryFilter && $countryFilter !== 'all' && strtoupper((string) $d->country) !== strtoupper($countryFilter)) {
                    return false;
                }
                return true;
            });

            $recentDownloads = DB::table('Download as d')
                ->leftJoin('Image as i', 'd.imageId', '=', 'i.id')
                ->when(!$includeBots, fn($q) => $q->where('d.isBot', false))
                ->select([
                    'd.id', 'd.imageId', 'd.deviceType', 'd.country', 'd.countryName',
                    'd.isCustomSize', 'd.resolution', 'd.createdAt',
                    'i.name as imageName', 'i.filename as imageFilename', 'i.path as imagePath', 'i.previewPath as imagePreviewPath',
                ])
                ->orderByDesc('d.createdAt')
                ->limit(10)
                ->get()
                ->map(function ($r) {
                    $relPath = $r->imagePreviewPath ?: ($r->imagePath ?: '');
                    $imgUrl = $relPath ? '/' . ltrim($relPath, '/') : '';
                    return [
                        'id' => $r->id,
                        'imageId' => $r->imageId,
                        'imageTitle' => $r->imageName ?: ($r->imageFilename ?: 'PNG Image'),
                        'imageUrl' => $imgUrl,
                        'deviceType' => $r->deviceType ?: 'desktop',
                        'countryCode' => $r->country ?: 'XX',
                        'countryName' => $r->countryName ?: 'Unknown',
                        'countryFlag' => $this->countryFlag($r->country),
                        'isCustomSize' => (bool) $r->isCustomSize,
                        'resolution' => $r->resolution ?: '',
                        'createdAt' => $r->createdAt,
                    ];
                });

            $totalViews = ImageView::when(!$includeBots, fn($q) => $q->where('isBot', false))->count();
            $botViewsInPeriod = ImageView::where('createdAt', '>=', $dateThreshold)->where('isBot', true)->count();
            $periodViewRows = ImageView::where('createdAt', '>=', $dateThreshold)
                ->when(!$includeBots, fn($q) => $q->where('isBot', false))
                ->get(['imageId', 'country', 'countryName', 'device']);

            $viewsByImage = [];
            $viewCountryCounts = [];
            $viewDeviceCounts = ['desktop' => 0, 'mobile' => 0, 'tablet' => 0];
            $viewCountriesByImageRaw = [];

            foreach ($periodViewRows as $v) {
                $imgId = $v->imageId;
                if ($imgId) {
                    $viewsByImage[$imgId] = ($viewsByImage[$imgId] ?? 0) + 1;
                }

                $vDev = strtolower((string) ($v->device ?: 'desktop'));
                if (isset($viewDeviceCounts[$vDev])) {
                    $viewDeviceCounts[$vDev]++;
                } else {
                    $viewDeviceCounts['desktop']++;
                }

                $vCode = strtoupper((string) ($v->country ?: 'XX'));
                if ($vCode !== '' && $vCode !== 'XX' && $vCode !== 'UNKNOWN') {
                    $vName = $v->countryName ?: AnalyticsService::countryNameFromCode($vCode);
                    if (!isset($viewCountryCounts[$vCode])) {
                        $viewCountryCounts[$vCode] = [
                            'country' => $vCode,
                            'name' => $vName,
                            'flag' => $this->countryFlag($vCode),
                            'count' => 0,
                        ];
                    }
                    $viewCountryCounts[$vCode]['count']++;

                    if ($imgId) {
                        if (!isset($viewCountriesByImageRaw[$imgId][$vCode])) {
                            $viewCountriesByImageRaw[$imgId][$vCode] = [
                                'country' => $vCode,
                                'name' => $vName,
                                'flag' => $this->countryFlag($vCode),
                                'count' => 0,
                            ];
                        }
                        $viewCountriesByImageRaw[$imgId][$vCode]['count']++;
                    }
                }
            }

            $periodViews = array_sum($viewsByImage);

            $topViewCountries = array_values($viewCountryCounts);
            usort($topViewCountries, fn($a, $b) => $b['count'] <=> $a['count']);
            $topViewCountries = array_slice($topViewCountries, 0, 10);

            $viewDeviceBreakdown = [];
            foreach ($viewDeviceCounts as $device => $count) {
                if ($count > 0 || $device === 'desktop' || $device === 'mobile') {
                    $viewDeviceBreakdown[] = ['device' => $device, 'count' => $count];
                }
            }

            $recentViews = DB::table('ImageView as v')
                ->leftJoin('Image as i', 'v.imageId', '=', 'i.id')
                ->when(!$includeBots, fn($q) => $q->where('v.isBot', false))
                ->select([
                    'v.id', 'v.imageId', 'v.device', 'v.country', 'v.countryName', 'v.createdAt',
                    'i.name as imageName', 'i.filename as imageFilename', 'i.path as imagePath', 'i.previewPath as imagePreviewPath',
                ])
                ->orderByDesc('v.createdAt')
                ->limit(10)
                ->get()
                ->map(function ($r) {
                    $relPath = $r->imagePreviewPath ?: ($r->imagePath ?: '');
                    $imgUrl = $relPath ? '/' . ltrim($relPath, '/') : '';
                    return [
                        'id' => $r->id,
                        'imageId' => $r->imageId,
                        'imageTitle' => $r->imageName ?: ($r->imageFilename ?: 'PNG Image'),
                        'imageUrl' => $imgUrl,
                        'deviceType' => $r->device ?: 'desktop',
                        'countryCode' => $r->country ?: 'XX',
                        'countryName' => $r->countryName ?: 'Unknown',
                        'countryFlag' => $this->countryFlag($r->country),
                        'createdAt' => $r->createdAt,
                    ];
                });

            $totalSearchesCount = SearchLog::where('createdAt', '>=', $searchDateThreshold)
                ->when(!$includeBots, fn($q) => $q->where('isBot', false))
                ->count();
            $uniqueSearchQueriesCount = SearchLog::where('createdAt', '>=', $searchDateThreshold)
                ->when(!$includeBots, fn($q) => $q->where('isBot', false))
                ->distinct('query')
                ->count('query');

            $topSearches = SearchLog::where('createdAt', '>=', $searchDateThreshold)
                ->when(!$includeBots, fn($q) => $q->where('isBot', false))
                ->select(
                    'query',
                    DB::raw('COUNT(*) as count'),
                    DB::raw('AVG(resultsCount) as avgResults'),
                    DB::raw('MAX(createdAt) as lastSearchedAt')
                )
                ->groupBy('query')
                ->orderByDesc('count')
                ->limit(30)
                ->get()
                ->map(fn($s) => [
                    'query' => $s->query,
                    'count' => (int) $s->count,
                    'avgResults' => (int) round((float) ($s->avgResults ?? 0)),
                    'lastSearchedAt' => $s->lastSearchedAt ? \Illuminate\Support\Carbon::parse($s->lastSearchedAt)->toIso8601String() : null,
                ]);

            $zeroResultQueries = SearchLog::where('resultsCount', 0)
                ->where('createdAt', '>=', $searchDateThreshold)
                ->when(!$includeBots, fn($q) => $q->where('isBot', false))
                ->select(
                    'query',
                    DB::raw('COUNT(*) as count'),
                    DB::raw('MAX(createdAt) as lastSearchedAt')
                )
                ->groupBy('query')
                ->orderByDesc('count')
                ->limit(30)
                ->get()
                ->map(fn($s) => [
                    'query' => $s->query,
                    'count' => (int) $s->count,
                    'avgResults' => 0,
                    'lastSearchedAt' => $s->lastSearchedAt ? \Illuminate\Support\Carbon::parse($s->lastSearchedAt)->toIso8601String() : null,
                ]);

            $lowResultQueries = SearchLog::whereBetween('resultsCount', [1, 3])
                ->where('createdAt', '>=', $searchDateThreshold)
                ->when(!$includeBots, fn($q) => $q->where('isBot', false))
                ->select(
                    'query',
                    DB::raw('COUNT(*) as count'),
                    DB::raw('AVG(resultsCount) as avgResults'),
                    DB::raw('MAX(createdAt) as lastSearchedAt')
                )
                ->groupBy('query')
                ->orderByDesc('count')
                ->limit(30)
                ->get()
                ->map(fn($s) => [
                    'query' => $s->query,
                    'count' => (int) $s->count,
                    'avgResults' => max(1, (int) round((float) ($s->avgResults ?? 1))),
                    'lastSearchedAt' => $s->lastSearchedAt ? \Illuminate\Support\Carbon::parse($s->lastSearchedAt)->toIso8601String() : null,
                ]);

            $zeroResultSearchesCount = SearchLog::where('resultsCount', 0)
                ->where('createdAt', '>=', $searchDateThreshold)
                ->when(!$includeBots, fn($q) => $q->where('isBot', false))
                ->count();

            $searchSummary = [
                'totalSearches' => $totalSearchesCount,
                'uniqueQueries' => $uniqueSearchQueriesCount,
                'zeroResultCount' => $zeroResultSearchesCount,
                'zeroResultRate' => $totalSearchesCount > 0
                    ? (int) round(($zeroResultSearchesCount / $totalSearchesCount) * 100)
                    : 0,
            ];

            $deviceCounts = ['desktop' => 0, 'mobile' => 0, 'tablet' => 0];
            $countryCounts = [];
            $downloadsByImage = [];
            $customResolutions = [];
            $customResizeCount = 0;

            foreach ($filteredDownloads as $d) {
                $dev = strtolower($d->deviceType ?: 'desktop');
                if (isset($deviceCounts[$dev])) {
                    $deviceCounts[$dev]++;
                } else {
                    $deviceCounts['desktop']++;
                }

                $code = strtoupper((string) ($d->country ?: 'XX'));
                $name = $d->countryName ?: 'Unknown';
                if (!isset($countryCounts[$code])) {
                    $countryCounts[$code] = [
                        'country' => $code,
                        'name' => $name,
                        'flag' => $this->countryFlag($code),
                        'count' => 0,
                    ];
                }
                $countryCounts[$code]['count']++;

                if ($d->imageId) {
                    $downloadsByImage[$d->imageId] = ($downloadsByImage[$d->imageId] ?? 0) + 1;
                }

                if ($d->isCustomSize) {
                    $customResizeCount++;
                    if ($d->resolution) {
                        $customResolutions[$d->resolution] = ($customResolutions[$d->resolution] ?? 0) + 1;
                    }
                }
            }

            $totalFiltered = $filteredDownloads->count();
            $deviceBreakdown = [];
            foreach ($deviceCounts as $device => $count) {
                if ($count > 0 || $device === 'desktop' || $device === 'mobile') {
                    $deviceBreakdown[] = ['device' => $device, 'count' => $count];
                }
            }

            $topCountries = array_values($countryCounts);
            usort($topCountries, fn($a, $b) => $b['count'] <=> $a['count']);
            $topCountries = array_slice($topCountries, 0, 10);

            arsort($customResolutions);
            $topCustomResolutions = [];
            foreach (array_slice($customResolutions, 0, 8, true) as $res => $cnt) {
                $topCustomResolutions[] = ['resolution' => $res, 'count' => $cnt];
            }

            $tagStats = [];
            $availableTagsMap = [];

            foreach ($allPublished as $img) {
                $imgDl = $downloadsByImage[$img->id] ?? 0;
                $tags = is_array($img->tags) ? $img->tags : [];
                foreach ($tags as $rawTag) {
                    if (is_string($rawTag) && trim($rawTag) !== '') {
                        $clean = strtolower(trim($rawTag));
                        $availableTagsMap[$clean] = ($availableTagsMap[$clean] ?? 0) + 1;
                        if (!isset($tagStats[$clean])) {
                            $tagStats[$clean] = ['tag' => $clean, 'downloads' => 0, 'imageCount' => 0];
                        }
                        $tagStats[$clean]['downloads'] += $imgDl;
                        $tagStats[$clean]['imageCount']++;
                    }
                }
            }

            usort($tagStats, fn($a, $b) => $b['downloads'] <=> $a['downloads'] ?: $b['imageCount'] <=> $a['imageCount']);
            arsort($availableTagsMap);
            $availableTags = array_map('strval', array_keys(array_slice($availableTagsMap, 0, 100, true)));

            // Top Performing Collections for the selected period
            $collections = Collection::with(['images'])->get();
            $publishedMap = [];
            $publishedNormTags = [];
            foreach ($allPublished as $img) {
                $publishedMap[$img->id] = $img;
                $publishedNormTags[$img->id] = CollectionService::normalizeTags($img->tags ?? []);
            }

            $colStats = [];
            foreach ($collections as $col) {
                $matchedImageIds = [];

                if ($col->type === 'smart_dynamic') {
                    $tagRules = CollectionService::normalizeTags($col->tagRules ?? []);
                    $excludedIds = [];
                    $explicitIds = [];

                    foreach ($col->images as $ci) {
                        if ($ci->isExcluded) {
                            $excludedIds[$ci->imageId] = true;
                        } elseif (isset($publishedMap[$ci->imageId])) {
                            $explicitIds[$ci->imageId] = true;
                        }
                    }

                    $matchedImageIds = $explicitIds;

                    if (!empty($tagRules)) {
                        foreach ($allPublished as $img) {
                            if (isset($excludedIds[$img->id]) || isset($explicitIds[$img->id])) {
                                continue;
                            }
                            if (CollectionService::matchesTagRules($publishedNormTags[$img->id], $tagRules, $col->ruleMatchMode ?: 'any')) {
                                $matchedImageIds[$img->id] = true;
                            }
                        }
                    }
                } else {
                    foreach ($col->images as $ci) {
                        if (!$ci->isExcluded && isset($publishedMap[$ci->imageId])) {
                            $matchedImageIds[$ci->imageId] = true;
                        }
                    }
                }

                $colDownloads = 0;
                foreach (array_keys($matchedImageIds) as $imgId) {
                    $colDownloads += ($downloadsByImage[$imgId] ?? 0);
                }

                $colStats[] = [
                    'id' => $col->id,
                    'name' => $col->name,
                    'slug' => $col->slug,
                    'downloads' => $colDownloads,
                    'imageCount' => count($matchedImageIds),
                ];
            }

            usort($colStats, fn($a, $b) => $b['downloads'] <=> $a['downloads'] ?: $b['imageCount'] <=> $a['imageCount']);

            $popularItems = [];
            foreach ($allPublished as $img) {
                $imgTags = array_values(array_filter(array_map(
                    fn($t) => is_string($t) ? strtolower(trim($t)) : '',
                    is_array($img->tags) ? $img->tags : []
                )));

                if (!empty($filterTags)) {
                    $matchesAll = true;
                    foreach ($filterTags as $ft) {
                        if (!in_array($ft, $imgTags, true)) {
                            $matchesAll = false;
                            break;
                        }
                    }
                    if (!$matchesAll) {
                        continue;
                    }
                }

                $periodDl = $downloadsByImage[$img->id] ?? 0;
                if ($periodDl < $minDownloads) {
                    continue;
                }

                $vw = (int) ($viewsByImage[$img->id] ?? 0);
                if ($periodDl === 0 && $vw === 0) {
                    continue;
                }
                $conv = $vw > 0 ? min(100, (int) round(($periodDl / $vw) * 100)) : 0;
                $relPath = $img->previewPath ?: $img->path;
                $w = (int) ($img->width ?? 0);
                $h = (int) ($img->height ?? 0);

                $imgTopViewCountries = [];
                $imgTotalViewCountries = 0;
                if (!empty($viewCountriesByImageRaw[$img->id])) {
                    $list = array_values($viewCountriesByImageRaw[$img->id]);
                    usort($list, fn($a, $b) => $b['count'] <=> $a['count']);
                    $imgTotalViewCountries = count($list);
                    $imgTopViewCountries = array_slice($list, 0, 3);
                }

                $popularItems[] = [
                    'id' => $img->id,
                    'url' => $relPath ? '/' . ltrim($relPath, '/') : '',
                    'title' => $img->name ?: $img->filename,
                    'name' => $img->name ?: $img->filename,
                    'viewsCount' => $vw,
                    'downloadsCount' => (int) ($img->downloads_count ?? 0),
                    'filteredDownloads' => $periodDl,
                    'conversionRate' => $conv,
                    'width' => $w,
                    'height' => $h,
                    'aspectRatio' => ($w > 0 && $h > 0) ? round($w / $h, 2) . ':1' : '',
                    'tags' => $imgTags,
                    'topViewCountries' => $imgTopViewCountries,
                    'topViewCountriesTotal' => $imgTotalViewCountries,
                    'createdAtTs' => $img->createdAt?->timestamp ?? 0,
                ];
            }

            usort($popularItems, function ($a, $b) use ($sortBy) {
                $countriesScore = static function (array $item): int {
                    if (empty($item['topViewCountries'])) {
                        return 0;
                    }
                    return (int) array_sum(array_column($item['topViewCountries'], 'count'));
                };

                return match ($sortBy) {
                    'downloads_asc' => $a['filteredDownloads'] <=> $b['filteredDownloads'] ?: $a['viewsCount'] <=> $b['viewsCount'],
                    'total_downloads_desc' => $b['downloadsCount'] <=> $a['downloadsCount'] ?: $b['viewsCount'] <=> $a['viewsCount'],
                    'total_downloads_asc' => $a['downloadsCount'] <=> $b['downloadsCount'] ?: $a['viewsCount'] <=> $b['viewsCount'],
                    'views_desc' => $b['viewsCount'] <=> $a['viewsCount'] ?: $b['filteredDownloads'] <=> $a['filteredDownloads'],
                    'views_asc' => $a['viewsCount'] <=> $b['viewsCount'] ?: $a['filteredDownloads'] <=> $b['filteredDownloads'],
                    'countries_desc' => ($countriesScore($b) <=> $countriesScore($a)) ?: (count($b['topViewCountries']) <=> count($a['topViewCountries'])) ?: ($b['viewsCount'] <=> $a['viewsCount']),
                    'countries_asc' => ($countriesScore($a) <=> $countriesScore($b)) ?: (count($a['topViewCountries']) <=> count($b['topViewCountries'])) ?: ($a['viewsCount'] <=> $b['viewsCount']),
                    'conversion_desc' => $b['conversionRate'] <=> $a['conversionRate'] ?: $b['filteredDownloads'] <=> $a['filteredDownloads'],
                    'conversion_asc' => $a['conversionRate'] <=> $b['conversionRate'] ?: $a['filteredDownloads'] <=> $b['filteredDownloads'],
                    'recent' => $b['createdAtTs'] <=> $a['createdAtTs'],
                    'name_asc' => strcasecmp($a['title'], $b['title']),
                    'name_desc' => strcasecmp($b['title'], $a['title']),
                    default => $b['filteredDownloads'] <=> $a['filteredDownloads'] ?: $b['viewsCount'] <=> $a['viewsCount'],
                };
            });

            $totalItems = count($popularItems);
            $totalPages = max(1, (int) ceil($totalItems / $limit));
            $offset = ($page - 1) * $limit;
            $pagedPopular = array_slice($popularItems, $offset, $limit);

            $conversionRate = $periodViews > 0 ? min(100, (int) round(($totalFiltered / $periodViews) * 100)) : 0;
            $customSizeRatio = $totalFiltered > 0 ? (int) round(($customResizeCount / $totalFiltered) * 100) : 0;
            $periodCountAll = $periodDownloads->count();
            $periodTrend = $prevPeriodDownloadsCount > 0
                ? (int) round((($periodCountAll - $prevPeriodDownloadsCount) / $prevPeriodDownloadsCount) * 100)
                : ($periodCountAll > 0 ? 100 : 0);

            return response()->json([
                'kpis' => [
                    'totalDownloads' => $totalDownloads,
                    'periodDownloads' => $totalFiltered,
                    'periodDownloadsTrend' => $periodTrend,
                    'totalViews' => $totalViews,
                    'periodViews' => $periodViews,
                    'botViewsInPeriod' => $botViewsInPeriod,
                    'includeBots' => $includeBots,
                    'conversionRate' => $conversionRate,
                    'totalImages' => $totalImages,
                    'publishedImages' => $publishedImages,
                    'draftImages' => $draftImages,
                    'zeroResultSearches' => $zeroResultSearchesCount,
                    'customSizeRatio' => $customSizeRatio,
                    'customDownloadsCount' => $customResizeCount,
                ],
                'deviceBreakdown' => $deviceBreakdown,
                'viewDeviceBreakdown' => $viewDeviceBreakdown,
                'topCountries' => $topCountries,
                'topViewCountries' => $topViewCountries,
                'topCustomResolutions' => $topCustomResolutions,
                'topTags' => array_slice($tagStats, 0, 12),
                'topCollections' => array_slice($colStats, 0, 8),
                'topCategories' => array_slice($colStats, 0, 8),
                'recentDownloads' => $recentDownloads,
                'recentViews' => $recentViews,
                'topSearches' => $topSearches,
                'zeroResultQueries' => $zeroResultQueries,
                'lowResultQueries' => $lowResultQueries,
                'searchSummary' => $searchSummary,
                'popularImages' => $pagedPopular,
                'popularPagination' => [
                    'page' => $page,
                    'limit' => $limit,
                    'totalItems' => $totalItems,
                    'totalPages' => $totalPages,
                ],
                'availableTags' => $availableTags,
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'kpis' => [
                    'totalDownloads' => 0,
                    'periodDownloads' => 0,
                    'periodDownloadsTrend' => 0,
                    'totalViews' => 0,
                    'periodViews' => 0,
                    'conversionRate' => 0,
                    'totalImages' => 0,
                    'publishedImages' => 0,
                    'draftImages' => 0,
                    'zeroResultSearches' => 0,
                    'customSizeRatio' => 0,
                    'customDownloadsCount' => 0,
                ],
                'deviceBreakdown' => [],
                'topCountries' => [],
                'topCustomResolutions' => [],
                'topTags' => [],
                'topCollections' => [],
                'topCategories' => [],
                'recentDownloads' => [],
                'topSearches' => [],
                'zeroResultQueries' => [],
                'popularImages' => [],
                'popularPagination' => ['page' => 1, 'limit' => 10, 'totalItems' => 0, 'totalPages' => 1],
                'availableTags' => [],
            ]);
        }
    }

    public function downloads(Request $request)
    {
        $session = \App\Services\TeamService::getCurrentSession($request);
        if (!\App\Services\TeamService::hasPermission($session, 'view_analytics')) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        $includeBots = $this->parseIncludeBots($request);
        $range = $request->query('range', '7d');
        $device = $request->query('device');
        $country = $request->query('country');
        $startDate = AnalyticsService::getRangeStartDate($range);

        $diffSeconds = max(1, now()->diffInSeconds($startDate, false) * -1);
        $previousStart = $startDate->copy()->subSeconds($diffSeconds);

        $dlQuery = Download::where('createdAt', '>=', $startDate)
            ->when(!$includeBots, fn($q) => $q->where('isBot', false));
        $prevQuery = Download::where('createdAt', '>=', $previousStart)
            ->where('createdAt', '<', $startDate)
            ->when(!$includeBots, fn($q) => $q->where('isBot', false));
        if ($device && $device !== 'all') {
            $dlQuery->where('deviceType', $device);
            $prevQuery->where('deviceType', $device);
        }
        if ($country && $country !== 'all') {
            $dlQuery->where('country', $country);
            $prevQuery->where('country', $country);
        }

        $dlRows = $dlQuery->orderBy('createdAt')->get(['createdAt']);
        $previousTotal = $prevQuery->count();
        $total = $dlRows->count();

        $viewRows = ImageView::where('createdAt', '>=', $startDate)
            ->when(!$includeBots, fn($q) => $q->where('isBot', false))
            ->orderBy('createdAt')
            ->get(['createdAt']);
        $totalViews = $viewRows->count();

        $format = in_array($range, ['1h', '24h'], true) ? 'H:00' : 'Y-m-d';
        $buckets = [];
        foreach ($dlRows as $row) {
            $key = $row->createdAt->format($format);
            if (!isset($buckets[$key])) {
                $buckets[$key] = ['date' => $key, 'downloads' => 0, 'views' => 0];
            }
            $buckets[$key]['downloads']++;
        }
        foreach ($viewRows as $row) {
            $key = $row->createdAt->format($format);
            if (!isset($buckets[$key])) {
                $buckets[$key] = ['date' => $key, 'downloads' => 0, 'views' => 0];
            }
            $buckets[$key]['views']++;
        }

        ksort($buckets);
        $data = array_values($buckets);

        $growthPercent = $previousTotal > 0
            ? (int) round((($total - $previousTotal) / $previousTotal) * 100)
            : ($total > 0 ? 100 : 0);

        return response()->json([
            'data' => $data,
            'total' => $total,
            'totalViews' => $totalViews,
            'growthPercent' => $growthPercent,
            'previousTotal' => $previousTotal,
        ]);
    }

    public function countries(Request $request)
    {
        $session = \App\Services\TeamService::getCurrentSession($request);
        if (!\App\Services\TeamService::hasPermission($session, 'view_analytics')) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        $includeBots = $this->parseIncludeBots($request);
        $range = $request->query('range', '7d');
        $startDate = AnalyticsService::getRangeStartDate($range);

        $rows = Download::where('createdAt', '>=', $startDate)
            ->when(!$includeBots, fn($q) => $q->where('isBot', false))
            ->whereNotNull('country')
            ->select('country', 'countryName', DB::raw('COUNT(*) as count'))
            ->groupBy('country', 'countryName')
            ->orderByDesc('count')
            ->get();

        $result = $rows->map(function ($row) {
            $code = strtoupper((string) ($row->country ?? ''));
            return [
                'code' => $code,
                'name' => $row->countryName ?: AnalyticsService::countryNameFromCode($code),
                'downloads' => (int) $row->count,
                'flag' => $this->countryFlag($code),
            ];
        })->values();

        return response()->json($result);
    }

    public function imageDetail(Request $request, string $id)
    {
        $session = \App\Services\TeamService::getCurrentSession($request);
        if (!\App\Services\TeamService::hasPermission($session, 'view_analytics')) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        $image = Image::find($id);
        if (!$image) {
            return response()->json(['error' => 'Image not found'], 404);
        }

        $includeBots = $this->parseIncludeBots($request);
        $range = $request->query('range', '30d');
        $dateThreshold = AnalyticsService::getRangeStartDate($range);

        $periodViewsCollection = ImageView::where('imageId', $image->id)
            ->where('createdAt', '>=', $dateThreshold)
            ->when(!$includeBots, fn($q) => $q->where('isBot', false))
            ->orderByDesc('createdAt')
            ->get();

        $periodDownloadsCollection = Download::where('imageId', $image->id)
            ->where('createdAt', '>=', $dateThreshold)
            ->when(!$includeBots, fn($q) => $q->where('isBot', false))
            ->orderByDesc('createdAt')
            ->get();

        $totalViews = ImageView::where('imageId', $image->id)
            ->when(!$includeBots, fn($q) => $q->where('isBot', false))
            ->count();
        $totalDownloads = Download::where('imageId', $image->id)
            ->when(!$includeBots, fn($q) => $q->where('isBot', false))
            ->count();
        $periodViews = $periodViewsCollection->count();
        $periodDownloads = $periodDownloadsCollection->count();
        $customDownloadsCount = $periodDownloadsCollection->where('isCustomSize', true)->count();
        $conversionRate = $periodViews > 0 ? min(100, (int) round(($periodDownloads / $periodViews) * 100)) : 0;

        // Top visitor countries (views)
        $viewCountryCounts = [];
        $viewDeviceCounts = ['desktop' => 0, 'mobile' => 0, 'tablet' => 0, 'unknown' => 0];
        foreach ($periodViewsCollection as $vw) {
            $dev = strtolower((string) ($vw->device ?? 'unknown'));
            if (!isset($viewDeviceCounts[$dev])) {
                $dev = 'unknown';
            }
            $viewDeviceCounts[$dev]++;

            $code = strtoupper(trim((string) ($vw->country ?? '')));
            if ($code !== '' && $code !== 'XX') {
                if (!isset($viewCountryCounts[$code])) {
                    $viewCountryCounts[$code] = [
                        'country' => $code,
                        'name' => $vw->countryName ?: AnalyticsService::countryNameFromCode($code),
                        'flag' => $this->countryFlag($code),
                        'count' => 0,
                    ];
                }
                $viewCountryCounts[$code]['count']++;
            }
        }
        $viewCountries = array_values($viewCountryCounts);
        usort($viewCountries, fn($a, $b) => $b['count'] <=> $a['count']);
        $viewCountries = array_slice($viewCountries, 0, 15);

        // Top download countries & devices
        $dlCountryCounts = [];
        $dlDeviceCounts = ['desktop' => 0, 'mobile' => 0, 'tablet' => 0, 'unknown' => 0];
        foreach ($periodDownloadsCollection as $dl) {
            $dev = strtolower((string) ($dl->deviceType ?? 'unknown'));
            if (!isset($dlDeviceCounts[$dev])) {
                $dev = 'unknown';
            }
            $dlDeviceCounts[$dev]++;

            $code = strtoupper(trim((string) ($dl->country ?? '')));
            if ($code !== '' && $code !== 'XX') {
                if (!isset($dlCountryCounts[$code])) {
                    $dlCountryCounts[$code] = [
                        'country' => $code,
                        'name' => $dl->countryName ?: AnalyticsService::countryNameFromCode($code),
                        'flag' => $this->countryFlag($code),
                        'count' => 0,
                    ];
                }
                $dlCountryCounts[$code]['count']++;
            }
        }
        $downloadCountries = array_values($dlCountryCounts);
        usort($downloadCountries, fn($a, $b) => $b['count'] <=> $a['count']);
        $downloadCountries = array_slice($downloadCountries, 0, 15);

        // Merged recent activity (latest 15 views & downloads)
        $activity = [];
        foreach ($periodViewsCollection->take(15) as $vw) {
            $code = strtoupper(trim((string) ($vw->country ?? '')));
            $activity[] = [
                'id' => 'v-' . $vw->id,
                'type' => 'view',
                'countryCode' => $code ?: null,
                'countryName' => $code ? ($vw->countryName ?: AnalyticsService::countryNameFromCode($code)) : 'Unknown',
                'countryFlag' => $this->countryFlag($code),
                'deviceType' => strtolower((string) ($vw->device ?? 'unknown')),
                'isCustomSize' => false,
                'resolution' => null,
                'createdAt' => $vw->createdAt?->toIso8601String(),
                'ts' => $vw->createdAt?->timestamp ?? 0,
            ];
        }
        foreach ($periodDownloadsCollection->take(15) as $dl) {
            $code = strtoupper(trim((string) ($dl->country ?? '')));
            $activity[] = [
                'id' => 'd-' . $dl->id,
                'type' => 'download',
                'countryCode' => $code ?: null,
                'countryName' => $code ? ($dl->countryName ?: AnalyticsService::countryNameFromCode($code)) : 'Unknown',
                'countryFlag' => $this->countryFlag($code),
                'deviceType' => strtolower((string) ($dl->deviceType ?? 'unknown')),
                'isCustomSize' => (bool) $dl->isCustomSize,
                'resolution' => $dl->resolution,
                'createdAt' => $dl->createdAt?->toIso8601String(),
                'ts' => $dl->createdAt?->timestamp ?? 0,
            ];
        }
        usort($activity, fn($a, $b) => $b['ts'] <=> $a['ts']);
        $recentActivity = array_map(function ($item) {
            unset($item['ts']);
            return $item;
        }, array_slice($activity, 0, 15));

        $relPath = $image->thumbPath ?: $image->filepath;
        $rawTags = $image->tags;
        if (is_array($rawTags)) {
            $tags = array_values(array_filter(array_map(fn($t) => trim((string) $t), $rawTags)));
        } else {
            $tags = array_values(array_filter(array_map('trim', explode(',', (string) ($rawTags ?? '')))));
        }

        return response()->json([
            'image' => [
                'id' => $image->id,
                'title' => $image->name ?: $image->filename,
                'url' => $relPath ? '/' . ltrim($relPath, '/') : '',
                'width' => (int) ($image->width ?? 0),
                'height' => (int) ($image->height ?? 0),
                'tags' => $tags,
                'createdAt' => $image->createdAt?->toIso8601String(),
            ],
            'range' => $range,
            'kpis' => [
                'periodViews' => $periodViews,
                'totalViews' => $totalViews,
                'periodDownloads' => $periodDownloads,
                'totalDownloads' => $totalDownloads,
                'customDownloadsCount' => $customDownloadsCount,
                'conversionRate' => $conversionRate,
            ],
            'viewCountries' => $viewCountries,
            'downloadCountries' => $downloadCountries,
            'viewDevices' => $viewDeviceCounts,
            'downloadDevices' => $dlDeviceCounts,
            'recentActivity' => $recentActivity,
        ]);
    }

    private function parseIncludeBots(Request $request): bool
    {
        $raw = $request->query('includeBots', '1');
        if ($raw === '0' || $raw === 0 || $raw === false || strtolower((string) $raw) === 'false') {
            return false;
        }
        return true;
    }
}

