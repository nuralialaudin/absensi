<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Memaksa koneksi HTTPS saat APP_FORCE_HTTPS=true (PRD: HTTPS wajib).
 * Aktifkan di produksi setelah sertifikat TLS terpasang.
 */
class ForceHttps
{
    public function handle(Request $request, Closure $next): Response
    {
        if (config('app.force_https', false) && ! $request->secure()) {
            return response()->json([
                'message' => 'Koneksi harus menggunakan HTTPS.',
            ], 403);
        }

        return $next($request);
    }
}
