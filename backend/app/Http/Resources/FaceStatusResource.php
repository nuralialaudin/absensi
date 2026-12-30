<?php

namespace App\Http\Resources;

use App\Models\Employee;
use App\Models\FaceEnrollment;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Status pendaftaran wajah karyawan untuk admin (PRD 4.2.4).
 *
 * @mixin Employee
 */
class FaceStatusResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var FaceEnrollment|null $enrollment */
        $enrollment = $this->relationLoaded('faceEnrollment') ? $this->faceEnrollment : null;

        return [
            'id' => $this->id,
            'employee_id' => $this->employee_id,
            'name' => $this->name,
            'email' => $this->email,
            'role' => $this->role,
            'is_active' => (bool) $this->is_active,
            'face_registered' => $enrollment !== null,
            'face_enrolled_at' => $enrollment?->enrolled_at?->toIso8601String(),
            'face_model_version' => $enrollment?->model_version,
            'reenroll_required' => $this->reenroll_requested_at !== null,
            'reenroll_requested_at' => $this->reenroll_requested_at?->toIso8601String(),
        ];
    }
}
