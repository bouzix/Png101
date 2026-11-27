<?php

namespace App\Services;

class ImageProcessingService
{
    /**
     * Extract dimensions [width, height] from an image file.
     */
    public static function getDimensions(string $filepath): array
    {
        $info = @getimagesize($filepath);
        if ($info && isset($info[0], $info[1])) {
            return [(int) $info[0], (int) $info[1]];
        }
        return [800, 600];
    }

    /**
     * Trim empty transparent margins from a PNG file on disk using PHP GD.
     * Returns ['trimmed' => bool, 'width' => int, 'height' => int, 'size' => int].
     */
    public static function trimTransparentMargins(string $sourcePath, int $alphaThreshold = 125, int $padding = 1): array
    {
        if (!function_exists('imagecreatefromstring') || !is_file($sourcePath)) {
            return ['trimmed' => false];
        }

        if (str_ends_with(strtolower($sourcePath), '.svg')) {
            return ['trimmed' => false];
        }

        $raw = @file_get_contents($sourcePath);
        if ($raw === false) {
            return ['trimmed' => false];
        }

        $src = @imagecreatefromstring($raw);
        if (!$src) {
            return ['trimmed' => false];
        }

        if (!imageistruecolor($src)) {
            imagepalettetotruecolor($src);
        }

        $w = imagesx($src);
        $h = imagesy($src);
        if ($w <= 1 || $h <= 1) {
            imagedestroy($src);
            return ['trimmed' => false];
        }

        // Scan inward from each edge to find the tightest non-transparent bounding box
        $minY = $h;
        for ($y = 0; $y < $h; $y++) {
            for ($x = 0; $x < $w; $x++) {
                $alpha = (imagecolorat($src, $x, $y) >> 24) & 0x7F;
                if ($alpha < $alphaThreshold) {
                    $minY = $y;
                    break 2;
                }
            }
        }

        if ($minY >= $h) {
            imagedestroy($src);
            return ['trimmed' => false];
        }

        $maxY = $minY;
        for ($y = $h - 1; $y >= $minY; $y--) {
            for ($x = 0; $x < $w; $x++) {
                $alpha = (imagecolorat($src, $x, $y) >> 24) & 0x7F;
                if ($alpha < $alphaThreshold) {
                    $maxY = $y;
                    break 2;
                }
            }
        }

        $minX = $w;
        for ($x = 0; $x < $w; $x++) {
            for ($y = $minY; $y <= $maxY; $y++) {
                $alpha = (imagecolorat($src, $x, $y) >> 24) & 0x7F;
                if ($alpha < $alphaThreshold) {
                    $minX = $x;
                    break 2;
                }
            }
        }

        $maxX = $minX;
        for ($x = $w - 1; $x >= $minX; $x--) {
            for ($y = $minY; $y <= $maxY; $y++) {
                $alpha = (imagecolorat($src, $x, $y) >> 24) & 0x7F;
                if ($alpha < $alphaThreshold) {
                    $maxX = $x;
                    break 2;
                }
            }
        }

        if ($padding > 0) {
            $minX = max(0, $minX - $padding);
            $minY = max(0, $minY - $padding);
            $maxX = min($w - 1, $maxX + $padding);
            $maxY = min($h - 1, $maxY + $padding);
        }

        $cropW = $maxX - $minX + 1;
        $cropH = $maxY - $minY + 1;

        if ($minX === 0 && $minY === 0 && $cropW === $w && $cropH === $h) {
            imagedestroy($src);
            return ['trimmed' => false];
        }

        $cropped = imagecreatetruecolor($cropW, $cropH);
        if (!$cropped) {
            imagedestroy($src);
            return ['trimmed' => false];
        }

        imagealphablending($cropped, false);
        imagesavealpha($cropped, true);
        $transparent = imagecolorallocatealpha($cropped, 0, 0, 0, 127);
        imagefilledrectangle($cropped, 0, 0, $cropW, $cropH, $transparent);
        imagecopy($cropped, $src, 0, 0, $minX, $minY, $cropW, $cropH);

        $tmpPath = $sourcePath . '.trim.tmp.png';
        $saved = @imagepng($cropped, $tmpPath, 6);

        imagedestroy($src);
        imagedestroy($cropped);

        if (!$saved || !is_file($tmpPath) || (@filesize($tmpPath) ?: 0) === 0) {
            @unlink($tmpPath);
            return ['trimmed' => false];
        }

        if (!@rename($tmpPath, $sourcePath)) {
            @unlink($tmpPath);
            return ['trimmed' => false];
        }

        clearstatcache(true, $sourcePath);
        return [
            'trimmed' => true,
            'width' => $cropW,
            'height' => $cropH,
            'size' => @filesize($sourcePath) ?: 0,
        ];
    }

    /**
     * Generate a flattened checkerboard JPG preview using PHP GD.
     */
    public static function generateCheckerboardPreview(string $sourcePath, string $destPath, int $width, int $height): bool
    {
        if (!function_exists('imagecreatetruecolor')) {
            return false;
        }

        $raw = @file_get_contents($sourcePath);
        if ($raw === false) {
            return false;
        }

        $src = @imagecreatefromstring($raw);
        if (!$src) {
            return false;
        }

        $w = max(1, $width);
        $h = max(1, $height);

        $canvas = imagecreatetruecolor($w, $h);
        $white = imagecolorallocate($canvas, 255, 255, 255);
        $grey = imagecolorallocate($canvas, 229, 229, 229);

        imagefill($canvas, 0, 0, $white);

        $squareSize = 10;
        for ($y = 0; $y < $h; $y += $squareSize) {
            $rowEven = (($y / $squareSize) % 2) === 0;
            for ($x = 0; $x < $w; $x += $squareSize) {
                $colEven = (($x / $squareSize) % 2) === 0;
                if ($rowEven !== $colEven) {
                    imagefilledrectangle(
                        $canvas,
                        $x,
                        $y,
                        min($x + $squareSize - 1, $w - 1),
                        min($y + $squareSize - 1, $h - 1),
                        $grey
                    );
                }
            }
        }

        imagealphablending($canvas, true);
        imagecopy($canvas, $src, 0, 0, 0, 0, imagesx($src), imagesy($src));

        $ok = imagejpeg($canvas, $destPath, 80);
        imagedestroy($src);
        imagedestroy($canvas);

        return (bool) $ok;
    }

    /**
     * Calculate ITU-R BT.709 perceived luminance of visible pixels.
     * Returns ['luminance' => 'dark'|'light'|'balanced', 'score' => int]
     */
    public static function calculateLuminance(string $sourcePath): array
    {
        if (!function_exists('imagecreatefromstring') || !file_exists($sourcePath)) {
            return ['luminance' => 'balanced', 'score' => 128];
        }

        $raw = @file_get_contents($sourcePath);
        if ($raw === false) {
            return ['luminance' => 'balanced', 'score' => 128];
        }

        $src = @imagecreatefromstring($raw);
        if (!$src) {
            return ['luminance' => 'balanced', 'score' => 128];
        }

        $srcW = imagesx($src);
        $srcH = imagesy($src);
        $scale = min(100 / max(1, $srcW), 100 / max(1, $srcH), 1);
        $sampleW = max(1, (int) round($srcW * $scale));
        $sampleH = max(1, (int) round($srcH * $scale));

        $sample = imagecreatetruecolor($sampleW, $sampleH);
        imagealphablending($sample, false);
        imagesavealpha($sample, true);
        $transparent = imagecolorallocatealpha($sample, 0, 0, 0, 127);
        imagefill($sample, 0, 0, $transparent);
        imagecopyresampled($sample, $src, 0, 0, 0, 0, $sampleW, $sampleH, $srcW, $srcH);

        $totalLuminance = 0.0;
        $visibleCount = 0;

        for ($y = 0; $y < $sampleH; $y++) {
            for ($x = 0; $x < $sampleW; $x++) {
                $rgba = imagecolorat($sample, $x, $y);
                // GD alpha: 0 = opaque, 127 = fully transparent
                $gdAlpha = ($rgba & 0x7F000000) >> 24;
                $opacity = 255 - (int) round(($gdAlpha / 127) * 255);
                if ($opacity > 25) {
                    $r = ($rgba >> 16) & 0xFF;
                    $g = ($rgba >> 8) & 0xFF;
                    $b = $rgba & 0xFF;
                    $lum = 0.2126 * $r + 0.7152 * $g + 0.0722 * $b;
                    $totalLuminance += $lum;
                    $visibleCount++;
                }
            }
        }

        imagedestroy($src);
        imagedestroy($sample);

        if ($visibleCount === 0) {
            return ['luminance' => 'balanced', 'score' => 128];
        }

        $avgScore = (int) round($totalLuminance / $visibleCount);
        $luminance = 'balanced';
        if ($avgScore < 55) {
            $luminance = 'dark';
        } elseif ($avgScore > 195) {
            $luminance = 'light';
        }

        return ['luminance' => $luminance, 'score' => $avgScore];
    }

    /**
     * Generate a lightweight transparent WebP (preferred) or PNG thumbnail (max bounding box $maxSize px)
     * for catalog & editor asset grids.
     */
    public static function generateThumbnail(string $sourcePath, string $destPath, int $maxSize = 360, int $quality = 82): bool
    {
        if (!function_exists('imagecreatefromstring') || !is_file($sourcePath)) {
            return false;
        }

        if (str_ends_with(strtolower($sourcePath), '.svg')) {
            return false;
        }

        try {
            $raw = @file_get_contents($sourcePath);
            if ($raw === false) {
                return false;
            }

            $src = @imagecreatefromstring($raw);
            unset($raw);
            if (!$src) {
                return false;
            }

            $origW = imagesx($src);
            $origH = imagesy($src);
            if ($origW <= 0 || $origH <= 0) {
                imagedestroy($src);
                return false;
            }

            $isWebpDest = str_ends_with(strtolower($destPath), '.webp') && function_exists('imagewebp');
            $fileSize = @filesize($sourcePath) ?: 0;
            if (!$isWebpDest && $origW <= $maxSize && $origH <= $maxSize && $fileSize > 0 && $fileSize <= 40 * 1024) {
                imagedestroy($src);
                return false;
            }

            $scale = min($maxSize / $origW, $maxSize / $origH, 1.0);
            $targetW = max(1, (int) round($origW * $scale));
            $targetH = max(1, (int) round($origH * $scale));

            $thumb = imagecreatetruecolor($targetW, $targetH);
            if (!$thumb) {
                imagedestroy($src);
                return false;
            }

            imagealphablending($thumb, false);
            imagesavealpha($thumb, true);
            $transparent = imagecolorallocatealpha($thumb, 0, 0, 0, 127);
            imagefilledrectangle($thumb, 0, 0, $targetW, $targetH, $transparent);

            imagecopyresampled($thumb, $src, 0, 0, 0, 0, $targetW, $targetH, $origW, $origH);
            $saved = $isWebpDest
                ? @imagewebp($thumb, $destPath, $quality)
                : @imagepng($thumb, $destPath, 7);

            imagedestroy($src);
            imagedestroy($thumb);

            if (!$saved || !is_file($destPath) || (@filesize($destPath) ?: 0) === 0) {
                @unlink($destPath);
                return false;
            }

            return true;
        } catch (\Throwable $e) {
            return false;
        }
    }

    /**
     * Ensure an Image record has a compact transparent WebP thumbnail on disk and return its public path.
     * Never falls back to checkerboard preview JPGs when the transparent source image is available.
     */
    public static function ensureWebpThumbnail(\App\Models\Image $img, int $maxSize = 360): ?string
    {
        $rawPath = (string) ($img->path ?? '');
        if ($rawPath === '') {
            return $img->thumbPath ?: null;
        }

        if (str_ends_with(strtolower($rawPath), '.svg') || strtolower((string) ($img->mimeType ?? '')) === 'image/svg+xml') {
            return $rawPath;
        }

        $existingThumb = (string) ($img->thumbPath ?? '');
        if ($existingThumb !== '' && str_ends_with(strtolower($existingThumb), '.webp')) {
            $existingFile = public_path('/' . ltrim($existingThumb, '/'));
            if (is_file($existingFile)) {
                return $existingThumb;
            }
        }

        $src = public_path('/' . ltrim($rawPath, '/'));
        if (!is_file($src)) {
            return $existingThumb !== '' ? $existingThumb : $rawPath;
        }

        $relDir = str_replace('\\', '/', dirname('/' . ltrim($rawPath, '/')));
        $baseName = pathinfo($src, PATHINFO_FILENAME);
        $ext = function_exists('imagewebp') ? 'webp' : 'png';
        $thumbName = "thumb-{$baseName}.{$ext}";
        $destPath = dirname($src) . '/' . $thumbName;
        $relThumbPath = rtrim($relDir, '/') . '/' . $thumbName;

        if (is_file($destPath) || self::generateThumbnail($src, $destPath, $maxSize, 82)) {
            if ($img->thumbPath !== $relThumbPath) {
                $img->thumbPath = $relThumbPath;
                try {
                    $img->saveQuietly();
                } catch (\Throwable $e) {
                    // Ignore persistence error if read-only
                }
            }
            return $relThumbPath;
        }

        return $rawPath;
    }

    /**
     * Ensure every Image model in a collection/array has its compact WebP thumbPath populated.
     */
    public static function attachWebpThumbnails(iterable $images, int $maxSize = 360): void
    {
        foreach ($images as $img) {
            if ($img instanceof \App\Models\Image) {
                $thumb = self::ensureWebpThumbnail($img, $maxSize);
                if ($thumb) {
                    $img->thumbPath = $thumb;
                }
            }
        }
    }

    /**
     * Convert a PHP ini shorthand size value (e.g. "8M", "2048K") into bytes.
     */
    public static function parseIniBytes(string|false $value): int
    {
        if ($value === false) {
            return 0;
        }
        $trimmed = trim($value);
        if ($trimmed === '' || $trimmed === '-1') {
            return 0;
        }

        $unit = strtolower(substr($trimmed, -1));
        $number = (float) $trimmed;

        return match ($unit) {
            'g' => (int) round($number * 1024 * 1024 * 1024),
            'm' => (int) round($number * 1024 * 1024),
            'k' => (int) round($number * 1024),
            default => (int) round($number),
        };
    }

    /**
     * Expose effective PHP upload size limits for client-side pre-flight checks.
     */
    public static function getUploadLimits(): array
    {
        $uploadMaxBytes = self::parseIniBytes(ini_get('upload_max_filesize'));
        $postMaxBytes = self::parseIniBytes(ini_get('post_max_size'));

        $positive = array_values(array_filter([$uploadMaxBytes, $postMaxBytes], fn ($b) => $b > 0));
        $effectiveMaxBytes = empty($positive) ? 0 : min($positive);

        $effectiveMaxLabel = $effectiveMaxBytes > 0
            ? ($effectiveMaxBytes >= 1024 * 1024
                ? number_format($effectiveMaxBytes / (1024 * 1024), 1) . ' MB'
                : number_format($effectiveMaxBytes / 1024, 0) . ' KB')
            : null;

        return [
            'uploadMaxBytes' => $uploadMaxBytes,
            'postMaxBytes' => $postMaxBytes,
            'effectiveMaxBytes' => $effectiveMaxBytes,
            'effectiveMaxLabel' => $effectiveMaxLabel,
        ];
    }

    /**
     * Generate and cache an automatic 800x800 Square Collection Card JPG for social sharing
     * when a collection does not have a custom trendingCardImagePath.
     */
    public static function ensureCollectionShareCard(array $collection, array $images = []): ?string
    {
        if (!function_exists('imagecreatetruecolor')) {
            return $collection['coverImagePath'] ?? ($images[0]['thumbPath'] ?? $images[0]['path'] ?? null);
        }

        $colId = preg_replace('/[^a-zA-Z0-9_-]/', '', (string) ($collection['id'] ?? ''));
        if ($colId === '') {
            return null;
        }

        $relDir = '/uploads/og-collections';
        $absDir = public_path($relDir);
        if (!is_dir($absDir)) {
            @mkdir($absDir, 0755, true);
        }

        $fileName = "card-{$colId}.jpg";
        $destPath = $absDir . '/' . $fileName;
        $relPath = "{$relDir}/{$fileName}";

        // Reuse cached card if fresh (< 24h)
        if (is_file($destPath) && (time() - (@filemtime($destPath) ?: 0)) < 86400) {
            return $relPath;
        }

        $size = 800;
        $canvas = imagecreatetruecolor($size, $size);
        if (!$canvas) {
            return null;
        }

        $bg = imagecolorallocate($canvas, 15, 23, 42); // #0f172a
        $tileBg = imagecolorallocate($canvas, 30, 41, 59); // #1e293b
        $border = imagecolorallocate($canvas, 51, 65, 85); // #334155
        imagefill($canvas, 0, 0, $bg);

        $sampleImages = array_slice($images, 0, 4);
        $pad = 40;
        $gap = 24;
        $tileSize = (int) (($size - ($pad * 2) - $gap) / 2);

        for ($i = 0; $i < 4; $i++) {
            $row = intdiv($i, 2);
            $col = $i % 2;
            $tx = $pad + $col * ($tileSize + $gap);
            $ty = $pad + $row * ($tileSize + $gap);

            imagefilledrectangle($canvas, $tx, $ty, $tx + $tileSize, $ty + $tileSize, $tileBg);
            imagerectangle($canvas, $tx, $ty, $tx + $tileSize, $ty + $tileSize, $border);

            $imgItem = $sampleImages[$i] ?? null;
            $rawImgPath = $imgItem['thumbPath'] ?? $imgItem['path'] ?? null;
            if (!$rawImgPath) continue;

            $srcFile = public_path('/' . ltrim((string) $rawImgPath, '/'));
            if (!is_file($srcFile)) continue;

            $raw = @file_get_contents($srcFile);
            $src = $raw !== false ? @imagecreatefromstring($raw) : false;
            if (!$src) continue;

            $sw = imagesx($src);
            $sh = imagesy($src);
            $innerPad = 28;
            $avail = max(1, $tileSize - ($innerPad * 2));
            $scale = min($avail / max(1, $sw), $avail / max(1, $sh));
            $dw = max(1, (int) round($sw * $scale));
            $dh = max(1, (int) round($sh * $scale));
            $dx = $tx + (int) round(($tileSize - $dw) / 2);
            $dy = $ty + (int) round(($tileSize - $dh) / 2);

            imagealphablending($canvas, true);
            imagecopyresampled($canvas, $src, $dx, $dy, 0, 0, $dw, $dh, $sw, $sh);
            imagedestroy($src);
        }

        $ok = @imagejpeg($canvas, $destPath, 88);
        imagedestroy($canvas);

        return ($ok && is_file($destPath)) ? $relPath : null;
    }
}

