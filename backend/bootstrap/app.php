<?php

use App\Http\Middleware\EnsureAdmin;
use App\Http\Middleware\EnsureEmployeeIsActive;
use App\Http\Middleware\ForceHttps;
use App\Http\Middleware\UpdateSessionActivity;
use App\Http\Middleware\VerifyHrisApiKey;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Wajib HTTPS saat APP_FORCE_HTTPS=true
        $middleware->append(ForceHttps::class);

        // Percayai reverse proxy (nginx/load balancer) agar skema HTTPS dan IP asli
        // terbaca benar. Daftar proxy diatur lewat env TRUSTED_PROXIES.
        $middleware->replace(\Illuminate\Http\Middleware\TrustProxies::class, \App\Http\Middleware\TrustProxies::class);

        // Rate limiting umum 60 permintaan/menit (limiter "api") untuk semua rute API
        $middleware->throttleApi();

        // Alias middleware untuk dipakai di routes/api.php
        $middleware->alias([
            'employee.active' => EnsureEmployeeIsActive::class,
            'admin' => EnsureAdmin::class,
            'hris.key' => VerifyHrisApiKey::class,
            'session.activity' => UpdateSessionActivity::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        //
    })->create();
