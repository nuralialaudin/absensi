<?php

namespace App\Http\Controllers;

use App\Http\Requests\Attendance\ClockRequest;
use App\Http\Resources\AttendanceRecordResource;
use App\Services\AttendanceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * Endpoint absensi karyawan (PRD Bagian 8):
 * POST /api/attendance/clock-in, POST /api/attendance/clock-out,
 * GET /api/attendance/today, GET /api/attendance/history.
 */
class AttendanceController extends Controller
{
    public function __construct(private readonly AttendanceService $attendance) {}

    /** POST /api/attendance/clock-in */
    public function clockIn(ClockRequest $request): JsonResponse
    {
        $record = $this->attendance->clockIn($request->user(), $request->validated());

        return (new AttendanceRecordResource($record))
            ->additional(['message' => 'Check-in berhasil.'])
            ->response()
            ->setStatusCode(201);
    }

    /** POST /api/attendance/clock-out */
    public function clockOut(ClockRequest $request): JsonResponse
    {
        $record = $this->attendance->clockOut($request->user(), $request->validated());

        return (new AttendanceRecordResource($record))
            ->additional(['message' => 'Check-out berhasil.'])
            ->response()
            ->setStatusCode(200);
    }

    /** GET /api/attendance/today */
    public function today(Request $request): JsonResponse
    {
        $record = $this->attendance->today($request->user());

        return response()->json([
            'data' => $record !== null ? (new AttendanceRecordResource($record))->resolve() : null,
        ]);
    }

    /** GET /api/attendance/history */
    public function history(Request $request): AnonymousResourceCollection
    {
        $records = $this->attendance->history($request->user(), [
            'per_page' => $request->query('per_page'),
        ]);

        return AttendanceRecordResource::collection($records);
    }
}
