<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\StoreLocationRequest;
use App\Http\Requests\Admin\UpdateLocationRequest;
use App\Http\Resources\LocationResource;
use App\Models\Location;
use App\Services\LocationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * Manajemen lokasi / geofence oleh admin (PRD Bagian 8): /api/admin/locations.
 */
class LocationController extends Controller
{
    public function __construct(private readonly LocationService $locations) {}

    /** GET /api/admin/locations */
    public function index(Request $request): AnonymousResourceCollection
    {
        $locations = $this->locations->list($request->only(['search', 'status', 'per_page']));

        return LocationResource::collection($locations);
    }

    /** POST /api/admin/locations */
    public function store(StoreLocationRequest $request): JsonResponse
    {
        $location = $this->locations->create($request->validated(), $request->user());

        return (new LocationResource($location))
            ->additional(['message' => 'Lokasi berhasil ditambahkan.'])
            ->response()
            ->setStatusCode(201);
    }

    /** GET /api/admin/locations/{location} */
    public function show(Location $location): LocationResource
    {
        return new LocationResource($location);
    }

    /** PUT /api/admin/locations/{location} */
    public function update(UpdateLocationRequest $request, Location $location): LocationResource
    {
        $location = $this->locations->update($location, $request->validated(), $request->user());

        return (new LocationResource($location))
            ->additional(['message' => 'Lokasi berhasil diperbarui.']);
    }

    /** DELETE /api/admin/locations/{location} */
    public function destroy(Request $request, Location $location): JsonResponse
    {
        $this->locations->delete($location, $request->user());

        return response()->json(['message' => 'Lokasi berhasil dihapus.']);
    }
}
