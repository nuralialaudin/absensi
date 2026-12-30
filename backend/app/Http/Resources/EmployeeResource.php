<?php

namespace App\Http\Resources;

use App\Models\Employee;
use App\Services\TwoFactorService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\Storage;

/**
 * @mixin Employee
 */
class EmployeeResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $twoFactor = app(TwoFactorService::class);

        return [
            'id' => $this->id,
            'employee_id' => $this->employee_id,
            'name' => $this->name,
            'email' => $this->email,
            'phone' => $this->phone,
            'profile_photo_url' => $this->profile_photo_path
                ? Storage::disk('public')->url($this->profile_photo_path)
                : null,
            'role' => $this->role,
            'is_active' => (bool) $this->is_active,
            'two_factor_active' => $twoFactor->isActive($this->resource),
            'two_factor_required' => $twoFactor->isRequiredFor($this->resource),
            // Status pendaftaran wajah untuk pengarahan setelah login/aktivasi (PRD 6.1, 6.7)
            'face_registered' => $this->relationLoaded('faceEnrollment')
                ? $this->faceEnrollment !== null
                : $this->faceEnrollment()->exists(),
            'reenroll_required' => $this->reenroll_requested_at !== null,
            'invitation_pending' => $this->invitation_token !== null,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
