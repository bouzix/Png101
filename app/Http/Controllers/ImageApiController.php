<?php

namespace App\Http\Controllers;

use App\Models\Category;
use App\Models\Image;
use App\Models\ImageCategory;
use App\Models\Setting;
use App\Services\AnalyticsService;
use App\Services\CollectionService;
use App\Services\GeminiService;
use App\Services\ImageProcessingService;
use App\Services\RelatedImagesService;
use App\Services\SeoGeneratorService;
use App\Services\TeamService;
use App\Services\TrashService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ImageApiController extends Controller
{
    public static function getHomepageFeedData(): array
    {
        $cacheKey = 'homepage_weekly_popular_v2';
        $cacheTtlSeconds = 24 * 60 * 60;
        $popularLimit = 21;
        $latestLimit = 49;

        $latestImages = Image::where('status', 'published')
            ->orderByRaw('COALESCE(publishedAt, createdAt) DESC')
            ->orderByDesc('createdAt')
            ->limit($latestLimit)
            ->get(['id', 'name', 'shortTitle', 'filename', 'path', 'thumbPath', 'width', 'height', 'createdAt', 'publishedAt', 'luminance', 'contrastBgDark', 'contrastBgLight']);

        $totalPublishedCount = Image::where('status', 'published')->count();
        $targetPopularCount = min($popularLimit, $totalPublishedCount);
        $popularImages = [];
        $needsRefresh = true;

        $cacheSetting = Setting::find($cacheKey);
        if ($cacheSetting && $cacheSetting->value) {
            $parsed = json_decode($cacheSetting->value, true);
            if (is_array($parsed) && !empty($parsed['updatedAt']) && !empty($parsed['imageIds'])) {
                $ageSeconds = time() - (int) floor($parsed['updatedAt'] / 1000);
                if ($ageSeconds < $cacheTtlSeconds) {
                    $cachedRecords = Image::whereIn('id', $parsed['imageIds'])
                        ->where('status', 'published')
                        ->get(['id', 'name', 'shortTitle', 'filename', 'path', 'thumbPath', 'width', 'height', 'luminance', 'contrastBgDark', 'contrastBgLight'])
                        ->keyBy('id');

                    $ordered = [];
                    foreach ($parsed['imageIds'] as $id) {
                        if ($cachedRecords->has($id)) {
                            $ordered[] = $cachedRecords->get($id);
                        }
                    }

                    if (count($ordered) === $targetPopularCount) {
                        $popularImages = $ordered;
                        $needsRefresh = false;
                    }
                }
            }
        }

        if ($needsRefresh) {
            $sevenDaysAgo = now()->subDays(7);
            $topRows = DB::table('Download as d')
                ->join('Image as i', 'd.imageId', '=', 'i.id')
                ->whereNull('i.deletedAt')
                ->where('d.createdAt', '>=', $sevenDaysAgo)
                ->where('i.status', 'published')
                ->select('d.imageId', DB::raw('COUNT(*) as dlCount'))
                ->groupBy('d.imageId')
                ->orderByDesc('dlCount')
                ->limit($popularLimit)
                ->get();

            $topIds = $topRows->pluck('imageId')->all();
            $topImages = !empty($topIds)
                ? Image::whereIn('id', $topIds)->where('status', 'published')
                    ->get(['id', 'name', 'shortTitle', 'filename', 'path', 'thumbPath', 'width', 'height', 'luminance', 'contrastBgDark', 'contrastBgLight'])
                    ->keyBy('id')
                : collect();

            $orderedTop = [];
            foreach ($topIds as $id) {
                if ($topImages->has($id)) {
                    $orderedTop[] = $topImages->get($id);
                }
            }

            $remaining = $popularLimit - count($orderedTop);
            $filler = [];
            if ($remaining > 0) {
                $q = Image::where('status', 'published');
                if (!empty($orderedTop)) {
                    $q->whereNotIn('id', array_map(fn($img) => $img->id, $orderedTop));
                }
                $filler = $q->inRandomOrder()
                    ->limit($remaining)
                    ->get(['id', 'name', 'shortTitle', 'filename', 'path', 'thumbPath', 'width', 'height', 'luminance', 'contrastBgDark', 'contrastBgLight'])
                    ->all();
            }

            $popularImages = array_slice(array_merge($orderedTop, $filler), 0, $popularLimit);

            Setting::updateOrCreate(
                ['key' => $cacheKey],
                [
                    'value' => json_encode([
                        'updatedAt' => (int) round(microtime(true) * 1000),
                        'imageIds' => array_map(fn($img) => $img->id, $popularImages),
                    ]),
                ]
            );
        }

        ImageProcessingService::attachWebpThumbnails($popularImages);
        ImageProcessingService::attachWebpThumbnails($latestImages);

        return [
            'popularImages' => $popularImages,
            'latestImages' => $latestImages,
            'totalPublishedCount' => $totalPublishedCount,
        ];
    }

    public function homepage()
    {
        try {
            return response()->json(self::getHomepageFeedData());
        } catch (\Throwable $e) {
            return response()->json([
                'popularImages' => [],
                'latestImages' => [],
                'totalPublishedCount' => 0,
            ], 500);
        }
    }

    public function index(Request $request)
    {
        $status = $request->query('status');
        $categoryId = $request->query('categoryId');
        $limit = $request->query('limit') ? max(1, (int) $request->query('limit')) : null;
        $offset = $request->query('offset') ? max(0, (int) $request->query('offset')) : 0;
        $paginated = $request->query('paginated') === '1';
        $qParam = trim((string) $request->query('q', ''));

        try {
            TrashService::runAutoPurgeIfDue();
            $query = Image::query();

            if ($status) {
                $query->where('status', $status);
            }

            if ($categoryId) {
                $catIds = Category::where('id', $categoryId)->orWhere('parentId', $categoryId)->pluck('id')->all();
                $query->whereHas('categories', fn($q) => $q->whereIn('categoryId', $catIds));
            }

            $applyDefaultOrder = function ($q) use ($status) {
                if ($status === 'published') {
                    return $q->orderByRaw('COALESCE(publishedAt, createdAt) DESC')->orderByDesc('createdAt');
                }
                return $q->orderByDesc('createdAt');
            };

            if ($paginated) {
                $pageSize = $limit ?: 30;
                if ($qParam !== '') {
                    $allMatching = $applyDefaultOrder($query)
                        ->get(['id', 'name', 'shortTitle', 'filename', 'path', 'thumbPath', 'width', 'height', 'tags', 'aiHints', 'altText', 'description', 'createdAt', 'publishedAt', 'luminance', 'contrastBgDark', 'contrastBgLight']);

                    $filtered = \App\Services\SearchService::filterAndRank($allMatching, $qParam);

                    $total = $filtered->count();
                    $images = $filtered->slice($offset, $pageSize)->values();

                    if ($offset === 0) {
                        AnalyticsService::recordSearchQuery($qParam, $total);
                    }

                    ImageProcessingService::attachWebpThumbnails($images);

                    return response()->json([
                        'images' => $images,
                        'total' => $total,
                        'hasMore' => ($offset + $images->count()) < $total,
                    ]);
                }

                $total = (clone $query)->count();
                $columns = ['id', 'name', 'shortTitle', 'filename', 'path', 'thumbPath', 'width', 'height', 'createdAt', 'publishedAt', 'luminance', 'contrastBgDark', 'contrastBgLight'];
                if ($status === 'draft' || $request->boolean('withMeta')) {
                    $query->with(['categories.category']);
                    $columns = array_merge($columns, ['tags', 'aiHints', 'altText', 'description']);
                }
                $images = $applyDefaultOrder($query)
                    ->offset($offset)
                    ->limit($pageSize)
                    ->get($columns);

                ImageProcessingService::attachWebpThumbnails($images);

                return response()->json([
                    'images' => $images,
                    'total' => $total,
                    'hasMore' => ($offset + $images->count()) < $total,
                ]);
            }

            $applyDefaultOrder($query->with(['categories.category']));
            if ($limit !== null) {
                $query->limit($limit);
            }
            if ($offset > 0) {
                $query->offset($offset);
            }

            $allImages = $query->get();
            ImageProcessingService::attachWebpThumbnails($allImages);

            return response()->json($allImages);
        } catch (\Throwable $e) {
            return response()->json($paginated ? ['images' => [], 'total' => 0, 'hasMore' => false] : []);
        }
    }

    public function related(Request $request)
    {
        $id = $request->query('id');
        if (!$id) {
            return response()->json(['images' => [], 'total' => 0, 'hasMore' => false], 400);
        }

        $limit = max(1, (int) $request->query('limit', 30));
        $offset = max(0, (int) $request->query('offset', 0));

        return response()->json(RelatedImagesService::getRankedRelatedImages($id, $limit, $offset));
    }

    public function upload(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasPermission($session, 'upload_images')) {
            return response()->json(['error' => 'Forbidden: Missing permission to upload images.'], 403);
        }

        if (!$request->hasFile('file')) {
            return response()->json(['error' => 'No file received (the file may exceed the server POST size limit).'], 400);
        }

        $file = $request->file('file');
        if (!$file->isValid()) {
            return response()->json(['error' => $file->getErrorMessage() ?: 'Invalid or incomplete file upload.'], 422);
        }

        $name = $request->input('name');
        $tagsString = $request->input('tags');

        try {
            $year = date('Y');
            $month = strtolower(date('F'));
            $day = date('d');

            $relativeDir = "/uploads/{$year}/{$month}/{$day}";
            $uploadDir = public_path($relativeDir);
            if (!is_dir($uploadDir)) {
                mkdir($uploadDir, 0755, true);
            }

            $origName = preg_replace('/\s+/', '-', $file->getClientOriginalName());
            $filename = (int) round(microtime(true) * 1000) . '-' . $origName;
            $filepath = $uploadDir . '/' . $filename;
            $fileSize = $file->getSize();
            $mimeType = $file->getClientMimeType();

            $file->move($uploadDir, $filename);

            $trimResult = ImageProcessingService::trimTransparentMargins($filepath);
            if (!empty($trimResult['trimmed']) && !empty($trimResult['size'])) {
                $fileSize = $trimResult['size'];
            }

            [$width, $height] = ImageProcessingService::getDimensions($filepath);
            $previewFilename = "preview-{$filename}.jpg";
            $previewFilepath = $uploadDir . '/' . $previewFilename;
            $previewOk = ImageProcessingService::generateCheckerboardPreview($filepath, $previewFilepath, $width, $height);
            $thumbExt = function_exists('imagewebp') ? 'webp' : 'png';
            $thumbBase = pathinfo($filename, PATHINFO_FILENAME);
            $thumbFilename = "thumb-{$thumbBase}.{$thumbExt}";
            $thumbFilepath = $uploadDir . '/' . $thumbFilename;
            $thumbOk = ImageProcessingService::generateThumbnail($filepath, $thumbFilepath, 400, 82);
            $luminanceResult = ImageProcessingService::calculateLuminance($filepath);

            $tags = [];
            if ($tagsString) {
                $decoded = json_decode($tagsString, true);
                if (is_array($decoded)) {
                    $tags = $decoded;
                }
            }

            $aiHints = [];
            $aiHintsInput = $request->input('aiHints');
            if (is_array($aiHintsInput)) {
                $aiHints = $aiHintsInput;
            } elseif (is_string($aiHintsInput) && trim($aiHintsInput) !== '') {
                $decodedHints = json_decode($aiHintsInput, true);
                if (is_array($decodedHints)) {
                    $aiHints = $decodedHints;
                } else {
                    $aiHints = [trim($aiHintsInput)];
                }
            }
            $aiHints = array_values(array_unique(array_filter(array_map(
                fn ($h) => is_string($h) ? trim($h) : '',
                $aiHints
            ), fn ($h) => $h !== '')));

            $newImage = Image::create([
                'filename' => $filename,
                'path' => "{$relativeDir}/{$filename}",
                'previewPath' => $previewOk ? "{$relativeDir}/{$previewFilename}" : null,
                'thumbPath' => $thumbOk ? "{$relativeDir}/{$thumbFilename}" : null,
                'name' => $name ?: $filename,
                'tags' => $tags,
                'aiHints' => !empty($aiHints) ? $aiHints : null,
                'status' => 'draft',
                'width' => $width,
                'height' => $height,
                'size' => $fileSize,
                'mimeType' => $mimeType,
                'luminance' => $luminanceResult['luminance'],
            ]);

            return response()->json(['success' => true, 'image' => $newImage]);
        } catch (\Throwable $e) {
            return response()->json([
                'error' => $e->getMessage() ?: 'Server error while processing uploaded image.',
            ], 500);
        }
    }

    public function replaceFile(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (
            !TeamService::hasPermission($session, 'edit_images') &&
            !TeamService::hasPermission($session, 'upload_images')
        ) {
            return response()->json(['error' => 'Forbidden: Missing permission to replace images.'], 403);
        }

        $imageId = $request->input('id');
        if (!$imageId) {
            return response()->json(['error' => 'Missing image ID.'], 400);
        }

        $image = Image::find($imageId);
        if (!$image) {
            return response()->json(['error' => 'Image not found.'], 404);
        }

        if (!$request->hasFile('file')) {
            return response()->json(['error' => 'No file received (the file may exceed the server POST size limit).'], 400);
        }

        $file = $request->file('file');
        if (!$file->isValid()) {
            return response()->json(['error' => $file->getErrorMessage() ?: 'Invalid or incomplete file upload.'], 422);
        }

        try {
            $oldPaths = array_filter([
                $image->path,
                $image->previewPath,
                $image->thumbPath,
            ]);

            $year = date('Y');
            $month = strtolower(date('F'));
            $day = date('d');

            $relativeDir = "/uploads/{$year}/{$month}/{$day}";
            $uploadDir = public_path($relativeDir);
            if (!is_dir($uploadDir)) {
                mkdir($uploadDir, 0755, true);
            }

            $origName = preg_replace('/\s+/', '-', $file->getClientOriginalName());
            $filename = (int) round(microtime(true) * 1000) . '-' . $origName;
            $filepath = $uploadDir . '/' . $filename;
            $fileSize = $file->getSize();
            $mimeType = $file->getClientMimeType();

            $file->move($uploadDir, $filename);

            $trimResult = ImageProcessingService::trimTransparentMargins($filepath);
            if (!empty($trimResult['trimmed']) && !empty($trimResult['size'])) {
                $fileSize = $trimResult['size'];
            }

            [$width, $height] = ImageProcessingService::getDimensions($filepath);
            $previewFilename = "preview-{$filename}.jpg";
            $previewFilepath = $uploadDir . '/' . $previewFilename;
            $previewOk = ImageProcessingService::generateCheckerboardPreview($filepath, $previewFilepath, $width, $height);
            $thumbExt = function_exists('imagewebp') ? 'webp' : 'png';
            $thumbBase = pathinfo($filename, PATHINFO_FILENAME);
            $thumbFilename = "thumb-{$thumbBase}.{$thumbExt}";
            $thumbFilepath = $uploadDir . '/' . $thumbFilename;
            $thumbOk = ImageProcessingService::generateThumbnail($filepath, $thumbFilepath, 400, 82);
            $luminanceResult = ImageProcessingService::calculateLuminance($filepath);

            $image->update([
                'filename' => $filename,
                'path' => "{$relativeDir}/{$filename}",
                'previewPath' => $previewOk ? "{$relativeDir}/{$previewFilename}" : null,
                'thumbPath' => $thumbOk ? "{$relativeDir}/{$thumbFilename}" : null,
                'width' => $width,
                'height' => $height,
                'size' => $fileSize,
                'mimeType' => $mimeType,
                'luminance' => $luminanceResult['luminance'],
            ]);

            // Best-effort cleanup of previous image files on disk
            foreach ($oldPaths as $relPath) {
                $normalized = '/' . ltrim((string) $relPath, '/');
                if (str_starts_with($normalized, '/uploads/')) {
                    $full = public_path($normalized);
                    if (is_file($full)) {
                        @unlink($full);
                    }
                }
            }

            return response()->json([
                'success' => true,
                'image' => $image->fresh(),
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'error' => $e->getMessage() ?: 'Server error while replacing image file.',
            ], 500);
        }
    }

    public function update(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasPermission($session, 'edit_images') && !TeamService::hasPermission($session, 'upload_images')) {
            return response()->json(['success' => false, 'message' => 'Forbidden: You do not have permission to edit images.'], 403);
        }

        $id = $request->input('id');
        if (!$id) {
            return response()->json(['success' => false, 'message' => 'Image ID is required'], 400);
        }

        $image = Image::find($id);
        if (!$image) {
            return response()->json(['success' => false, 'message' => 'Image not found'], 404);
        }

        $wasPublished = $image->status === 'published';

        if ($request->has('tags')) {
            $image->tags = $request->input('tags');
        }
        if ($request->has('shortTitle')) {
            $rawShort = $request->input('shortTitle');
            $trimmedShort = is_string($rawShort) ? trim($rawShort) : '';
            $image->shortTitle = $trimmedShort !== '' ? mb_substr($trimmedShort, 0, 160) : null;
        }
        if ($request->has('aiHints')) {
            $rawHints = $request->input('aiHints');
            $cleanHints = is_array($rawHints)
                ? array_values(array_unique(array_filter(array_map(
                    fn ($h) => is_string($h) ? trim($h) : '',
                    $rawHints
                ), fn ($h) => $h !== '')))
                : [];
            $image->aiHints = !empty($cleanHints) ? $cleanHints : null;
        }
        if ($request->has('status')) {
            $image->status = $request->input('status');
        }
        // Clear draft AI hints and record publish timestamp once the image is published
        if ($image->status === 'published') {
            $image->aiHints = null;
            if (!$wasPublished || !$image->publishedAt) {
                $image->publishedAt = now();
            }
        }
        if ($request->has('altText')) {
            $image->altText = $request->input('altText');
        }
        if ($request->has('description')) {
            $image->description = $request->input('description');
        }
        if ($request->has('contrastBgDark')) {
            $image->contrastBgDark = $request->input('contrastBgDark');
        }
        if ($request->has('contrastBgLight')) {
            $image->contrastBgLight = $request->input('contrastBgLight');
        }

        if ($request->has('categoryIds') && is_array($request->input('categoryIds'))) {
            ImageCategory::where('imageId', $id)->delete();
            foreach ($request->input('categoryIds') as $catId) {
                ImageCategory::create([
                    'imageId' => $id,
                    'categoryId' => $catId,
                ]);
            }
        }

        $name = $request->input('name');
        if ($name !== null && $name !== $image->name) {
            $image->name = $name;
            $oldPath = public_path($image->path);
            if (file_exists($oldPath)) {
                $ext = pathinfo($image->filename, PATHINFO_EXTENSION);
                $slug = trim(preg_replace('/[^a-z0-9]+/', '-', strtolower($name)), '-');
                $uniqueId = substr(bin2hex(random_bytes(4)), 0, 7);
                $newFilename = "{$slug}-{$uniqueId}." . ($ext ?: 'png');
                $dir = dirname($oldPath);
                $newPath = $dir . '/' . $newFilename;

                if (@rename($oldPath, $newPath)) {
                    $image->filename = $newFilename;
                    $relDir = str_replace('\\', '/', dirname($image->path));
                    $image->path = "{$relDir}/{$newFilename}";
                }
            }
        }

        $image->save();

        if ($wasPublished || $image->status === 'published') {
            SeoGeneratorService::refreshAuto('auto-image-update');
        }

        return response()->json(['success' => true, 'image' => $image]);
    }

    public function destroy(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasPermission($session, 'delete_images')) {
            return response()->json(['success' => false, 'message' => 'Forbidden: You do not have permission to delete images.'], 403);
        }

        $ids = $request->input('ids');
        if (!is_array($ids) || empty($ids)) {
            return response()->json(['success' => false, 'message' => 'No IDs provided'], 400);
        }

        $hadPublished = Image::whereIn('id', $ids)->where('status', 'published')->exists();
        Image::whereIn('id', $ids)->delete();

        if ($hadPublished) {
            SeoGeneratorService::refreshAuto('auto-image-trash');
        }

        return response()->json([
            'success' => true,
            'softDeleted' => true,
            'retentionDays' => TrashService::getRetentionDays(),
        ]);
    }

    public function trash(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (($session['role'] ?? null) !== 'super_admin') {
            return response()->json(['error' => 'Forbidden: Trash Bin is restricted to Super Admin.'], 403);
        }

        TrashService::runAutoPurgeIfDue();
        $retentionDays = TrashService::getRetentionDays();

        $trashed = Image::onlyTrashed()
            ->with(['categories.category'])
            ->orderByDesc('deletedAt')
            ->get()
            ->map(function (Image $img) use ($retentionDays) {
                $arr = $img->toArray();
                if ($retentionDays > 0 && $img->deletedAt) {
                    $expiresAt = $img->deletedAt->copy()->addDays($retentionDays);
                    $daysRemaining = max(0, (int) ceil(now()->floatDiffInDays($expiresAt, false)));
                    $arr['expiresAt'] = $expiresAt->toISOString();
                    $arr['daysRemaining'] = $daysRemaining;
                } else {
                    $arr['expiresAt'] = null;
                    $arr['daysRemaining'] = null;
                }
                return $arr;
            })
            ->values();

        return response()->json([
            'images' => $trashed,
            'retentionDays' => $retentionDays,
        ]);
    }

    public function restore(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (($session['role'] ?? null) !== 'super_admin') {
            return response()->json(['success' => false, 'message' => 'Forbidden: Trash Bin is restricted to Super Admin.'], 403);
        }

        $ids = $request->input('ids');
        if (!is_array($ids) || empty($ids)) {
            return response()->json(['success' => false, 'message' => 'No IDs provided'], 400);
        }

        $restoredImages = Image::onlyTrashed()->whereIn('id', $ids)->get();
        $hasPublished = $restoredImages->contains(fn ($img) => $img->status === 'published');
        Image::onlyTrashed()->whereIn('id', $ids)->restore();

        if ($hasPublished) {
            SeoGeneratorService::refreshAuto('auto-image-restore');
        }

        return response()->json([
            'success' => true,
            'restoredCount' => $restoredImages->count(),
        ]);
    }

    public function forceDestroy(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (($session['role'] ?? null) !== 'super_admin') {
            return response()->json(['success' => false, 'message' => 'Forbidden: Trash Bin is restricted to Super Admin.'], 403);
        }

        $ids = $request->input('ids');
        if (!is_array($ids) || empty($ids)) {
            return response()->json(['success' => false, 'message' => 'No IDs provided'], 400);
        }

        $images = Image::withTrashed()->whereIn('id', $ids)->get();
        $hadPublished = false;
        foreach ($images as $img) {
            if (!$img->deletedAt && $img->status === 'published') {
                $hadPublished = true;
            }
            TrashService::permanentlyDeleteImage($img);
        }

        if ($hadPublished) {
            SeoGeneratorService::refreshAuto('auto-image-purge');
        }

        return response()->json(['success' => true, 'deletedCount' => $images->count()]);
    }

    public function emptyTrash(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (($session['role'] ?? null) !== 'super_admin') {
            return response()->json(['success' => false, 'message' => 'Forbidden: Trash Bin is restricted to Super Admin.'], 403);
        }

        $limit = $request->input('limit');
        if ($limit !== null) {
            $batchSize = max(1, min(100, (int) $limit));
            $trashed = Image::onlyTrashed()->limit($batchSize)->get();
            foreach ($trashed as $img) {
                TrashService::permanentlyDeleteImage($img);
            }
            $remaining = Image::onlyTrashed()->count();

            return response()->json([
                'success' => true,
                'purgedCount' => $trashed->count(),
                'remaining' => $remaining,
                'done' => $remaining === 0 || $trashed->count() === 0,
            ]);
        }

        $trashed = Image::onlyTrashed()->get();
        foreach ($trashed as $img) {
            TrashService::permanentlyDeleteImage($img);
        }

        return response()->json(['success' => true, 'purgedCount' => $trashed->count()]);
    }

    public function backfillThumbnails(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasAnyPermission($session, ['manage_general_settings', 'manage_data_seo', 'upload_images'])) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        $missing = Image::where(function ($q) {
            $q->whereNull('thumbPath')->orWhere('thumbPath', '');
        })->limit(100)->get();

        $generated = 0;
        $skipped = 0;
        foreach ($missing as $img) {
            $src = public_path('/' . ltrim((string) $img->path, '/'));
            if (!is_file($src)) {
                $skipped++;
                continue;
            }
            $dir = dirname($src);
            $relDir = str_replace('\\', '/', dirname('/' . ltrim((string) $img->path, '/')));
            $thumbExt = function_exists('imagewebp') ? 'webp' : 'png';
            $thumbBase = pathinfo($src, PATHINFO_FILENAME);
            $thumbName = "thumb-{$thumbBase}.{$thumbExt}";
            $thumbDest = $dir . '/' . $thumbName;

            if (ImageProcessingService::generateThumbnail($src, $thumbDest, 400, 82)) {
                $img->thumbPath = "{$relDir}/{$thumbName}";
                $img->save();
                $generated++;
            } else {
                $skipped++;
            }
        }

        return response()->json([
            'success' => true,
            'processed' => $missing->count(),
            'generated' => $generated,
            'skipped' => $skipped,
        ]);
    }

    public function regenerateThumbnails(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasAnyPermission($session, ['manage_general_settings', 'manage_data_seo', 'upload_images'])) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        $offset = max(0, (int) $request->input('offset', 0));
        $limit = max(1, min(50, (int) $request->input('limit', 20)));

        $total = Image::query()->count();
        $batch = Image::query()
            ->orderBy('id')
            ->offset($offset)
            ->limit($limit)
            ->get();

        $generated = 0;
        $skipped = 0;
        $lastPreview = null;

        foreach ($batch as $img) {
            $rawPath = (string) ($img->path ?? '');
            if ($rawPath === '' || str_ends_with(strtolower($rawPath), '.svg')) {
                $skipped++;
                continue;
            }

            $src = public_path('/' . ltrim($rawPath, '/'));
            if (!is_file($src)) {
                $skipped++;
                continue;
            }

            $dir = dirname($src);
            $relDir = rtrim(str_replace('\\', '/', dirname('/' . ltrim($rawPath, '/'))), '/');
            $baseName = pathinfo($src, PATHINFO_FILENAME);
            $oldThumbRel = (string) ($img->thumbPath ?? '');

            $thumbExt = function_exists('imagewebp') ? 'webp' : 'png';
            $thumbName = "thumb-{$baseName}.{$thumbExt}";
            $thumbDest = $dir . '/' . $thumbName;

            if (ImageProcessingService::generateThumbnail($src, $thumbDest, 400, 82)) {
                $img->thumbPath = "{$relDir}/{$thumbName}";
                if ($oldThumbRel !== '' && $oldThumbRel !== $img->thumbPath) {
                    $oldThumbFile = public_path('/' . ltrim($oldThumbRel, '/'));
                    if (is_file($oldThumbFile)) {
                        @unlink($oldThumbFile);
                    }
                }
                $img->saveQuietly();
                $lastPreview = $img->thumbPath;
                $generated++;
            } else {
                $skipped++;
            }
        }

        $nextOffset = $offset + $batch->count();
        $done = $batch->count() === 0 || $nextOffset >= $total;

        return response()->json([
            'success' => true,
            'total' => $total,
            'processed' => $batch->count(),
            'generated' => $generated,
            'skipped' => $skipped,
            'nextOffset' => $nextOffset,
            'done' => $done,
            'lastPreview' => $lastPreview,
        ]);
    }

    public function trimExistingImages(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasAnyPermission($session, ['manage_general_settings', 'manage_data_seo', 'upload_images'])) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        $offset = max(0, (int) $request->input('offset', 0));
        $limit = max(1, min(50, (int) $request->input('limit', 20)));

        $total = Image::query()->count();
        $batch = Image::query()
            ->orderBy('id')
            ->offset($offset)
            ->limit($limit)
            ->get();

        $trimmed = 0;
        $unchanged = 0;
        $skipped = 0;

        foreach ($batch as $img) {
            $rawPath = (string) ($img->path ?? '');
            if ($rawPath === '' || str_ends_with(strtolower($rawPath), '.svg')) {
                $skipped++;
                continue;
            }

            $src = public_path('/' . ltrim($rawPath, '/'));
            if (!is_file($src)) {
                $skipped++;
                continue;
            }

            $trimResult = ImageProcessingService::trimTransparentMargins($src);
            if (empty($trimResult['trimmed'])) {
                $unchanged++;
                continue;
            }

            $newW = (int) $trimResult['width'];
            $newH = (int) $trimResult['height'];
            $img->width = $newW;
            $img->height = $newH;
            if (!empty($trimResult['size'])) {
                $img->size = (int) $trimResult['size'];
            }

            $dir = dirname($src);
            $relDir = rtrim(str_replace('\\', '/', dirname('/' . ltrim($rawPath, '/'))), '/');
            $baseName = pathinfo($src, PATHINFO_FILENAME);

            if (!empty($img->previewPath)) {
                $previewDest = public_path('/' . ltrim((string) $img->previewPath, '/'));
                ImageProcessingService::generateCheckerboardPreview($src, $previewDest, $newW, $newH);
            }

            $oldThumbRel = (string) ($img->thumbPath ?? '');
            $thumbExt = function_exists('imagewebp') ? 'webp' : 'png';
            $thumbName = "thumb-{$baseName}-" . time() . ".{$thumbExt}";
            $thumbDest = $dir . '/' . $thumbName;
            if (ImageProcessingService::generateThumbnail($src, $thumbDest, 400, 82)) {
                $img->thumbPath = "{$relDir}/{$thumbName}";
                if ($oldThumbRel !== '' && $oldThumbRel !== $img->thumbPath) {
                    $oldThumbFile = public_path('/' . ltrim($oldThumbRel, '/'));
                    if (is_file($oldThumbFile)) {
                        @unlink($oldThumbFile);
                    }
                }
            }

            $luminanceResult = ImageProcessingService::calculateLuminance($src);
            $img->luminance = $luminanceResult['luminance'];
            $img->saveQuietly();
            $trimmed++;
        }

        $nextOffset = $offset + $batch->count();
        $done = $batch->count() === 0 || $nextOffset >= $total;

        return response()->json([
            'success' => true,
            'processed' => $batch->count(),
            'trimmed' => $trimmed,
            'unchanged' => $unchanged,
            'skipped' => $skipped,
            'nextOffset' => $nextOffset,
            'total' => $total,
            'done' => $done,
        ]);
    }

    public function generateMeta(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasAnyPermission($session, ['upload_images', 'edit_images'])) {
            return response()->json(['error' => 'Forbidden: Missing permission to generate AI metadata.'], 403);
        }

        try {
            $imageBase64 = (string) $request->input('imageBase64', '');
            $modelName = $request->input('modelName');
            $hints = $request->input('hints', []);
            if (!is_array($hints)) {
                $hints = [];
            }
            $result = GeminiService::generateImageMetadata(
                $imageBase64,
                is_string($modelName) ? $modelName : null,
                $hints
            );
            return response()->json($result);
        } catch (\Throwable $e) {
            return response()->json(['error' => $e->getMessage()], 500);
        }
    }

    public function needsMetadata(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasAnyPermission($session, ['upload_images', 'edit_images'])) {
            return response()->json(['error' => 'Forbidden: Missing permission.'], 403);
        }

        $page = max(1, (int) $request->query('page', 1));
        $limit = min(100, max(1, (int) $request->query('limit', 24)));
        $search = trim((string) $request->query('search', ''));

        $query = Image::query()
            ->where('status', 'draft')
            ->where(function ($q) {
                $q->whereNull('tags')
                    ->orWhere('tags', '[]')
                    ->orWhere('tags', '')
                    ->orWhereNull('name')
                    ->orWhere('name', '')
                    ->orWhereColumn('name', 'filename');
            });

        if ($search !== '') {
            $all = $query->orderByDesc('createdAt')->get();
            $ranked = \App\Services\SearchService::filterAndRank($all, $search);
            $total = $ranked->count();
            $totalPages = max(1, (int) ceil($total / $limit));
            $page = min($page, $totalPages);
            $images = $ranked->slice(($page - 1) * $limit, $limit)->values();

            return response()->json([
                'images' => $images,
                'total' => $total,
                'page' => $page,
                'totalPages' => $totalPages,
                'limit' => $limit,
            ]);
        }

        $total = $query->count();
        $totalPages = max(1, (int) ceil($total / $limit));
        $page = min($page, $totalPages);

        $images = $query->orderByDesc('createdAt')
            ->skip(($page - 1) * $limit)
            ->take($limit)
            ->get();

        return response()->json([
            'images' => $images,
            'total' => $total,
            'page' => $page,
            'totalPages' => $totalPages,
            'limit' => $limit,
        ]);
    }

    public function batchAiProcess(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasAnyPermission($session, ['upload_images', 'edit_images'])) {
            return response()->json([
                'success' => false,
                'error' => 'Forbidden: Missing permission to generate AI metadata.',
                'errorType' => 'forbidden',
            ], 403);
        }

        $imageId = trim((string) $request->input('imageId', ''));
        $apiKeyId = trim((string) $request->input('apiKeyId', ''));

        $image = $imageId !== '' ? Image::find($imageId) : null;
        if (!$image) {
            return response()->json([
                'success' => false,
                'error' => 'Image not found.',
                'errorType' => 'not_found',
            ], 404);
        }

        if ($apiKeyId !== '') {
            $apiKey = \App\Models\ApiKey::find($apiKeyId);
            if ($apiKey && !$apiKey->isAccessibleBy($session)) {
                return response()->json([
                    'success' => false,
                    'error' => 'You do not have permission to use this API key.',
                    'errorType' => 'forbidden',
                ], 403);
            }
        } else {
            $apiKey = GeminiService::getActiveApiKey($session);
        }

        if (!$apiKey || !$apiKey->key) {
            return response()->json([
                'success' => false,
                'error' => 'API key not found or empty.',
                'errorType' => 'invalid_key',
            ], 422);
        }

        $relativePath = null;
        foreach ([$image->thumbPath, $image->path] as $candidate) {
            if (is_string($candidate) && $candidate !== '') {
                $full = public_path(ltrim($candidate, '/'));
                if (is_file($full)) {
                    $relativePath = $full;
                    break;
                }
            }
        }

        if (!$relativePath) {
            return response()->json([
                'success' => false,
                'error' => 'Image file not found on disk.',
                'errorType' => 'missing_file',
            ], 422);
        }

        $bytes = @file_get_contents($relativePath);
        if ($bytes === false || $bytes === '') {
            return response()->json([
                'success' => false,
                'error' => 'Failed to read image file.',
                'errorType' => 'missing_file',
            ], 422);
        }

        $ext = strtolower(pathinfo($relativePath, PATHINFO_EXTENSION));
        $mime = match ($ext) {
            'webp' => 'image/webp',
            'jpg', 'jpeg' => 'image/jpeg',
            default => 'image/png',
        };
        $dataUri = 'data:' . $mime . ';base64,' . base64_encode($bytes);

        $hints = is_array($image->aiHints) ? $image->aiHints : [];
        $result = GeminiService::generateImageMetadataForBatch($dataUri, $apiKey, $hints);
        if (empty($result['success'])) {
            return response()->json([
                'success' => false,
                'error' => $result['error'] ?? 'AI generation failed.',
                'errorType' => $result['errorType'] ?? 'other',
                'retrySeconds' => $result['retrySeconds'] ?? null,
            ], 422);
        }

        $data = $result['data'] ?? [];
        if (is_string($data['title'] ?? null) && trim($data['title']) !== '') {
            $image->name = trim($data['title']);
        }
        if (is_string($data['shortTitle'] ?? null) && trim($data['shortTitle']) !== '') {
            $image->shortTitle = mb_substr(trim($data['shortTitle']), 0, 160);
        }
        if (is_string($data['altText'] ?? null) && trim($data['altText']) !== '') {
            $image->altText = trim($data['altText']);
        }
        if (is_string($data['description'] ?? null) && trim($data['description']) !== '') {
            $image->description = trim($data['description']);
        }
        if (is_array($data['tags'] ?? null)) {
            $cleanTags = array_values(array_filter(array_map(
                fn ($t) => is_string($t) ? trim($t) : '',
                $data['tags']
            ), fn ($t) => $t !== ''));
            if (!empty($cleanTags)) {
                $image->tags = $cleanTags;
            }
        }
        // Keep status as 'draft' so admin can review and publish later.
        $image->save();

        return response()->json([
            'success' => true,
            'image' => $image,
        ]);
    }

    public function redirectUpload(Request $request)
    {
        $filePath = $request->query('path');
        if (!$filePath) {
            return redirect('/');
        }

        $image = Image::where('previewPath', $filePath)->orWhere('path', $filePath)->first();
        if ($image) {
            $slug = CollectionService::slugify($image->name ?: $image->filename ?: 'image');
            return redirect('/images/' . $image->id . ($slug ? "-{$slug}" : ''), 307);
        }

        return redirect('/');
    }

    private static function blackReviewQuery()
    {
        $titlePatterns = [
            'solid black',
            'pure black',
            'black background',
            'black square',
            'black rectangle',
            'black line',
            'matte black',
            'pitch black',
            'jet black',
            'solid dark',
            'blank black',
            'flat black',
        ];

        $tagPatterns = [
            'solid black',
            'pure black',
            'black background',
            'black square',
            'black rectangle',
            'pitch black',
            'matte black',
        ];

        return Image::query()->where(function ($q) use ($titlePatterns, $tagPatterns) {
            foreach ($titlePatterns as $term) {
                $q->orWhereRaw('LOWER(name) LIKE ?', ['%' . $term . '%'])
                  ->orWhereRaw('LOWER(COALESCE(shortTitle, \'\')) LIKE ?', ['%' . $term . '%']);
            }
            foreach ($tagPatterns as $tagTerm) {
                $q->orWhereRaw('LOWER(COALESCE(tags, \'\')) LIKE ?', ['%' . $tagTerm . '%']);
            }
        });
    }

    public function blackReview(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasAnyPermission($session, ['edit_images', 'upload_images'])) {
            return response()->json(['success' => false, 'message' => 'Forbidden'], 403);
        }

        $query = self::blackReviewQuery();
        $images = $query
            ->with(['categories.category'])
            ->orderByRaw("CASE WHEN status = 'published' THEN 0 ELSE 1 END ASC")
            ->orderByDesc('createdAt')
            ->get([
                'id', 'name', 'shortTitle', 'filename', 'path', 'thumbPath', 'width', 'height',
                'tags', 'aiHints', 'altText', 'description', 'status', 'createdAt', 'publishedAt',
                'luminance', 'contrastBgDark', 'contrastBgLight',
            ]);

        ImageProcessingService::attachWebpThumbnails($images);

        $publishedCount = $images->where('status', 'published')->count();
        $draftCount = $images->count() - $publishedCount;

        return response()->json([
            'images' => $images,
            'total' => $images->count(),
            'publishedCount' => $publishedCount,
            'draftCount' => $draftCount,
        ]);
    }

    public function unpublishBlackReview(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasPermission($session, 'edit_images')) {
            return response()->json(['success' => false, 'message' => 'Forbidden: Missing edit_images permission.'], 403);
        }

        $unpublishedCount = self::blackReviewQuery()
            ->where('status', 'published')
            ->update(['status' => 'draft']);

        if ($unpublishedCount > 0) {
            try {
                SeoGeneratorService::generateAll('black-review-unpublish');
            } catch (\Throwable $e) {
                // Non-fatal
            }
        }

        return response()->json([
            'success' => true,
            'unpublishedCount' => $unpublishedCount,
        ]);
    }
}

