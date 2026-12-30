<?php

namespace App\Services;

use App\Models\Employee;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/**
 * Layanan edit profil karyawan: nama, email, nomor ponsel, foto profil (PRD 6.5).
 */
class ProfileService
{
    public function __construct(private readonly AuditService $audit) {}

    public function update(Employee $employee, array $data): Employee
    {
        $changes = [];

        foreach (['name', 'email', 'phone'] as $field) {
            if (array_key_exists($field, $data)) {
                $employee->{$field} = $field === 'email'
                    ? strtolower(trim((string) $data[$field]))
                    : $data[$field];
                $changes[] = $field;
            }
        }

        if (($data['photo'] ?? null) instanceof UploadedFile) {
            $newPath = $data['photo']->store('profile_photos', 'public');

            if ($employee->profile_photo_path) {
                Storage::disk('public')->delete($employee->profile_photo_path);
            }

            $employee->profile_photo_path = $newPath;
            $changes[] = 'profile_photo';
        }

        $employee->save();

        $this->audit->log($employee->employee_id, 'profile.updated', $employee->employee_id, [
            'changed_fields' => $changes,
        ]);

        return $employee;
    }
}
