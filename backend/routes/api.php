<?php

use App\Http\Controllers\Admin\AnomalyController;
use App\Http\Controllers\Admin\AttendanceReportController;
use App\Http\Controllers\Admin\AuditLogController;
use App\Http\Controllers\Admin\EmployeeController as AdminEmployeeController;
use App\Http\Controllers\Admin\FaceStatusController;
use App\Http\Controllers\Admin\LocationController as AdminLocationController;
use App\Http\Controllers\Admin\TwoFactorResetController;
use App\Http\Controllers\Admin\TwoFactorSettingController;
use App\Http\Controllers\AttendanceController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\FaceEnrollmentController;
use App\Http\Controllers\HrisController;
use App\Http\Controllers\LocationController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\SessionController;
use App\Http\Controllers\TwoFactorController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Rute API
|--------------------------------------------------------------------------
| Rute publik: login, lupa/reset password, aktivasi undangan, verifikasi 2FA.
| Rute terautentikasi memakai auth:sanctum, employee.active, session.activity.
| Rute admin menambah middleware admin.
*/

// --- Autentikasi publik (rate limit per route) ---
Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:login');
Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:forgot-password');
Route::post('/auth/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:reset-password');
Route::post('/auth/activate', [AuthController::class, 'activate'])->middleware('throttle:activate');

// Verifikasi 2FA: tanpa token (saat login) atau dengan token (aktivasi 2FA)
Route::post('/2fa/verify', [TwoFactorController::class, 'verify'])->middleware('throttle:two-factor');

// --- Rute terautentikasi (token Sanctum) ---
Route::middleware(['auth:sanctum', 'employee.active', 'session.activity'])->group(function () {
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::post('/auth/change-password', [AuthController::class, 'changePassword']);

    Route::get('/profile', [ProfileController::class, 'show']);
    Route::put('/profile', [ProfileController::class, 'update']);

    Route::get('/sessions', [SessionController::class, 'index']);
    // Didefinisikan sebelum /sessions/{id} agar "all" tidak dianggap sebagai {id}
    Route::delete('/sessions/all', [SessionController::class, 'destroyAll']);
    Route::delete('/sessions/{id}', [SessionController::class, 'destroy']);

    Route::post('/2fa/enable', [TwoFactorController::class, 'enable'])->middleware('throttle:two-factor');
    Route::post('/2fa/disable', [TwoFactorController::class, 'disable'])->middleware('throttle:two-factor');

    // Lokasi aktif untuk check-in/check-out karyawan
    Route::get('/locations/active', [LocationController::class, 'active']);

    // Pendaftaran wajah (3 embedding dari Human di browser)
    Route::post('/face/enroll', [FaceEnrollmentController::class, 'store'])
        ->middleware('throttle:face-enrollment');

    // Absensi: check-in / check-out (geofence + wajah) dan riwayat pribadi
    Route::middleware('throttle:attendance')->group(function () {
        Route::post('/attendance/clock-in', [AttendanceController::class, 'clockIn']);
        Route::post('/attendance/clock-out', [AttendanceController::class, 'clockOut']);
        Route::get('/attendance/today', [AttendanceController::class, 'today']);
        Route::get('/attendance/history', [AttendanceController::class, 'history']);
    });
});

// --- Rute admin ---
Route::middleware(['auth:sanctum', 'employee.active', 'admin', 'session.activity'])
    ->prefix('admin')
    ->group(function () {
        // 2FA
        Route::get('/2fa/settings', [TwoFactorSettingController::class, 'show']);
        Route::put('/2fa/settings', [TwoFactorSettingController::class, 'update']);
        Route::post('/2fa/reset/{employee_id}', [TwoFactorResetController::class, 'store']);

        // Manajemen karyawan
        Route::get('/employees', [AdminEmployeeController::class, 'index']);
        Route::post('/employees', [AdminEmployeeController::class, 'store']);
        Route::get('/employees/{employee}', [AdminEmployeeController::class, 'show']);
        Route::put('/employees/{employee}', [AdminEmployeeController::class, 'update']);
        Route::delete('/employees/{employee}', [AdminEmployeeController::class, 'destroy']);
        Route::post('/employees/{employee}/resend-invitation', [AdminEmployeeController::class, 'resendInvitation']);

        // Manajemen lokasi
        Route::get('/locations', [AdminLocationController::class, 'index']);
        Route::post('/locations', [AdminLocationController::class, 'store']);
        Route::get('/locations/{location}', [AdminLocationController::class, 'show']);
        Route::put('/locations/{location}', [AdminLocationController::class, 'update']);
        Route::delete('/locations/{location}', [AdminLocationController::class, 'destroy']);

        // Status pendaftaran wajah karyawan
        Route::get('/face-status', [FaceStatusController::class, 'index']);
        Route::post('/face-status/{employee}/reenroll', [FaceStatusController::class, 'reenroll']);

        // Rekap dan ekspor absensi
        Route::get('/attendance/report', [AttendanceReportController::class, 'report']);
        Route::get('/attendance/export', [AttendanceReportController::class, 'export']);

        // Penanganan anomali absensi
        Route::post('/anomalies/{anomaly}/resolve', [AnomalyController::class, 'resolve']);

        // Audit log aktivitas
        Route::get('/audit-logs', [AuditLogController::class, 'index']);
    });

// --- Rute integrasi HRIS (satu arah, header X-API-Key) ---
Route::middleware(['hris.key', 'throttle:hris'])
    ->prefix('hris')
    ->group(function () {
        Route::get('/attendance', [HrisController::class, 'attendance']);
        Route::get('/employees', [HrisController::class, 'employees']);
    });
