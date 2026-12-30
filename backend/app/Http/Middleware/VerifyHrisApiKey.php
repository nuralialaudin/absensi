<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Verifikasi header X-API-Key untuk endpoint HRIS (PRD Bagian 8).
 * Perbandingan memakai hash_equals untuk mencegah timing attack.
 */
class VerifyHrisApiKey
{
    public function handle(Request $request, Closure $next): Response
    {
        $provided = $request->header('X-API-Key');
        $expected = (string) config('services.hris.api_key');

        if (! is_string($provided) || $provided === '' || $expected === '' || ! hash_equals($expected, $provided)) {
            return response()->json([
                'message' => 'API Key tidak valid.',
            ], 401);
        }

        return $next($request);
    }
}
