<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\EmployeeSession;
use Illuminate\Database\Eloquent\Collection;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Layanan manajemen sesi aktif karyawan (PRD 6.6).
 * Satu sesi = satu token Sanctum; ID sesi sama dengan ID token.
 */
class SessionService
{
    public function __construct(private readonly AuditService $audit) {}

    public function listFor(Employee $employee): Collection
    {
        return EmployeeSession::query()
            ->where('employee_id', $employee->employee_id)
            ->orderByDesc('last_activity')
            ->get();
    }

    /**
     * Akhiri satu sesi. Pemilik sesi atau admin boleh mengakhiri.
     */
    public function revoke(Employee $actor, string $sessionId): void
    {
        $session = EmployeeSession::query()->find($sessionId);

        if ($session === null) {
            abort(404, 'Sesi tidak ditemukan.');
        }

        if ($session->employee_id !== $actor->employee_id && ! $actor->isAdmin()) {
            abort(403, 'Anda tidak dapat mengakhiri sesi ini.');
        }

        $this->deleteSessionAndToken($session);

        $action = $session->employee_id === $actor->employee_id
            ? 'session.revoked'
            : 'session.revoked_by_admin';

        $this->audit->log($actor->employee_id, $action, $session->employee_id, [
            'session_id' => $sessionId,
        ]);
    }

    /**
     * Akhiri semua sesi milik karyawan (logout semua perangkat), termasuk sesi saat ini.
     */
    public function revokeAll(Employee $employee): void
    {
        PersonalAccessToken::query()
            ->where('tokenable_type', Employee::class)
            ->where('tokenable_id', $employee->getKey())
            ->delete();

        EmployeeSession::query()->where('employee_id', $employee->employee_id)->delete();

        $this->audit->log($employee->employee_id, 'session.revoked_all', $employee->employee_id);
    }

    private function deleteSessionAndToken(EmployeeSession $session): void
    {
        PersonalAccessToken::query()->whereKey($session->id)->delete();
        $session->delete();
    }
}
