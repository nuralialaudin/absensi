<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ResolveAnomalyRequest;
use App\Http\Resources\AttendanceAnomalyResource;
use App\Models\AttendanceAnomaly;
use App\Services\AttendanceAdminService;

/**
 * Penanganan anomali absensi oleh admin (PRD Bagian 8):
 * POST /api/admin/anomalies/{id}/resolve.
 */
class AnomalyController extends Controller
{
    public function __construct(private readonly AttendanceAdminService $attendance) {}

    /** POST /api/admin/anomalies/{anomaly}/resolve */
    public function resolve(ResolveAnomalyRequest $request, AttendanceAnomaly $anomaly): AttendanceAnomalyResource
    {
        $anomaly = $this->attendance->resolveAnomaly(
            $anomaly,
            (string) $request->validated('resolution_note'),
            $request->user(),
        );

        return (new AttendanceAnomalyResource($anomaly))
            ->additional(['message' => 'Anomali berhasil diselesaikan.']);
    }
}
