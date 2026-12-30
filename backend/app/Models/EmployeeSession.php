<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Model sesi aktif karyawan (tabel sessions, PRD 7.6).
 * Nama tabel "sessions" mengikuti PRD dan tidak dipakai untuk sesi HTTP Laravel.
 */
class EmployeeSession extends Model
{
    protected $table = 'sessions';

    // Primary key string, bukan auto-increment
    protected $primaryKey = 'id';
    public $incrementing = false;
    protected $keyType = 'string';

    // Tabel hanya memiliki created_at (tanpa updated_at)
    public const UPDATED_AT = null;

    protected $fillable = [
        'id',
        'employee_id',
        'ip_address',
        'user_agent',
        'last_activity',
    ];

    protected function casts(): array
    {
        return [
            'last_activity' => 'datetime',
            'created_at' => 'datetime',
        ];
    }

    public function employee(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'employee_id', 'employee_id');
    }
}
