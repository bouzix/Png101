<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />

    @php
        $seo = $page['props']['seo'] ?? [];
        $websiteInfo = $page['props']['websiteInfo'] ?? [];
        $codeInjection = $page['props']['codeInjection'] ?? [];
        $isInternalRoute = request()->is('admin*', 'team*');
        $siteTitle = $websiteInfo['websiteName'] ?? 'Png101';
        $pageTitle = $seo['title'] ?? $siteTitle;
        $pageDesc = $seo['description'] ?? ($websiteInfo['tagline'] ?? 'Discover and download free, high-resolution transparent PNG images.');
        $ogTitle = $seo['ogTitle'] ?? $pageTitle;
        $ogDesc = $seo['ogDescription'] ?? $pageDesc;
        $rawOgImage = $seo['ogImage'] ?? '';
        $ogImage = $rawOgImage !== ''
            ? (str_starts_with($rawOgImage, 'http://') || str_starts_with($rawOgImage, 'https://') ? $rawOgImage : url($rawOgImage))
            : '';
        $faviconHref = !empty($websiteInfo['faviconUrl'])
            ? $websiteInfo['faviconUrl']
            : (!empty($websiteInfo['iconUrl']) ? $websiteInfo['iconUrl'] : '/favicon.svg');
        $canonicalBase = rtrim((string) ($websiteInfo['websiteUrl'] ?? ''), '/');
        $currentPath = '/' . ltrim((string) request()->path(), '/');
        $canonicalUrl = !empty($seo['canonical'])
            ? $seo['canonical']
            : ($canonicalBase !== '' && preg_match('#^https?://#i', $canonicalBase)
                ? ($currentPath === '/' ? $canonicalBase . '/' : $canonicalBase . $currentPath)
                : url()->current());
    @endphp

    <link rel="icon" href="{{ $faviconHref }}" />
    <link rel="shortcut icon" href="{{ $faviconHref }}" />
    <link rel="alternate icon" href="/favicon.ico" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Geist:wght@100..900&family=Geist+Mono:wght@100..900&display=swap" rel="stylesheet" />

    <title inertia>{{ $pageTitle }}</title>
    @if(request()->is('admin*', 'team*'))
        <meta name="robots" content="noindex, nofollow" />
    @elseif(request()->is('search*'))
        <meta name="robots" content="noindex, follow" />
    @elseif(!empty($seo['robots']))
        <meta name="robots" content="{{ $seo['robots'] }}" />
        <link rel="canonical" href="{{ $canonicalUrl }}" />
    @else
        <link rel="canonical" href="{{ $canonicalUrl }}" />
    @endif
    <meta name="description" content="{{ $pageDesc }}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="{{ $siteTitle }}" />
    <meta property="og:url" content="{{ $canonicalUrl }}" />
    <meta property="og:title" content="{{ $ogTitle }}" />
    <meta property="og:description" content="{{ $ogDesc }}" />
    @if($ogImage !== '')
        <meta property="og:image" content="{{ $ogImage }}" />
    @endif
    <meta name="twitter:card" content="{{ $ogImage !== '' ? 'summary_large_image' : 'summary' }}" />
    <meta name="twitter:title" content="{{ $ogTitle }}" />
    <meta name="twitter:description" content="{{ $ogDesc }}" />
    @if($ogImage !== '')
        <meta name="twitter:image" content="{{ $ogImage }}" />
    @endif
    @if(!empty($seo['jsonLd']))
        <script type="application/ld+json">{!! json_encode($seo['jsonLd'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) !!}</script>
    @endif

    <script>
        (function() {
            try {
                var saved = localStorage.getItem('theme');
                if (saved === 'light') {
                    document.documentElement.classList.add('light');
                    document.documentElement.classList.remove('dark');
                } else {
                    document.documentElement.classList.remove('light');
                    document.documentElement.classList.add('dark');
                }
            } catch(e) {}
        })();
    </script>

    @if(($websiteInfo['cookieConsentEnabled'] ?? true) && !$isInternalRoute)
    <script>
        (function() {
            try {
                window.dataLayer = window.dataLayer || [];
                window.gtag = window.gtag || function(){ window.dataLayer.push(arguments); };
                var consent = localStorage.getItem('png101_cookie_consent');
                var granted = consent === 'accepted' ? 'granted' : 'denied';
                window.gtag('consent', 'default', {
                    ad_storage: granted,
                    ad_user_data: granted,
                    ad_personalization: granted,
                    analytics_storage: granted,
                    functionality_storage: 'granted',
                    security_storage: 'granted',
                    wait_for_update: 500
                });
            } catch(e) {}
        })();
    </script>
    @endif

    @if(!$isInternalRoute)
        {!! $codeInjection['headCode'] ?? '' !!}
    @endif

    @viteReactRefresh
    @vite(['resources/css/app.css', 'resources/js/app.jsx'])
    @inertiaHead
</head>
<body class="antialiased min-h-screen flex flex-col">
    @if(!$isInternalRoute)
        {!! $codeInjection['bodyCode'] ?? '' !!}
    @endif
    @inertia
    @if(!request()->is('admin*', 'team*'))
    <noscript>
        <div style="max-width:960px;margin:2rem auto;padding:1.5rem;font-family:system-ui,sans-serif;line-height:1.6;">
            <h1>{{ $pageTitle }}</h1>
            <p>{{ $pageDesc }}</p>
            @if(!empty($page['props']['image']['description']))
                <p>{{ $page['props']['image']['description'] }}</p>
            @endif
            @if(!empty($page['props']['image']['path']))
                <img src="{{ url($page['props']['image']['path']) }}" alt="{{ $page['props']['image']['altText'] ?? $pageTitle }}" style="max-width:100%;height:auto;" />
            @endif
            <nav aria-label="Site links" style="margin-top:1.5rem;">
                <a href="{{ url('/') }}">Home</a> &middot;
                <a href="{{ url('/latest') }}">Latest PNGs</a> &middot;
                <a href="{{ url('/collections') }}">Collections</a> &middot;
                <a href="{{ url('/tags') }}">Tags</a> &middot;
                <a href="{{ url('/about') }}">About Us</a> &middot;
                <a href="{{ url('/contact') }}">Contact</a> &middot;
                <a href="{{ url('/privacy') }}">Privacy Policy</a> &middot;
                <a href="{{ url('/terms') }}">Terms of Service</a> &middot;
                <a href="{{ url('/dmca') }}">DMCA Policy</a>
            </nav>
        </div>
    </noscript>
    @endif
    @if(!$isInternalRoute)
        {!! $codeInjection['footerCode'] ?? '' !!}
    @endif
</body>
</html>

