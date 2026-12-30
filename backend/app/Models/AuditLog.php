<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Model audit log aktivitas (tabel audit_logs, PRD 7.7).
 */
class AuditLog extends Model
{
    // Tabel hanya memiliki created_at (tanpa updated_at)
    public const UPDATED_AT = null;

    protected $fillable = [
        'employee_id',
        'action',
        'target',
        'metadata',
        'ip_address',
    ];

    protected function casts(): array
    {
        return [
            'metadata' => 'array',
            'created_at' => 'datetime',
        ];
    }

    public function employee(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'employee_id', 'employee_id');
    }
}
