<?php

namespace App\Services;

use App\Models\AttendanceAnomaly;
use App\Models\AttendanceRecord;
use App\Models\Employee;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Layanan admin untuk rekap absensi, ekspor CSV, dan penanganan anomali
 * (PRD 4.2.6, 4.2.7, 4.2.8).
 */
class AttendanceAdminService
{
    public function __construct(private readonly AuditService $audit) {}

    /**
     * Rekap absensi dengan rentang tanggal (harian: from = to, bulanan: awal s.d. akhir bulan).
     *
     * @return array{paginator: LengthAwarePaginator, summary: array<string, int>}
     */
    public function report(array $filters): array
    {
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 15)));

        $summaryQuery = $this->applyFilters(
            AttendanceRecord::query()->selectRaw('status, COUNT(*) as total')->groupBy('status'),
            $filters,
        );

        $counts = $summaryQuery->pluck('total', 'status');

        $summary = [
            'total' => (int) $counts->sum(),
            'normal' => (int) ($counts['normal'] ?? 0),
            'late' => (int) ($counts['late'] ?? 0),
            'absent' => (int) ($counts['absent'] ?? 0),
            'leave' => (int) ($counts['leave'] ?? 0),
        ];

        $paginator = $this->applyFilters(
            AttendanceRecord::query()->with(['employee' => fn ($q) => $q->select('id', 'employee_id', 'name')]),
            $filters,
        )
            ->orderByDesc('date')
            ->orderBy('employee_id')
            ->paginate($perPage)
            ->withQueryString();

        return [
            'paginator' => $paginator,
            'summary' => $summary,
        ];
    }

    /**
     * Ekspor rekap absensi ke CSV (UTF-8 dengan BOM agar terbaca benar di Excel).
     */
    public function export(array $filters, Employee $admin): StreamedResponse
    {
        $filters = [
            'from' => $filters['from'],
            'to' => $filters['to'],
            'employee_id' => $filters['employee_id'] ?? null,
            'status' => $filters['status'] ?? null,
        ];

        $query = DB::table('attendance_records')
            ->leftJoin('employees', 'employees.employee_id', '=', 'attendance_records.employee_id')
            ->select([
                'attendance_records.employee_id',
                'employees.name as employee_name',
                'attendance_records.date',
                'attendance_records.check_in_time',
                'attendance_records.check_out_time',
                'attendance_records.check_in_distance_m',
                'attendance_records.check_in_face_similarity',
                'attendance_records.check_in_liveness_score',
                'attendance_records.check_in_antispoof_score',
                'attendance_records.status',
            ]);

        $this->applyQueryFilters($query, $filters);

        $rowCount = (clone $query)->count();

        $this->audit->log($admin->employee_id, 'attendance.exported', 'attendance', [
            'from' => $filters['from'],
            'to' => $filters['to'],
            'employee_id' => $filters['employee_id'],
            'status' => $filters['status'],
            'row_count' => $rowCount,
        ]);

        $filename = "absensi-{$filters['from']}-{$filters['to']}.csv";

        return response()->streamDownload(function () use ($query) {
            $out = fopen('php://output', 'w');

            // BOM UTF-8
            fwrite($out, "\xEF\xBB\xBF");

            fputcsv($out, [
                'employee_id',
                'nama',
                'tanggal',
                'check_in_time',
                'check_out_time',
                'jarak_check_in_m',
                'kemiripan_wajah',
                'liveness_score',
                'antispoof_score',
                'status',
            ]);

            $query->orderByDesc('attendance_records.date')
                ->orderBy('attendance_records.employee_id')
                ->orderBy('attendance_records.id');

            foreach ($query->cursor() as $row) {
                fputcsv($out, [
                    $row->employee_id,
                    $row->employee_name,
                    substr((string) $row->date, 0, 10),
                    $row->check_in_time,
                    $row->check_out_time,
                    $row->check_in_distance_m,
                    $row->check_in_face_similarity,
                    $row->check_in_liveness_score,
                    $row->check_in_antispoof_score,
                    $row->status,
                ]);
            }

            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /**
     * Selesaikan anomali absensi (kompensasi/pembatalan dicatat di resolution_note).
     */
    public function resolveAnomaly(AttendanceAnomaly $anomaly, string $note, Employee $admin): AttendanceAnomaly
    {
        if ($anomaly->status === 'resolved') {
            abort(409, 'Anomali sudah diselesaikan.');
        }

        $anomaly->forceFill([
            'status' => 'resolved',
            'resolution_note' => trim($note),
            'resolved_by' => $admin->employee_id,
            'resolved_at' => now(),
        ])->save();

        $this->audit->log($admin->employee_id, 'anomaly.resolved', 'anomaly:'.$anomaly->id, [
            'attendance_record_id' => $anomaly->attendance_record_id,
            'employee_id' => $anomaly->employee_id,
            'type' => $anomaly->type,
            'resolution_note' => $anomaly->resolution_note,
        ]);

        return $anomaly;
    }

    /**
     * Terapkan filter rentang tanggal, karyawan, dan status pada query Eloquent.
     */
    private function applyFilters(Builder $query, array $filters): Builder
    {
        return $query
            ->whereDate('date', '>=', $filters['from'])
            ->whereDate('date', '<=', $filters['to'])
            ->when($filters['employee_id'] ?? null, fn ($q, string $id) => $q->where('employee_id', $id))
            ->when($filters['status'] ?? null, fn ($q, string $status) => $q->where('status', $status));
    }

    /**
     * Terapkan filter yang sama pada query builder untuk ekspor CSV.
     */
    private function applyQueryFilters(\Illuminate\Database\Query\Builder $query, array $filters): void
    {
        $query->whereDate('attendance_records.date', '>=', $filters['from'])
            ->whereDate('attendance_records.date', '<=', $filters['to'])
            ->when($filters['employee_id'] ?? null, fn ($q, string $id) => $q->where('attendance_records.employee_id', $id))
            ->when($filters['status'] ?? null, fn ($q, string $status) => $q->where('attendance_records.status', $status));
    }
}
