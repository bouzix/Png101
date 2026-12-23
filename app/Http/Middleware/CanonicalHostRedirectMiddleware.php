<?php

namespace App\Http\Middleware;

use App\Services\WebsiteInfoService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class CanonicalHostRedirectMiddleware
{
    public function handle(Request $request, Closure $next): Response
    {
        if (!in_array($request->getMethod(), ['GET', 'HEAD'], true)) {
            return $next($request);
        }

        if ($request->is('api/*', 'install*', 'up')) {
            return $next($request);
        }

        $incomingHost = strtolower((string) $request->getHost());
        if (
            $incomingHost === '' ||
            $incomingHost === 'localhost' ||
            $incomingHost === '127.0.0.1' ||
            $incomingHost === '::1' ||
            str_ends_with($incomingHost, '.test') ||
            str_ends_with($incomingHost, '.local') ||
            filter_var($incomingHost, FILTER_VALIDATE_IP) !== false
        ) {
            return $next($request);
        }

        try {
            $info = WebsiteInfoService::get();
            $canonicalBase = trim((string) ($info['websiteUrl'] ?? ''));
        } catch (\Throwable $e) {
            return $next($request);
        }

        if ($canonicalBase === '' || !preg_match('#^https?://#i', $canonicalBase)) {
            return $next($request);
        }

        $parsed = parse_url($canonicalBase);
        $canonicalHost = strtolower((string) ($parsed['host'] ?? ''));
        $canonicalScheme = strtolower((string) ($parsed['scheme'] ?? 'https'));

        if ($canonicalHost === '') {
            return $next($request);
        }

        // Only redirect when incoming host is the exact canonical host or its www./non-www counterpart
        $incomingBare = preg_replace('/^www\./', '', $incomingHost);
        $canonicalBare = preg_replace('/^www\./', '', $canonicalHost);
        if ($incomingBare !== $canonicalBare) {
            return $next($request);
        }

        $forwardedProto = strtolower((string) $request->header('X-Forwarded-Proto', ''));
        $isHttps = $request->isSecure() || $forwardedProto === 'https';

        $needsHostRedirect = $incomingHost !== $canonicalHost;
        $needsSchemeRedirect = $canonicalScheme === 'https' && !$isHttps;

        if ($needsHostRedirect || $needsSchemeRedirect) {
            $uri = $request->getRequestUri();
            $target = $canonicalScheme . '://' . $canonicalHost . $uri;
            return redirect()->away($target, 301);
        }

        return $next($request);
    }
}
