<?php

namespace App\Http\Controllers;

use App\Http\Requests\Auth\DisableTwoFactorRequest;
use App\Http\Requests\Auth\VerifyTwoFactorRequest;
use App\Services\AuthService;
use App\Services\TwoFactorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Endpoint 2FA pengguna (PRD 5.7): enable, verify, disable.
 */
class TwoFactorController extends Controller
{
    public function __construct(
        private readonly TwoFactorService $twoFactor,
        private readonly AuthService $auth,
    ) {}

    /** POST /api/2fa/enable (auth) */
    public function enable(Request $request): JsonResponse
    {
        $data = $this->twoFactor->beginEnable($request->user());

        return response()->json([
            'message' => 'Pindai QR code dengan aplikasi authenticator, lalu verifikasi kode 6 digit.',
            'data' => $data,
        ]);
    }

    /**
     * POST /api/2fa/verify (tanpa auth untuk login; dengan Bearer token untuk aktivasi 2FA).
     * - Ada challenge_token  => verifikasi kode saat login
     * - Ada Bearer token     => konfirmasi aktivasi 2FA
     */
    public function verify(VerifyTwoFactorRequest $request): JsonResponse
    {
        $challengeToken = $request->input('challenge_token');

        if (is_string($challengeToken) && $challengeToken !== '') {
            $payload = $this->auth->verifyTwoFactorLogin(
                $challengeToken,
                (string) $request->input('code'),
                $request,
            );

            return response()->json($payload);
        }

        $user = $request->user('sanctum');

        if ($user !== null) {
            $result = $this->twoFactor->confirmEnable($user, (string) $request->input('code'));

            return response()->json([
                'message' => '2FA berhasil diaktifkan. Simpan 8 kode cadangan ini di tempat aman; kode hanya ditampilkan sekali.',
                'backup_codes' => $result['backup_codes'],
            ]);
        }

        abort(422, 'Permintaan verifikasi 2FA tidak valid.');
    }

    /** POST /api/2fa/disable (auth) */
    public function disable(DisableTwoFactorRequest $request): JsonResponse
    {
        $this->twoFactor->disable(
            $request->user(),
            (string) $request->input('password'),
            (string) $request->input('code'),
        );

        return response()->json(['message' => '2FA berhasil dinonaktifkan.']);
    }
}
