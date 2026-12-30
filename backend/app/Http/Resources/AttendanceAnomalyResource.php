<?php

namespace App\Http\Resources;

use App\Models\AttendanceAnomaly;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Anomali absensi untuk admin (PRD 4.2.8).
 *
 * @mixin AttendanceAnomaly
 */
class AttendanceAnomalyResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'attendance_record_id' => $this->attendance_record_id,
            'employee_id' => $this->employee_id,
            'type' => $this->type,
            'description' => $this->description,
            'status' => $this->status,
            'resolution_note' => $this->resolution_note,
            'resolved_by' => $this->resolved_by,
            'resolved_at' => $this->resolved_at?->toIso8601String(),
        ];
    }
}
