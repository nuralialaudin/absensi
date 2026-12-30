<?php

namespace App\Http\Controllers;

use App\Http\Resources\LocationResource;
use App\Services\LocationService;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * Endpoint lokasi aktif untuk karyawan (PRD Bagian 8): GET /api/locations/active.
 */
class LocationController extends Controller
{
    public function __construct(private readonly LocationService $locations) {}

    /** GET /api/locations/active */
    public function active(): AnonymousResourceCollection
    {
        return LocationResource::collection($this->locations->active());
    }
}
