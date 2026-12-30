<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Middleware\TrustProxies as Middleware;
use Illuminate\Http\Request;

/**
 * Menentukan reverse proxy (nginx/load balancer) yang dipercaya dari
 * konfigurasi app.trusted_proxies (env TRUSTED_PROXIES).
 * Nilai dibaca saat request ditangani agar .env sudah termuat.
 * Kosong = tidak ada proxy yang dipercaya (default aman).
 */
class TrustProxies extends Middleware
{
    public function handle(Request $request, Closure $next)
    {
        $proxies = trim((string) config('app.trusted_proxies'));

        if ($proxies !== '') {
            $this->proxies = $proxies === '*'
                ? '*'
                : array_values(array_map('trim', explode(',', $proxies)));
        }

        return parent::handle($request, $next);
    }
}
