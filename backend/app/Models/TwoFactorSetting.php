<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Model kebijakan 2FA global (tabel two_factor_settings, PRD 7.9).
 * Tabel ini hanya berisi satu baris pengaturan.
 */
class TwoFactorSetting extends Model
{
    // Tabel tidak memiliki created_at/updated_at pada PRD
    public $timestamps = false;

    protected $fillable = [
        'mode',
        'method',
        'otp_expiry_seconds',
    ];

    protected function casts(): array
    {
        return [
            'otp_expiry_seconds' => 'integer',
        ];
    }
}
