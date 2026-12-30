<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\TwoFactorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Endpoint reset 2FA karyawan oleh admin (PRD 5.5, 5.7):
 * POST /api/admin/2fa/reset/{employee_id}
 */
class TwoFactorResetController extends Controller
{
    public function __construct(private readonly TwoFactorService $twoFactor) {}

    /** POST /api/admin/2fa/reset/{employee_id} */
    public function store(Request $request, string $employeeId): JsonResponse
    {
        $this->twoFactor->resetForEmployee($employeeId, $request->user());

        return response()->json([
            'message' => '2FA karyawan berhasil direset. Karyawan dapat mengaktifkannya lagi saat login berikutnya.',
        ]);
    }
}
