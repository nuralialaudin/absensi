<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Model data 2FA per karyawan (tabel two_factor_auth, PRD 7.8).
 * Secret dienkripsi; kode cadangan disimpan dalam bentuk hash.
 */
class TwoFactorAuth extends Model
{
    protected $table = 'two_factor_auth';

    // Tabel tidak memiliki created_at/updated_at pada PRD
    public $timestamps = false;

    protected $fillable = [
        'employee_id',
        'secret',
        'method',
        'is_active',
        'backup_codes',
        'activated_at',
    ];

    protected $hidden = [
        'secret',
        'backup_codes',
    ];

    protected function casts(): array
    {
        return [
            'secret' => 'encrypted',
            'is_active' => 'boolean',
            'backup_codes' => 'array',
            'activated_at' => 'datetime',
        ];
    }

    public function employee(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'employee_id', 'employee_id');
    }
}
