<?php

namespace App\Http\Controllers;

use App\Http\Requests\Hris\HrisPullRequest;
use App\Http\Resources\AttendanceRecordResource;
use App\Http\Resources\HrisEmployeeResource;
use App\Services\HrisService;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * Endpoint penarikan data oleh HRIS (PRD Bagian 8):
 * GET /api/hris/attendance dan GET /api/hris/employees.
 * Autentikasi memakai header X-API-Key (middleware hris.key).
 */
class HrisController extends Controller
{
    public function __construct(private readonly HrisService $hris) {}

    /** GET /api/hris/attendance?since=&until=&per_page= */
    public function attendance(HrisPullRequest $request): AnonymousResourceCollection
    {
        $records = $this->hris->attendance($request->validated(), (string) $request->ip());

        return AttendanceRecordResource::collection($records);
    }

    /** GET /api/hris/employees?since=&until=&per_page= */
    public function employees(HrisPullRequest $request): AnonymousResourceCollection
    {
        $employees = $this->hris->employees($request->validated(), (string) $request->ip());

        return HrisEmployeeResource::collection($employees);
    }
}
