<?php

use App\Http\Middleware\AdminAuthMiddleware;
use App\Http\Middleware\CanonicalHostRedirectMiddleware;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\HostingInstallerRedirectMiddleware;
use App\Http\Middleware\MaintenanceModeMiddleware;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        then: function () {
            Route::group([], base_path('routes/install.php'));
        },
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->web(
            prepend: [
                HostingInstallerRedirectMiddleware::class,
                CanonicalHostRedirectMiddleware::class,
            ],
            append: [
                HandleInertiaRequests::class,
                MaintenanceModeMiddleware::class,
            ],
        );

        $middleware->validateCsrfTokens(except: [
            'api/*',
        ]);

        $middleware->alias([
            'admin.auth' => AdminAuthMiddleware::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
