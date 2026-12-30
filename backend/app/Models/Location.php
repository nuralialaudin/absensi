<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Model lokasi kerja / geofence (tabel locations, PRD 7.3).
 */
class Location extends Model
{
    // Tabel tidak memiliki created_at/updated_at pada PRD
    public $timestamps = false;

    protected $fillable = [
        'name',
        'latitude',
        'longitude',
        'radius_m',
        'status',
    ];

    protected function casts(): array
    {
        return [
            'latitude' => 'decimal:7',
            'longitude' => 'decimal:7',
            'radius_m' => 'integer',
        ];
    }
}
