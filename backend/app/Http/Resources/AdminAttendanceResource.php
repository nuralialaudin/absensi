<?php

namespace App\Http\Resources;

use App\Models\AttendanceRecord;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Baris rekap absensi untuk admin (PRD 4.2.6), menyertakan nama karyawan.
 *
 * @mixin AttendanceRecord
 */
class AdminAttendanceResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'employee_id' => $this->employee_id,
            'employee_name' => $this->employee?->name,
            'date' => $this->date?->toDateString(),
            'check_in_time' => $this->check_in_time?->toIso8601String(),
            'check_out_time' => $this->check_out_time?->toIso8601String(),
            'check_in_lat' => $this->check_in_lat !== null ? (float) $this->check_in_lat : null,
            'check_in_lng' => $this->check_in_lng !== null ? (float) $this->check_in_lng : null,
            'check_in_distance_m' => $this->check_in_distance_m,
            'check_in_face_similarity' => $this->check_in_face_similarity !== null ? (float) $this->check_in_face_similarity : null,
            'check_in_liveness_score' => $this->check_in_liveness_score !== null ? (float) $this->check_in_liveness_score : null,
            'check_in_antispoof_score' => $this->check_in_antispoof_score !== null ? (float) $this->check_in_antispoof_score : null,
            'status' => $this->status,
        ];
    }
}
