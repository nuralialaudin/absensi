<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ReportFilterRequest;
use App\Http\Resources\AdminAttendanceResource;
use App\Services\AttendanceAdminService;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Rekap dan ekspor absensi oleh admin (PRD Bagian 8):
 * GET /api/admin/attendance/report, GET /api/admin/attendance/export.
 */
class AttendanceReportController extends Controller
{
    public function __construct(private readonly AttendanceAdminService $attendance) {}

    /** GET /api/admin/attendance/report */
    public function report(ReportFilterRequest $request): AnonymousResourceCollection
    {
        $result = $this->attendance->report($request->validated());

        return AdminAttendanceResource::collection($result['paginator'])
            ->additional(['summary' => $result['summary']]);
    }

    /** GET /api/admin/attendance/export */
    public function export(ReportFilterRequest $request): StreamedResponse
    {
        return $this->attendance->export($request->validated(), $request->user());
    }
}
