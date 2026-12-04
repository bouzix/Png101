<?php

namespace App\Http\Controllers;

use App\Services\GoogleSearchConsoleService;
use App\Services\TeamService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class GoogleSearchConsoleController extends Controller
{
    public function status(Request $request): JsonResponse
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasPermission($session, 'view_analytics')) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        $status = GoogleSearchConsoleService::getPublicStatus();
        $sites = [];
        $sitesError = null;

        if ($status['connected']) {
            try {
                $sites = GoogleSearchConsoleService::listSites();
            } catch (\Throwable $e) {
                $sitesError = $e->getMessage();
            }
        }

        return response()->json(array_merge($status, [
            'sites' => $sites,
            'sitesError' => $sitesError,
            'canConfigure' => TeamService::hasAnyPermission($session, ['manage_general_settings', 'view_analytics']),
        ]));
    }

    public function saveCredentials(Request $request): JsonResponse
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasAnyPermission($session, ['manage_general_settings', 'view_analytics'])) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        $updates = [];
        if ($request->has('clientId')) {
            $updates['clientId'] = trim((string) $request->input('clientId', ''));
        }
        if ($request->has('clientSecret')) {
            $secret = trim((string) $request->input('clientSecret', ''));
            if ($secret !== '') {
                $updates['clientSecret'] = $secret;
            }
        }
        if ($request->has('siteUrl')) {
            $updates['siteUrl'] = trim((string) $request->input('siteUrl', ''));
        }

        GoogleSearchConsoleService::saveConfig($updates);
        if (isset($updates['siteUrl'])) {
            GoogleSearchConsoleService::clearCache($updates['siteUrl']);
        }

        return response()->json([
            'success' => true,
            'status' => GoogleSearchConsoleService::getPublicStatus(),
        ]);
    }

    public function connect(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasAnyPermission($session, ['manage_general_settings', 'view_analytics'])) {
            return redirect('/admin/dashboard/analytics?gsc_error=' . urlencode('Forbidden'));
        }

        $status = GoogleSearchConsoleService::getPublicStatus();
        if (!$status['configured']) {
            return redirect('/admin/dashboard/analytics?gsc_error=' . urlencode('Please save your Google OAuth Client ID and Client Secret first.'));
        }

        $state = Str::random(40);
        $request->session()->put('gsc_oauth_state', $state);

        return redirect()->away(GoogleSearchConsoleService::buildAuthUrl($state));
    }

    public function callback(Request $request)
    {
        if ($request->filled('error')) {
            return redirect('/admin/dashboard/analytics?gsc_error=' . urlencode((string) $request->query('error')));
        }

        $expectedState = (string) $request->session()->pull('gsc_oauth_state', '');
        $providedState = (string) $request->query('state', '');
        if ($expectedState === '' || !hash_equals($expectedState, $providedState)) {
            return redirect('/admin/dashboard/analytics?gsc_error=' . urlencode('Invalid OAuth state. Please try connecting again.'));
        }

        $code = trim((string) $request->query('code', ''));
        if ($code === '') {
            return redirect('/admin/dashboard/analytics?gsc_error=' . urlencode('Missing authorization code from Google.'));
        }

        try {
            GoogleSearchConsoleService::exchangeCode($code);
            return redirect('/admin/dashboard/analytics?gsc=connected');
        } catch (\Throwable $e) {
            return redirect('/admin/dashboard/analytics?gsc_error=' . urlencode($e->getMessage()));
        }
    }

    public function disconnect(Request $request): JsonResponse
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasAnyPermission($session, ['manage_general_settings', 'view_analytics'])) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        GoogleSearchConsoleService::disconnect();

        return response()->json([
            'success' => true,
            'status' => GoogleSearchConsoleService::getPublicStatus(),
        ]);
    }

    public function data(Request $request): JsonResponse
    {
        $session = TeamService::getCurrentSession($request);
        if (!TeamService::hasPermission($session, 'view_analytics')) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        $range = (string) $request->query('range', '28d');
        $forceRefresh = $request->boolean('refresh', false);

        try {
            $data = GoogleSearchConsoleService::getAnalytics($range, $forceRefresh);
            return response()->json($data);
        } catch (\Throwable $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        }
    }
}
