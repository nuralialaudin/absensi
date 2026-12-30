<?php

namespace App\Services;

use App\Models\AuditLog;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;

/**
 * Layanan daftar audit log untuk admin (PRD 4.2.10).
 */
class AuditLogService
{
    /**
     * Daftar audit log terbaru lebih dulu.
     * Filter: employee_id (pelaku), action, from, to (tanggal Y-m-d), per_page.
     */
    public function list(array $filters = []): LengthAwarePaginator
    {
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 15)));

        return AuditLog::query()
            ->when($filters['employee_id'] ?? null, fn ($q, string $id) => $q->where('employee_id', $id))
            ->when($filters['action'] ?? null, fn ($q, string $action) => $q->where('action', $action))
            ->when($filters['from'] ?? null, fn ($q, string $from) => $q->whereDate('created_at', '>=', $from))
            ->when($filters['to'] ?? null, fn ($q, string $to) => $q->whereDate('created_at', '<=', $to))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($perPage)
            ->withQueryString();
    }
}
