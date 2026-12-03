<?php

namespace App\Http\Controllers;

use App\Models\TeamMember;
use App\Models\UserPasskey;
use App\Services\ProfileSecurityService;
use App\Services\TeamService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

class PasskeyController extends Controller
{
    public function registerOptions(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $role = $session['role'];
        $accountId = $role === 'super_admin' ? 'super_admin' : (string) $session['id'];
        $email = (string) ($session['email'] ?: ProfileSecurityService::DEFAULT_SUPER_ADMIN_EMAIL);
        $name = (string) ($session['name'] ?: 'Admin');

        $webAuthn = ProfileSecurityService::makeWebAuthn($request);

        $existingQuery = UserPasskey::where('userRole', $role);
        if ($role === 'team_member') {
            $existingQuery->where('teamMemberId', $accountId);
        }
        $excludeIds = $existingQuery->pluck('credentialId')
            ->map(fn($b64) => base64_decode((string) $b64, true))
            ->filter()
            ->values()
            ->all();

        $createArgs = $webAuthn->getCreateArgs(
            $accountId,
            $email,
            $name,
            60,
            'required',
            'preferred',
            null,
            $excludeIds
        );

        $challenge = $webAuthn->getChallenge()->getBinaryString();
        $cacheKey = "webauthn_reg:{$role}:{$accountId}";
        Cache::put($cacheKey, base64_encode($challenge), now()->addMinutes(5));

        return response()->json($createArgs);
    }

    public function registerVerify(Request $request)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $role = $session['role'];
        $accountId = $role === 'super_admin' ? 'super_admin' : (string) $session['id'];
        $cacheKey = "webauthn_reg:{$role}:{$accountId}";
        $challengeB64 = Cache::pull($cacheKey);

        if (!is_string($challengeB64) || $challengeB64 === '') {
            return response()->json(['error' => 'Passkey registration challenge expired. Please try again.'], 400);
        }

        $clientDataJSON = base64_decode((string) $request->input('clientDataJSON', ''), true);
        $attestationObject = base64_decode((string) $request->input('attestationObject', ''), true);
        if ($clientDataJSON === false || $attestationObject === false) {
            return response()->json(['error' => 'Invalid passkey payload.'], 400);
        }

        try {
            $webAuthn = ProfileSecurityService::makeWebAuthn($request);
            $challenge = base64_decode($challengeB64, true);
            $data = $webAuthn->processCreate($clientDataJSON, $attestationObject, $challenge, true, true, false);

            $credIdB64 = base64_encode((string) $data->credentialId);
            $passkeyName = trim((string) $request->input('name', ''));
            if ($passkeyName === '') {
                $passkeyName = 'Passkey ' . now()->format('M j, Y');
            }

            UserPasskey::create([
                'userRole' => $role,
                'teamMemberId' => $role === 'team_member' ? $accountId : null,
                'name' => mb_substr($passkeyName, 0, 120),
                'credentialId' => $credIdB64,
                'credentialPublicKey' => (string) $data->credentialPublicKey,
                'aaguid' => bin2hex((string) ($data->AAGUID ?? '')),
                'signatureCounter' => (int) ($data->signatureCounter ?? 0),
                'transports' => $request->input('transports', []),
            ]);

            return response()->json([
                'success' => true,
                'profile' => ProfileSecurityService::getProfileForSession($session),
            ]);
        } catch (\Throwable $e) {
            return response()->json(['error' => 'Passkey verification failed: ' . $e->getMessage()], 422);
        }
    }

    public function deletePasskey(Request $request, string $id)
    {
        $session = TeamService::getCurrentSession($request);
        if (empty($session['authenticated'])) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $query = UserPasskey::where('id', $id)->where('userRole', $session['role']);
        if ($session['role'] === 'team_member') {
            $query->where('teamMemberId', $session['id']);
        }
        $pk = $query->first();
        if (!$pk) {
            return response()->json(['error' => 'Passkey not found.'], 404);
        }

        $pk->delete();

        return response()->json([
            'success' => true,
            'profile' => ProfileSecurityService::getProfileForSession($session),
        ]);
    }

    public function loginOptions(Request $request)
    {
        $scope = (string) $request->input('scope', 'admin');
        $email = strtolower(trim((string) $request->input('email', '')));

        $query = UserPasskey::query();
        if ($scope === 'team') {
            $query->where('userRole', 'team_member');
            if ($email !== '') {
                $member = TeamMember::whereRaw('LOWER(email) = ?', [$email])->first();
                if ($member) {
                    $query->where('teamMemberId', $member->id);
                }
            }
        } else {
            $query->where('userRole', 'super_admin');
        }

        $passkeys = $query->get();
        if ($passkeys->isEmpty()) {
            return response()->json(['error' => 'No passkeys registered for this account yet.'], 404);
        }

        $credIds = $passkeys->pluck('credentialId')
            ->map(fn($b64) => base64_decode((string) $b64, true))
            ->filter()
            ->values()
            ->all();

        $webAuthn = ProfileSecurityService::makeWebAuthn($request);
        $getArgs = $webAuthn->getGetArgs($credIds, 60, true, true, true, true, true, 'preferred');

        $challengeToken = Str::random(40);
        $challenge = $webAuthn->getChallenge()->getBinaryString();
        Cache::put("webauthn_login:{$challengeToken}", [
            'challenge' => base64_encode($challenge),
            'scope' => $scope,
        ], now()->addMinutes(5));

        return response()->json([
            'options' => $getArgs,
            'challengeToken' => $challengeToken,
        ]);
    }

    public function loginVerify(Request $request)
    {
        $challengeToken = trim((string) $request->input('challengeToken', ''));
        $pending = $challengeToken ? Cache::pull("webauthn_login:{$challengeToken}") : null;

        if (!is_array($pending) || empty($pending['challenge'])) {
            return response()->json(['error' => 'Passkey login challenge expired. Please try again.'], 401);
        }

        $rawIdB64 = (string) $request->input('rawId', '');
        $clientDataJSON = base64_decode((string) $request->input('clientDataJSON', ''), true);
        $authenticatorData = base64_decode((string) $request->input('authenticatorData', ''), true);
        $signature = base64_decode((string) $request->input('signature', ''), true);

        if ($rawIdB64 === '' || $clientDataJSON === false || $authenticatorData === false || $signature === false) {
            return response()->json(['error' => 'Invalid passkey assertion payload.'], 400);
        }

        $passkey = UserPasskey::where('credentialId', $rawIdB64)->first();
        if (!$passkey) {
            return response()->json(['error' => 'Unrecognized passkey.'], 401);
        }

        if (($pending['scope'] ?? 'admin') === 'admin' && $passkey->userRole !== 'super_admin') {
            return response()->json(['error' => 'This passkey belongs to a team account, not Super Admin.'], 403);
        }
        if (($pending['scope'] ?? 'admin') === 'team' && $passkey->userRole !== 'team_member') {
            return response()->json(['error' => 'This passkey belongs to Super Admin, not a team account.'], 403);
        }

        try {
            $webAuthn = ProfileSecurityService::makeWebAuthn($request);
            $challenge = base64_decode($pending['challenge'], true);
            $webAuthn->processGet(
                $clientDataJSON,
                $authenticatorData,
                $signature,
                $passkey->credentialPublicKey,
                $challenge,
                $passkey->signatureCounter,
                true,
                true
            );

            $passkey->signatureCounter = (int) $webAuthn->getSignatureCounter();
            $passkey->lastUsedAt = now();
            $passkey->save();
        } catch (\Throwable $e) {
            return response()->json(['error' => 'Passkey verification failed: ' . $e->getMessage()], 401);
        }

        if ($passkey->userRole === 'super_admin') {
            $profile = ProfileSecurityService::getSuperAdminProfile();
            ProfileSecurityService::recordLogin('super_admin', null, $request->ip());
            $sv = max(1, (int) ($profile['sessionVersion'] ?? 1));

            return response()->json(['success' => true, 'redirectTo' => '/admin/dashboard'])
                ->withoutCookie('team_member_id')
                ->cookie('auth_token', 'authenticated', 60 * 24 * 7, '/', null, $request->isSecure(), true)
                ->cookie('auth_sv', (string) $sv, 60 * 24 * 7, '/', null, $request->isSecure(), true);
        }

        $member = TeamMember::find($passkey->teamMemberId);
        if (!$member || !$member->isActive) {
            return response()->json(['error' => 'Team account is inactive or missing.'], 403);
        }

        ProfileSecurityService::recordLogin('team_member', $member->id, $request->ip());
        $sv = max(1, (int) ($member->sessionVersion ?? 1));

        return response()->json([
            'success' => true,
            'redirectTo' => '/admin/dashboard/workspace',
        ])
            ->cookie('auth_token', 'team_member', 60 * 24 * 7, '/', null, $request->isSecure(), true)
            ->cookie('team_member_id', $member->id, 60 * 24 * 7, '/', null, $request->isSecure(), true)
            ->cookie('auth_sv', (string) $sv, 60 * 24 * 7, '/', null, $request->isSecure(), true);
    }
}
