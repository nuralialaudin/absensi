<?php

namespace App\Http\Controllers;

use App\Http\Requests\Auth\ActivateAccountRequest;
use App\Http\Requests\Auth\ChangePasswordRequest;
use App\Http\Requests\Auth\ForgotPasswordRequest;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\ResetPasswordRequest;
use App\Services\AuthService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Endpoint autentikasi (PRD Bagian 8): login, logout, lupa/reset password,
 * aktivasi undangan, ganti password.
 */
class AuthController extends Controller
{
    public function __construct(private readonly AuthService $auth) {}

    /** POST /api/auth/login */
    public function login(LoginRequest $request): JsonResponse
    {
        $payload = $this->auth->attemptLogin(
            (string) $request->input('email'),
            (string) $request->input('password'),
            $request,
        );

        return response()->json($payload);
    }

    /** POST /api/auth/logout */
    public function logout(Request $request): JsonResponse
    {
        $this->auth->logout($request->user());

        return response()->json(['message' => 'Berhasil keluar.']);
    }

    /** POST /api/auth/forgot-password */
    public function forgotPassword(ForgotPasswordRequest $request): JsonResponse
    {
        $this->auth->sendResetLink((string) $request->input('email'));

        // Pesan sama untuk email terdaftar maupun tidak (mencegah enumerasi akun)
        return response()->json([
            'message' => 'Jika email terdaftar, tautan reset password telah dikirim. Periksa kotak masuk Anda.',
        ]);
    }

    /** POST /api/auth/reset-password */
    public function resetPassword(ResetPasswordRequest $request): JsonResponse
    {
        $this->auth->resetPassword(
            (string) $request->input('email'),
            (string) $request->input('token'),
            (string) $request->input('password'),
        );

        return response()->json([
            'message' => 'Kata sandi berhasil direset. Silakan masuk dengan kata sandi baru.',
        ]);
    }

    /** POST /api/auth/activate */
    public function activate(ActivateAccountRequest $request): JsonResponse
    {
        $this->auth->activate(
            (string) $request->input('token'),
            (string) $request->input('password'),
        );

        return response()->json([
            'message' => 'Akun berhasil diaktifkan. Silakan masuk, lalu daftarkan wajah Anda.',
        ]);
    }

    /** POST /api/auth/change-password */
    public function changePassword(ChangePasswordRequest $request): JsonResponse
    {
        $this->auth->changePassword(
            $request->user(),
            (string) $request->input('current_password'),
            (string) $request->input('new_password'),
        );

        return response()->json(['message' => 'Kata sandi berhasil diubah.']);
    }
}
