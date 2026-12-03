<?php

namespace App\Services;

use Illuminate\Support\Collection;

class SearchService
{
    public static function normalize(?string $text): string
    {
        if ($text === null || $text === '') {
            return '';
        }
        $lower = mb_strtolower($text, 'UTF-8');
        // Replace punctuation/separators with spaces so "Portgas D. Ace's" -> "portgas d ace s"
        $clean = preg_replace('/[^\p{L}\p{N}]+/u', ' ', $lower) ?? $lower;
        return trim(preg_replace('/\s+/u', ' ', $clean) ?? $clean);
    }

    /**
     * @return string[]
     */
    public static function tokenize(string $normalizedQuery): array
    {
        if ($normalizedQuery === '') {
            return [];
        }
        $parts = explode(' ', $normalizedQuery);
        $tokens = [];
        foreach ($parts as $p) {
            if ($p !== '' && !in_array($p, $tokens, true)) {
                $tokens[] = $p;
            }
        }
        return $tokens;
    }

    private static function hasTokenMatch(string $normalizedHaystack, string $token): bool
    {
        if ($normalizedHaystack === '' || $token === '') {
            return false;
        }
        return str_contains(' ' . $normalizedHaystack, ' ' . $token);
    }

    private static function hasPhraseMatch(string $normalizedHaystack, string $normalizedPhrase): bool
    {
        if ($normalizedHaystack === '' || $normalizedPhrase === '') {
            return false;
        }
        return str_contains(' ' . $normalizedHaystack . ' ', ' ' . $normalizedPhrase . ' ');
    }

    private static function containsAllTokens(string $haystack, array $tokens): bool
    {
        if ($haystack === '' || empty($tokens)) {
            return false;
        }
        foreach ($tokens as $tok) {
            if (!self::hasTokenMatch($haystack, $tok)) {
                return false;
            }
        }
        return true;
    }

    private static function hasWholeWord(string $normalizedHaystack, string $token): bool
    {
        if ($normalizedHaystack === '' || $token === '') {
            return false;
        }
        return str_contains(' ' . $normalizedHaystack . ' ', ' ' . $token . ' ');
    }

    public static function scoreImage(object $img, string $rawQuery): int
    {
        $normQ = self::normalize($rawQuery);
        $tokens = self::tokenize($normQ);
        if (empty($tokens)) {
            return 0;
        }

        $nameNorm = self::normalize($img->name ?? '');
        $altNorm = self::normalize($img->altText ?? '');
        $descNorm = self::normalize($img->description ?? '');
        $fileNorm = self::normalize($img->filename ?? '');

        $tagNorms = [];
        if (is_array($img->tags ?? null)) {
            foreach ($img->tags as $t) {
                if (is_string($t)) {
                    $nt = self::normalize($t);
                    if ($nt !== '') {
                        $tagNorms[] = $nt;
                    }
                }
            }
        }
        $allTagsJoined = implode(' ', $tagNorms);

        $combined = trim($allTagsJoined . ' ' . $nameNorm . ' ' . $altNorm . ' ' . $descNorm . ' ' . $fileNorm);
        $matchedCount = 0;
        foreach ($tokens as $tok) {
            if (self::hasTokenMatch($combined, $tok)) {
                $matchedCount++;
            }
        }
        if ($matchedCount === 0) {
            return 0;
        }

        $allMatched = ($matchedCount === count($tokens));
        $score = $allMatched ? 2000 : ($matchedCount * 200);

        // 1. Tags (highest priority)
        $bestTagScore = 0;
        foreach ($tagNorms as $nt) {
            if ($nt === $normQ) {
                $bestTagScore = max($bestTagScore, 1000);
            } elseif (self::hasPhraseMatch($nt, $normQ)) {
                $bestTagScore = max($bestTagScore, 500);
            } elseif ($allMatched && self::containsAllTokens($nt, $tokens)) {
                $bestTagScore = max($bestTagScore, 360);
            } else {
                foreach ($tokens as $tok) {
                    if ($nt === $tok) {
                        $bestTagScore = max($bestTagScore, 120);
                    } elseif (self::hasWholeWord($nt, $tok)) {
                        $bestTagScore = max($bestTagScore, 80);
                    }
                }
            }
        }
        if ($allMatched && $bestTagScore < 300 && self::containsAllTokens($allTagsJoined, $tokens)) {
            $bestTagScore = 300;
        }
        $score += $bestTagScore;

        foreach ($tokens as $tok) {
            if (self::hasWholeWord($allTagsJoined, $tok)) {
                $score += 35;
            } elseif (self::hasTokenMatch($allTagsJoined, $tok)) {
                $score += 20;
            }
        }

        // 2. Title (name)
        if ($nameNorm !== '') {
            if ($nameNorm === $normQ) {
                $score += 320;
            } elseif (self::hasPhraseMatch($nameNorm, $normQ)) {
                $score += 220;
            } elseif ($allMatched && self::containsAllTokens($nameNorm, $tokens)) {
                $score += 150;
            }
            foreach ($tokens as $tok) {
                if (self::hasWholeWord($nameNorm, $tok)) {
                    $score += 20;
                } elseif (self::hasTokenMatch($nameNorm, $tok)) {
                    $score += 10;
                }
            }
        }

        // 3. Alt Text
        if ($altNorm !== '') {
            if (self::hasPhraseMatch($altNorm, $normQ)) {
                $score += 110;
            } elseif (self::containsAllTokens($altNorm, $tokens)) {
                $score += 75;
            }
            foreach ($tokens as $tok) {
                if (self::hasTokenMatch($altNorm, $tok)) {
                    $score += 8;
                }
            }
        }

        // 4. Description
        if ($descNorm !== '') {
            if (self::hasPhraseMatch($descNorm, $normQ)) {
                $score += 80;
            } elseif (self::containsAllTokens($descNorm, $tokens)) {
                $score += 50;
            }
            foreach ($tokens as $tok) {
                if (self::hasTokenMatch($descNorm, $tok)) {
                    $score += 5;
                }
            }
        }

        // 5. Filename
        if ($fileNorm !== '') {
            if (self::hasPhraseMatch($fileNorm, $normQ)) {
                $score += 45;
            } elseif (self::containsAllTokens($fileNorm, $tokens)) {
                $score += 25;
            }
        }

        return $score;
    }

    public static function filterAndRank(Collection $images, string $rawQuery, ?callable $tieBreaker = null): Collection
    {
        $scored = [];
        foreach ($images as $idx => $img) {
            $score = self::scoreImage($img, $rawQuery);
            if ($score > 0) {
                $tie = $tieBreaker ? $tieBreaker($img) : 0;
                $scored[] = [
                    'img' => $img,
                    'score' => $score,
                    'tie' => $tie,
                    'idx' => $idx,
                ];
            }
        }

        usort($scored, function ($a, $b) {
            if ($b['score'] !== $a['score']) {
                return $b['score'] <=> $a['score'];
            }
            if ($b['tie'] !== $a['tie']) {
                return $b['tie'] <=> $a['tie'];
            }
            return $a['idx'] <=> $b['idx'];
        });

        return collect(array_column($scored, 'img'));
    }
}
