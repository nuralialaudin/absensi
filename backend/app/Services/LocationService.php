<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\Location;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Collection;

/**
 * Layanan manajemen lokasi / geofence (PRD 4.2.3, 7.3).
 */
class LocationService
{
    public function __construct(private readonly AuditService $audit) {}

    public function list(array $filters = []): LengthAwarePaginator
    {
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 15)));

        return Location::query()
            ->when($filters['search'] ?? null, fn ($q, string $search) => $q->where('name', 'like', '%'.$search.'%'))
            ->when($filters['status'] ?? null, fn ($q, string $status) => $q->where('status', $status))
            ->orderBy('name')
            ->paginate($perPage)
            ->withQueryString();
    }

    /**
     * Lokasi aktif untuk karyawan (dipakai saat check-in/check-out).
     */
    public function active(): Collection
    {
        return Location::query()
            ->where('status', 'active')
            ->orderBy('name')
            ->get();
    }

    public function create(array $data, Employee $admin): Location
    {
        $location = Location::create([
            'name' => $data['name'],
            'latitude' => $data['latitude'],
            'longitude' => $data['longitude'],
            'radius_m' => $data['radius_m'],
            'status' => $data['status'] ?? 'active',
        ]);

        $this->audit->log($admin->employee_id, 'location.created', 'location:'.$location->id, $location->only([
            'name', 'latitude', 'longitude', 'radius_m', 'status',
        ]));

        return $location;
    }

    public function update(Location $location, array $data, Employee $admin): Location
    {
        $location->fill(array_intersect_key($data, array_flip([
            'name', 'latitude', 'longitude', 'radius_m', 'status',
        ])))->save();

        $this->audit->log($admin->employee_id, 'location.updated', 'location:'.$location->id, [
            'changed_fields' => array_keys($data),
        ]);

        return $location;
    }

    public function delete(Location $location, Employee $admin): void
    {
        $locationId = $location->id;
        $name = $location->name;

        $location->delete();

        $this->audit->log($admin->employee_id, 'location.deleted', 'location:'.$locationId, [
            'name' => $name,
        ]);
    }
}
