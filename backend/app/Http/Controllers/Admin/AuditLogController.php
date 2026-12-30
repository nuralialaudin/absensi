<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\AuditLogResource;
use App\Services\AuditLogService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * Daftar audit log aktivitas oleh admin (PRD Bagian 8): GET /api/admin/audit-logs.
 */
class AuditLogController extends Controller
{
    public function __construct(private readonly AuditLogService $auditLogs) {}

    /** GET /api/admin/audit-logs */
    public function index(Request $request): AnonymousResourceCollection
    {
        $logs = $this->auditLogs->list($request->only([
            'employee_id', 'action', 'from', 'to', 'per_page',
        ]));

        return AuditLogResource::collection($logs);
    }
}
