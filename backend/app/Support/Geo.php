<?php

namespace App\Support;

/**
 * Perhitungan geografis sederhana untuk verifikasi geofence (PRD 6.8).
 */
class Geo
{
    // Radius rata-rata bumi dalam meter
    private const EARTH_RADIUS_M = 6371000.0;

    /**
     * Jarak dua titik koordinat dalam meter (rumus Haversine).
     */
    public static function distanceMeters(float $lat1, float $lng1, float $lat2, float $lng2): float
    {
        $deltaLat = deg2rad($lat2 - $lat1);
        $deltaLng = deg2rad($lng2 - $lng1);

        $a = sin($deltaLat / 2) ** 2
            + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($deltaLng / 2) ** 2;

        $c = 2 * atan2(sqrt($a), sqrt(max(0.0, 1 - $a)));

        return self::EARTH_RADIUS_M * $c;
    }
}
