<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Model catatan absensi harian (tabel attendance_records, PRD 7.4).
 */
class AttendanceRecord extends Model
{
    // Tabel tidak memiliki created_at/updated_at pada PRD
    public $timestamps = false;

    protected $fillable = [
        'employee_id',
        'date',
        'check_in_time',
        'check_out_time',
        'check_in_lat',
        'check_in_lng',
        'check_in_distance_m',
        'check_in_face_similarity',
        'check_in_liveness_score',
        'check_in_antispoof_score',
        'status',
    ];

    protected function casts(): array
    {
        return [
            'date' => 'date',
            'check_in_time' => 'datetime',
            'check_out_time' => 'datetime',
            'check_in_lat' => 'decimal:7',
            'check_in_lng' => 'decimal:7',
            'check_in_distance_m' => 'integer',
            'check_in_face_similarity' => 'decimal:4',
            'check_in_liveness_score' => 'decimal:4',
            'check_in_antispoof_score' => 'decimal:4',
        ];
    }

    public function employee(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'employee_id', 'employee_id');
    }

    public function anomalies(): HasMany
    {
        return $this->hasMany(AttendanceAnomaly::class, 'attendance_record_id');
    }
}
