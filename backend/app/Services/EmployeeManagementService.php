<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\EmployeeSession;
use App\Notifications\EmployeeInvitationNotification;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Layanan manajemen karyawan oleh admin (PRD 4.2.2, 6.1).
 * Menambah karyawan, edit, nonaktifkan (hapus = nonaktifkan), kirim ulang undangan.
 */
class EmployeeManagementService
{
    public function __construct(private readonly AuditService $audit) {}

    /**
     * Daftar karyawan dengan pencarian opsional dan pagination.
     */
    public function list(array $filters = []): LengthAwarePaginator
    {
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 15)));

        return Employee::query()
            // Hanya muat kolom ringkas; embedding tidak perlu didekripsi untuk daftar
            ->with(['faceEnrollment' => fn ($q) => $q->select('id', 'employee_id')])
            ->when($filters['search'] ?? null, function ($query, string $search) {
                $term = '%'.strtolower($search).'%';
                $query->where(function ($q) use ($term) {
                    $q->where('name', 'like', $term)
                        ->orWhere('email', 'like', $term)
                        ->orWhere('employee_id', 'like', $term);
                });
            })
            ->when($filters['role'] ?? null, fn ($q, string $role) => $q->where('role', $role))
            ->when(isset($filters['status']) && $filters['status'] !== '', fn ($q) => $q->where('is_active', $filters['status'] === 'active'))
            ->orderBy('name')
            ->paginate($perPage)
            ->withQueryString();
    }

    /**
     * Tambah karyawan baru. Akun belum aktif sampai undangan diaktivasi.
     */
    public function create(array $data, Employee $admin): Employee
    {
        // Jika admin mengisi kata sandi, akun langsung aktif tanpa undangan email.
        // Ini cadangan bila email undangan tidak masuk (PRD 6.1).
        $password = isset($data['password']) && trim((string) $data['password']) !== ''
            ? (string) $data['password']
            : null;
        $hasPassword = $password !== null;

        $plainToken = $hasPassword ? null : Str::random(64);

        $employee = DB::transaction(function () use ($data, $plainToken, $password, $hasPassword) {
            return Employee::create([
                'employee_id' => trim((string) $data['employee_id']),
                'name' => $data['name'],
                'email' => strtolower(trim((string) $data['email'])),
                'phone' => $data['phone'] ?? null,
                'password' => $password,
                'role' => $data['role'],
                'is_active' => $hasPassword,
                'invitation_token' => $hasPassword ? null : hash('sha256', (string) $plainToken),
                'invitation_expires_at' => $hasPassword
                    ? null
                    : now()->addDays((int) config('attendance.invitation_expiry_days', 7)),
            ]);
        });

        if (! $hasPassword) {
            $employee->notify(new EmployeeInvitationNotification((string) $plainToken, $employee->email));
        }

        $this->audit->log($admin->employee_id, 'employee.created', $employee->employee_id, [
            'role' => $employee->role,
            'invitation_sent' => ! $hasPassword,
            'password_set_by_admin' => $hasPassword,
        ]);

        return $employee;
    }

    /**
     * Edit data karyawan: nama, email, ponsel, role, status aktif.
     * ID karyawan (employee_id) tidak dapat diubah karena dipakai sebagai kunci relasi.
     */
    public function update(Employee $employee, array $data, Employee $admin): Employee
    {
        $changed = [];

        foreach (['name', 'phone'] as $field) {
            if (array_key_exists($field, $data) && $data[$field] !== $employee->{$field}) {
                $employee->{$field} = $data[$field];
                $changed[] = $field;
            }
        }

        if (array_key_exists('email', $data)) {
            $email = strtolower(trim((string) $data['email']));
            if ($email !== $employee->email) {
                $employee->email = $email;
                $changed[] = 'email';
            }
        }

        if (array_key_exists('role', $data) && $data['role'] !== $employee->role) {
            if ($employee->is($admin) && $data['role'] !== 'admin') {
                throw ValidationException::withMessages([
                    'role' => 'Anda tidak dapat menurunkan role akun sendiri.',
                ]);
            }

            $employee->role = $data['role'];
            $changed[] = 'role';
        }

        $deactivatedNow = false;

        if (array_key_exists('is_active', $data) && (bool) $data['is_active'] !== (bool) $employee->is_active) {
            if (! $data['is_active'] && $employee->is($admin)) {
                throw ValidationException::withMessages([
                    'is_active' => 'Anda tidak dapat menonaktifkan akun sendiri.',
                ]);
            }

            $employee->is_active = (bool) $data['is_active'];
            $changed[] = 'is_active';
            $deactivatedNow = ! $data['is_active'];
        }

        $employee->save();

        if ($deactivatedNow) {
            $this->revokeAllAccess($employee);
            $this->audit->log($admin->employee_id, 'employee.deactivated', $employee->employee_id, [
                'via' => 'update',
            ]);
        }

        $this->audit->log($admin->employee_id, 'employee.updated', $employee->employee_id, [
            'changed_fields' => $changed,
        ]);

        return $employee;
    }

    /**
     * Hapus karyawan = nonaktifkan akun dan cabut semua token/sesi (keputusan Tahap 1).
     */
    public function deactivate(Employee $employee, Employee $admin): void
    {
        if ($employee->is($admin)) {
            throw ValidationException::withMessages([
                'employee' => 'Anda tidak dapat menonaktifkan akun sendiri.',
            ]);
        }

        $employee->forceFill(['is_active' => false])->save();

        $this->revokeAllAccess($employee);

        $this->audit->log($admin->employee_id, 'employee.deactivated', $employee->employee_id, [
            'via' => 'delete',
        ]);
    }

    /**
     * Kirim ulang undangan aktivasi. Hanya untuk akun yang belum aktivasi.
     */
    public function resendInvitation(Employee $employee, Employee $admin): void
    {
        if ($employee->invitation_token === null) {
            throw ValidationException::withMessages([
                'employee' => 'Karyawan sudah aktif. Undangan tidak diperlukan.',
            ]);
        }

        $plainToken = Str::random(64);

        $employee->forceFill([
            'invitation_token' => hash('sha256', $plainToken),
            'invitation_expires_at' => now()->addDays((int) config('attendance.invitation_expiry_days', 7)),
        ])->save();

        $employee->notify(new EmployeeInvitationNotification($plainToken, $employee->email));

        $this->audit->log($admin->employee_id, 'employee.invitation_resent', $employee->employee_id);
    }

    /**
     * Cabut semua token Sanctum dan catatan sesi milik karyawan.
     */
    private function revokeAllAccess(Employee $employee): void
    {
        PersonalAccessToken::query()
            ->where('tokenable_type', Employee::class)
            ->where('tokenable_id', $employee->getKey())
            ->delete();

        EmployeeSession::query()->where('employee_id', $employee->employee_id)->delete();
    }
}
