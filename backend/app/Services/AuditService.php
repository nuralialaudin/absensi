<?php

namespace App\Services;

use App\Models\AuditLog;

/**
 * Layanan pencatatan audit log (tabel audit_logs, PRD 7.7).
 */
class AuditService
{
    public function log(
        ?string $employeeId,
        string $action,
        ?string $target = null,
        array $metadata = [],
        ?string $ipAddress = null,
    ): AuditLog {
        return AuditLog::create([
            'employee_id' => $employeeId,
            'action' => $action,
            'target' => $target,
            'metadata' => $metadata ?: null,
            'ip_address' => $ipAddress ?? request()->ip(),
        ]);
    }
}
