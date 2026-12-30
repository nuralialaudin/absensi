<?php

namespace App\Services;

use App\Models\Employee;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Validation\ValidationException;

/**
 * Layanan pemantauan status pendaftaran wajah karyawan (PRD 4.2.4, 4.2.5).
 */
class FaceStatusService
{
    public function __construct(private readonly AuditService $audit) {}

    /**
     * Daftar karyawan beserta status pendaftaran wajahnya.
     * Filter: search (nama/employee_id/email), status (registered|not_registered), role, per_page.
     */
    public function list(array $filters = []): LengthAwarePaginator
    {
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 15)));

        return Employee::query()
            ->with('faceEnrollment')
            ->when($filters['search'] ?? null, function ($query, string $search) {
                $term = '%'.strtolower($search).'%';
                $query->where(function ($q) use ($term) {
                    $q->where('name', 'like', $term)
                        ->orWhere('email', 'like', $term)
                        ->orWhere('employee_id', 'like', $term);
                });
            })
            ->when($filters['role'] ?? null, fn ($q, string $role) => $q->where('role', $role))
            ->when(($filters['status'] ?? null) === 'registered', fn ($q) => $q->whereHas('faceEnrollment'))
            ->when(($filters['status'] ?? null) === 'not_registered', fn ($q) => $q->whereDoesntHave('faceEnrollment'))
            ->orderBy('name')
            ->paginate($perPage)
            ->withQueryString();
    }

    /**
     * Tandai karyawan untuk mendaftar ulang wajah (PRD 4.2.5).
     * Template lama tetap dipakai sampai karyawan menyelesaikan pendaftaran ulang.
     */
    public function requestReenroll(Employee $employee, Employee $admin): Employee
    {
        if (! $employee->faceEnrollment()->exists()) {
            throw ValidationException::withMessages([
                'employee' => 'Karyawan belum mendaftarkan wajah. Pendaftaran ulang tidak diperlukan.',
            ]);
        }

        $employee->forceFill(['reenroll_requested_at' => now()])->save();

        $this->audit->log($admin->employee_id, 'face.reenroll_requested', $employee->employee_id);

        return $employee->load('faceEnrollment');
    }
}
