<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\TwoFactorAuth;
use App\Models\TwoFactorSetting;
use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use BaconQrCode\Writer;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use PragmaRX\Google2FA\Google2FA;

/**
 * Layanan 2FA: kebijakan global, aktivasi, verifikasi, penonaktifan, reset (PRD Bagian 5).
 * Metode yang berjalan penuh saat ini adalah TOTP (authenticator app).
 */
class TwoFactorService
{
    public function __construct(private readonly AuditService $audit) {}

    /**
     * Ambil kebijakan 2FA global. Jika belum ada baris, buat bawaan.
     */
    public function settings(): TwoFactorSetting
    {
        return TwoFactorSetting::query()->firstOrCreate(
            ['id' => 1],
            ['mode' => 'disabled', 'method' => 'totp', 'otp_expiry_seconds' => 30],
        );
    }

    /**
     * Simpan kebijakan 2FA baru oleh admin.
     */
    public function updateSettings(array $data, Employee $admin): TwoFactorSetting
    {
        $settings = $this->settings();
        $settings->fill([
            'mode' => $data['mode'],
            'method' => $data['method'],
            'otp_expiry_seconds' => $data['otp_expiry_seconds'],
        ])->save();

        $this->audit->log($admin->employee_id, '2fa.settings_updated', 'two_factor_settings:1', $data);

        return $settings;
    }

    /**
     * Apakah 2FA wajib untuk karyawan ini sesuai mode kebijakan.
     */
    public function isRequiredFor(Employee $employee): bool
    {
        $mode = $this->settings()->mode;

        return match ($mode) {
            'required_all' => true,
            'required_admin' => $employee->isAdmin(),
            default => false,
        };
    }

    public function recordFor(Employee $employee): ?TwoFactorAuth
    {
        return TwoFactorAuth::query()->where('employee_id', $employee->employee_id)->first();
    }

    public function isActive(Employee $employee): bool
    {
        $record = $this->recordFor($employee);

        return $record !== null && $record->is_active;
    }

    /**
     * Langkah 1 aktivasi 2FA: buat secret dan QR code TOTP.
     * 2FA belum aktif sampai kode 6 digit diverifikasi (PRD 5.2).
     */
    public function beginEnable(Employee $employee): array
    {
        $settings = $this->settings();

        if ($settings->mode === 'disabled') {
            throw ValidationException::withMessages([
                'two_factor' => '2FA sedang dinonaktifkan oleh admin.',
            ]);
        }

        if ($settings->method !== 'totp') {
            throw ValidationException::withMessages([
                'two_factor' => 'Metode 2FA SMS belum didukung karena gateway SMS belum dikonfigurasi.',
            ]);
        }

        $record = $this->recordFor($employee);

        if ($record !== null && $record->is_active) {
            throw ValidationException::withMessages([
                'two_factor' => '2FA sudah aktif pada akun ini.',
            ]);
        }

        $google2fa = new Google2FA;
        $secret = $google2fa->generateSecretKey(32);

        $record ??= new TwoFactorAuth(['employee_id' => $employee->employee_id]);
        $record->fill([
            'secret' => $secret,
            'method' => 'totp',
            'is_active' => false,
            'backup_codes' => null,
            'activated_at' => null,
        ])->save();

        $issuer = (string) config('app.name', 'Absensi');
        $otpauthUrl = $google2fa->getQRCodeUrl($issuer, $employee->email, $secret);

        return [
            'secret' => $secret,
            'otpauth_url' => $otpauthUrl,
            'qr_code' => $this->qrDataUri($otpauthUrl),
        ];
    }

    /**
     * Langkah 2 aktivasi 2FA: verifikasi kode dari authenticator, aktifkan,
     * lalu kembalikan 8 kode cadangan dalam bentuk teks biasa (hanya sekali tampil).
     */
    public function confirmEnable(Employee $employee, string $code): array
    {
        $record = $this->recordFor($employee);

        if ($record === null || ! $record->secret) {
            throw ValidationException::withMessages([
                'two_factor' => 'Belum ada proses aktivasi 2FA. Panggil endpoint enable terlebih dahulu.',
            ]);
        }

        if ($record->is_active) {
            throw ValidationException::withMessages([
                'two_factor' => '2FA sudah aktif pada akun ini.',
            ]);
        }

        if (! $this->verifyTotp($record->secret, $code)) {
            throw ValidationException::withMessages([
                'code' => 'Kode 2FA salah.',
            ]);
        }

        $plainCodes = [];
        for ($i = 0; $i < 8; $i++) {
            $plainCodes[] = Str::upper(Str::random(8));
        }

        $record->fill([
            'backup_codes' => array_map(fn (string $c) => Hash::make($c), $plainCodes),
            'is_active' => true,
            'activated_at' => now(),
        ])->save();

        $this->audit->log($employee->employee_id, '2fa.enabled', $employee->employee_id, [
            'method' => $record->method,
        ]);

        return [
            'backup_codes' => array_map(
                fn (string $c) => substr($c, 0, 4).'-'.substr($c, 4),
                $plainCodes,
            ),
        ];
    }

    /**
     * Nonaktifkan 2FA milik sendiri. Perlu kata sandi + kode 2FA saat ini (PRD 5.4).
     */
    public function disable(Employee $employee, string $password, string $code): void
    {
        if ($this->isRequiredFor($employee)) {
            throw ValidationException::withMessages([
                'two_factor' => '2FA wajib untuk akun Anda dan tidak dapat dinonaktifkan.',
            ]);
        }

        if (! Hash::check($password, (string) $employee->password)) {
            throw ValidationException::withMessages([
                'password' => 'Kata sandi salah.',
            ]);
        }

        $record = $this->recordFor($employee);

        if ($record === null || ! $record->is_active) {
            throw ValidationException::withMessages([
                'two_factor' => '2FA tidak aktif pada akun ini.',
            ]);
        }

        if (! $this->verifyCode($record, $code)) {
            throw ValidationException::withMessages([
                'code' => 'Kode 2FA salah.',
            ]);
        }

        $record->delete();

        $this->audit->log($employee->employee_id, '2fa.disabled', $employee->employee_id);
    }

    /**
     * Reset 2FA karyawan oleh admin (PRD 5.5).
     */
    public function resetForEmployee(string $employeeId, Employee $admin): void
    {
        $target = Employee::query()->where('employee_id', $employeeId)->first();

        if ($target === null) {
            abort(404, 'Karyawan tidak ditemukan.');
        }

        TwoFactorAuth::query()->where('employee_id', $employeeId)->delete();

        $this->audit->log($admin->employee_id, '2fa.reset_by_admin', $employeeId, [
            'target_employee_id' => $employeeId,
        ]);
    }

    /**
     * Verifikasi kode 2FA: kode TOTP 6 digit atau kode cadangan sekali pakai.
     */
    public function verifyCode(TwoFactorAuth $record, string $code): bool
    {
        if (! $record->secret) {
            return false;
        }

        if ($this->verifyTotp($record->secret, $code)) {
            return true;
        }

        return $this->consumeBackupCode($record, $code);
    }

    /**
     * Verifikasi kode TOTP 6 digit (toleransi satu jendela waktu).
     */
    public function verifyTotp(string $secret, string $code): bool
    {
        $code = preg_replace('/\s+/', '', $code) ?? '';

        if (! preg_match('/^\d{6}$/', $code)) {
            return false;
        }

        return (new Google2FA)->verifyKey($secret, $code, 1);
    }

    /**
     * Cocokkan kode cadangan; kode yang terpakai langsung dihapus.
     */
    private function consumeBackupCode(TwoFactorAuth $record, string $code): bool
    {
        $codes = $record->backup_codes;

        if (! is_array($codes) || $codes === []) {
            return false;
        }

        $normalized = Str::upper(preg_replace('/[^A-Za-z0-9]/', '', $code) ?? '');

        if ($normalized === '') {
            return false;
        }

        foreach ($codes as $index => $hash) {
            if (is_string($hash) && Hash::check($normalized, $hash)) {
                unset($codes[$index]);
                $record->backup_codes = array_values($codes);
                $record->save();

                return true;
            }
        }

        return false;
    }

    /**
     * Ubah URL otpauth menjadi data URI SVG agar bisa ditampilkan sebagai gambar QR.
     */
    private function qrDataUri(string $otpauthUrl): string
    {
        $renderer = new ImageRenderer(new RendererStyle(280), new SvgImageBackEnd);
        $svg = (new Writer($renderer))->writeString($otpauthUrl);

        return 'data:image/svg+xml;base64,'.base64_encode($svg);
    }
}
