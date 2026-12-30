<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Model log penarikan data oleh HRIS (tabel hris_pull_logs, PRD 7.5).
 */
class HrisPullLog extends Model
{
    // Tabel tidak memiliki created_at/updated_at pada PRD
    public $timestamps = false;

    protected $fillable = [
        'pulled_at',
        'since',
        'until',
        'record_count',
        'source_ip',
    ];

    protected function casts(): array
    {
        return [
            'pulled_at' => 'datetime',
            'since' => 'datetime',
            'until' => 'datetime',
            'record_count' => 'integer',
        ];
    }
}
