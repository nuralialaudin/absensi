<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\EmployeeSession;
use App\Notifications\ResetPasswordNotification;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Layanan autentikasi: login (dengan penguncian dan 2FA), logout, ganti password,
 * lupa/reset password, dan aktivasi akun (PRD 6.1-6.4).
 */
class AuthService
{
    public function __construct(
        private readonly AuditService $audit,
        private readonly TwoFactorService $twoFactor,
    ) {}

    /**
     * Login tahap 1: verifikasi email + kata sandi.
     * Jika 2FA aktif, kembalikan challenge_token; token akses belum dibuat.
     */
    public function attemptLogin(string $email, string $password, Request $request): array
    {
        $email = strtolower(trim($email));
        $employee = Employee::query()->where('email', $email)->first();

        if ($employee === null) {
            abort(401, 'Email atau kata sandi salah.');
        }

        // Akun terkunci sementara (PRD 6.2: 15 menit setelah 5 kali gagal)
        if ($employee->locked_until !== null && $employee->locked_until->isFuture()) {
            abort(423, $this->lockMessage($employee));
        }

        // Masa kunci sudah lewat: bersihkan penghitung gagal
        if ($employee->locked_until !== null && $employee->locked_until->isPast()) {
            $employee->forceFill([
                'failed_login_attempts' => 0,
                'locked_until' => null,
            ])->save();
        }

        if (! Hash::check($password, (string) $employee->password)) {
            $this->registerFailedLogin($employee);
        }

        if (! $employee->is_active) {
            abort(403, 'Akun tidak aktif. Hubungi admin.');
        }

        // Jika 2FA aktif, minta kode 6 digit (PRD 5.3)
        if ($this->twoFactor->isActive($employee)) {
            $challenge = Str::random(64);
            Cache::put($this->challengeKey($challenge), [
                'employee_id' => $employee->employee_id,
                'attempts' => 0,
            ], now()->addMinutes(5));

            return [
                'two_factor_required' => true,
                'challenge_token' => $challenge,
                'expires_in' => 300,
                'message' => 'Masukkan kode 6 digit dari aplikasi authenticator atau kode cadangan.',
            ];
        }

        return $this->completeLogin($employee, $request);
    }

    /**
     * Login tahap 2: verifikasi kode 2FA (TOTP atau kode cadangan) memakai challenge_token.
     */
    public function verifyTwoFactorLogin(string $challengeToken, string $code, Request $request): array
    {
        $key = $this->challengeKey($challengeToken);
        $challenge = Cache::get($key);

        if (! is_array($challenge)) {
            abort(422, 'Sesi verifikasi 2FA tidak valid atau sudah kedaluwarsa. Silakan login ulang.');
        }

        $employee = Employee::query()->where('employee_id', $challenge['employee_id'] ?? '')->first();

        if ($employee === null || ! $employee->is_active) {
            Cache::forget($key);
            abort(403, 'Akun tidak aktif. Hubungi admin.');
        }

        if ($employee->locked_until !== null && $employee->locked_until->isFuture()) {
            Cache::forget($key);
            abort(423, $this->lockMessage($employee));
        }

        $record = $this->twoFactor->recordFor($employee);

        if ($record === null || ! $record->is_active) {
            Cache::forget($key);
            abort(422, '2FA tidak aktif untuk akun ini. Silakan login ulang.');
        }

        if (! $this->twoFactor->verifyCode($record, $code)) {
            $challenge['attempts'] = (int) ($challenge['attempts'] ?? 0) + 1;
            $maxAttempts = (int) config('attendance.max_two_factor_attempts', 5);

            if ($challenge['attempts'] >= $maxAttempts) {
                Cache::forget($key);
                $employee->forceFill([
                    'failed_login_attempts' => 0,
                    'locked_until' => now()->addMinutes((int) config('attendance.lockout_minutes', 15)),
                ])->save();

                $this->audit->log($employee->employee_id, 'auth.locked', $employee->employee_id, [
                    'reason' => 'failed_two_factor_attempts',
                ]);

                abort(423, $this->lockMessage($employee->fresh()));
            }

            Cache::put($key, $challenge, now()->addMinutes(5));
            abort(422, 'Kode 2FA salah.');
        }

        Cache::forget($key);

        return $this->completeLogin($employee, $request);
    }

    /**
     * Logout: hapus token akses aktif beserta catatan sesinya.
     */
    public function logout(Employee $employee): void
    {
        $token = $employee->currentAccessToken();

        if ($token !== null && method_exists($token, 'getKey')) {
            EmployeeSession::query()->where('id', (string) $token->getKey())->delete();
            $token->delete();
        }

        $this->audit->log($employee->employee_id, 'auth.logout', $employee->employee_id);
    }

    /**
     * Ganti password (PRD 6.4). Sesi lain diakhiri, sesi saat ini tetap aktif.
     */
    public function changePassword(Employee $employee, string $currentPassword, string $newPassword): void
    {
        if (! Hash::check($currentPassword, (string) $employee->password)) {
            throw ValidationException::withMessages([
                'current_password' => 'Kata sandi lama salah.',
            ]);
        }

        $employee->forceFill(['password' => $newPassword])->save();

        $currentToken = $employee->currentAccessToken();
        $currentId = ($currentToken !== null && method_exists($currentToken, 'getKey'))
            ? (string) $currentToken->getKey()
            : null;

        // Akhiri semua sesi lain (opsional menurut PRD 6.4, dijalankan demi keamanan)
        $employee->tokens()
            ->when($currentId !== null, fn ($query) => $query->where('id', '!=', $currentId))
            ->delete();

        EmployeeSession::query()
            ->where('employee_id', $employee->employee_id)
            ->when($currentId !== null, fn ($query) => $query->where('id', '!=', $currentId))
            ->delete();

        $this->audit->log($employee->employee_id, 'auth.password_changed', $employee->employee_id);
    }

    /**
     * Kirim tautan reset password. Respons selalu sama agar email tidak bisa dideteksi.
     * Rate limiting 3 permintaan/jam per email dipasang di route (PRD 6.3).
     */
    public function sendResetLink(string $email): void
    {
        $employee = Employee::query()
            ->where('email', strtolower(trim($email)))
            ->where('is_active', true)
            ->whereNotNull('password')
            ->first();

        if ($employee === null) {
            return;
        }

        $plainToken = Str::random(64);

        $employee->forceFill([
            'reset_token' => hash('sha256', $plainToken),
            'reset_expires_at' => now()->addMinutes((int) config('attendance.reset_expiry_minutes', 60)),
        ])->save();

        $employee->notify(new ResetPasswordNotification($plainToken, $employee->email));

        $this->audit->log($employee->employee_id, 'auth.password_reset_requested', $employee->employee_id);
    }

    /**
     * Reset password dengan token dari email (berlaku 60 menit, sekali pakai).
     */
    public function resetPassword(string $email, string $token, string $newPassword): void
    {
        $employee = Employee::query()->where('email', strtolower(trim($email)))->first();

        $tokenHash = hash('sha256', $token);

        $valid = $employee !== null
            && $employee->reset_token !== null
            && hash_equals($employee->reset_token, $tokenHash)
            && $employee->reset_expires_at !== null
            && $employee->reset_expires_at->isFuture();

        if (! $valid) {
            throw ValidationException::withMessages([
                'token' => 'Token reset tidak valid atau sudah kedaluwarsa.',
            ]);
        }

        $employee->forceFill([
            'password' => $newPassword,
            'reset_token' => null,
            'reset_expires_at' => null,
            'failed_login_attempts' => 0,
            'locked_until' => null,
        ])->save();

        // Semua sesi lama diakhiri setelah reset password
        $employee->tokens()->delete();
        EmployeeSession::query()->where('employee_id', $employee->employee_id)->delete();

        $this->audit->log($employee->employee_id, 'auth.password_reset', $employee->employee_id);
    }

    /**
     * Aktivasi akun via token undangan (PRD 6.1). Token berlaku 7 hari, sekali pakai.
     */
    public function activate(string $token, string $password): Employee
    {
        $tokenHash = hash('sha256', $token);

        $employee = Employee::query()->where('invitation_token', $tokenHash)->first();

        if (
            $employee === null
            || $employee->invitation_expires_at === null
            || $employee->invitation_expires_at->isPast()
        ) {
            throw ValidationException::withMessages([
                'token' => 'Token undangan tidak valid atau sudah kedaluwarsa. Minta admin mengirim ulang undangan.',
            ]);
        }

        $employee->forceFill([
            'password' => $password,
            'is_active' => true,
            'invitation_token' => null,
            'invitation_expires_at' => null,
            'failed_login_attempts' => 0,
            'locked_until' => null,
        ])->save();

        $this->audit->log($employee->employee_id, 'account.activated', $employee->employee_id);

        return $employee;
    }

    /**
     * Tambah penghitung gagal login; kunci akun bila mencapai batas (PRD 6.2).
     */
    private function registerFailedLogin(Employee $employee): never
    {
        $employee->failed_login_attempts = (int) $employee->failed_login_attempts + 1;
        $maxAttempts = (int) config('attendance.max_failed_logins', 5);

        if ($employee->failed_login_attempts >= $maxAttempts) {
            $employee->locked_until = now()->addMinutes((int) config('attendance.lockout_minutes', 15));
            $employee->save();

            $this->audit->log($employee->employee_id, 'auth.locked', $employee->employee_id, [
                'reason' => 'failed_login_attempts',
            ]);

            abort(423, $this->lockMessage($employee));
        }

        $employee->save();

        abort(401, 'Email atau kata sandi salah.');
    }

    /**
     * Selesaikan login: buat token Sanctum, catat sesi, catat audit log.
     */
    private function completeLogin(Employee $employee, Request $request): array
    {
        $employee->forceFill([
            'failed_login_attempts' => 0,
            'locked_until' => null,
        ])->save();

        $newToken = $employee->createToken('session');

        // ID sesi memakai ID token Sanctum agar pencabutan sesi = pencabutan token
        EmployeeSession::create([
            'id' => (string) $newToken->accessToken->getKey(),
            'employee_id' => $employee->employee_id,
            'ip_address' => $request->ip(),
            'user_agent' => mb_substr((string) $request->userAgent(), 0, 500) ?: null,
            'last_activity' => now(),
        ]);

        $this->audit->log($employee->employee_id, 'auth.login', $employee->employee_id);

        $twoFactorActive = $this->twoFactor->isActive($employee);

        return [
            'two_factor_required' => false,
            'two_factor_setup_required' => $this->twoFactor->isRequiredFor($employee) && ! $twoFactorActive,
            'token' => $newToken->plainTextToken,
            'token_type' => 'Bearer',
            'employee' => (new \App\Http\Resources\EmployeeResource($employee->fresh()))->resolve(),
        ];
    }

    private function challengeKey(string $token): string
    {
        return '2fa:challenge:'.$token;
    }

    private function lockMessage(?Employee $employee): string
    {
        $seconds = $employee?->locked_until !== null
            ? max(1, now()->diffInSeconds($employee->locked_until, false))
            : 0;
        $minutes = max(1, (int) ceil($seconds / 60));

        return "Akun terkunci sementara. Coba lagi dalam {$minutes} menit.";
    }
}
