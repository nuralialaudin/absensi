<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Konfigurasi rate limiter per endpoint sensitif (PRD: rate limiting wajib).
     * Nama limiter dipakai di route sebagai middleware "throttle:<nama>".
     */
    public function boot(): void
    {
        // Batas umum untuk semua endpoint API: 60 permintaan/menit per pengguna atau IP
        RateLimiter::for('api', function (Request $request) {
            return Limit::perMinute(60)->by($request->user()?->getAuthIdentifier() ?: $request->ip());
        });

        // Login: 20 permintaan/menit per email + IP.
        // Penguncian akun setelah 5 kali gagal (15 menit) ditangani di lapisan layanan login.
        RateLimiter::for('login', function (Request $request) {
            $email = strtolower((string) $request->input('email'));

            return Limit::perMinute(20)->by($email.'|'.$request->ip());
        });

        // Lupa password: maksimal 3 permintaan per jam per email (PRD 6.3)
        RateLimiter::for('forgot-password', function (Request $request) {
            $email = strtolower((string) $request->input('email'));

            return Limit::perHour(3)->by($email.'|'.$request->ip());
        });

        // Reset password: 5 permintaan/menit per IP
        RateLimiter::for('reset-password', function (Request $request) {
            return Limit::perMinute(5)->by($request->ip());
        });

        // Aktivasi akun via token undangan: 10 permintaan/menit per IP
        RateLimiter::for('activate', function (Request $request) {
            return Limit::perMinute(10)->by($request->ip());
        });

        // Verifikasi kode 2FA saat login: 10 permintaan/menit per email + IP
        RateLimiter::for('two-factor', function (Request $request) {
            $email = strtolower((string) $request->input('email'));

            return Limit::perMinute(10)->by($email.'|'.$request->ip());
        });

        // Absensi (check-in/check-out): 20 permintaan/menit per pengguna
        RateLimiter::for('attendance', function (Request $request) {
            return Limit::perMinute(20)->by($request->user()?->getAuthIdentifier() ?: $request->ip());
        });

        // Pendaftaran wajah: 10 permintaan/menit per pengguna
        RateLimiter::for('face-enrollment', function (Request $request) {
            return Limit::perMinute(10)->by($request->user()?->getAuthIdentifier() ?: $request->ip());
        });

        // Penarikan data HRIS: 60 permintaan/menit per IP pemanggil
        RateLimiter::for('hris', function (Request $request) {
            return Limit::perMinute(60)->by($request->ip());
        });
    }
}
