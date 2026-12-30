<?php

namespace App\Http\Middleware;

use App\Models\EmployeeSession;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Memperbarui waktu aktivitas terakhir sesi pada setiap permintaan terautentikasi.
 */
class UpdateSessionActivity
{
    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->user()?->currentAccessToken();

        if ($token !== null && method_exists($token, 'getKey')) {
            EmployeeSession::query()
                ->where('id', (string) $token->getKey())
                ->update(['last_activity' => now()]);
        }

        return $next($request);
    }
}
