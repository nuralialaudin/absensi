<?php

namespace Tests\Feature\Admin;

use App\Models\Location;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;
use Tests\Traits\CreatesEmployees;

class LocationManagementTest extends TestCase
{
    use CreatesEmployees, RefreshDatabase;

    public function test_admin_dapat_menambah_dan_melihat_lokasi(): void
    {
        $admin = $this->makeEmployee(['role' => 'admin']);
        $token = $this->loginToken($admin);

        $response = $this->withToken($token)->postJson('/api/admin/locations', [
            'name' => 'Kantor Pusat',
            'latitude' => -6.2088,
            'longitude' => 106.8456,
            'radius_m' => 100,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'Kantor Pusat')
            ->assertJsonPath('data.status', 'active')
            ->assertJsonPath('data.radius_m', 100);

        $location = Location::firstOrFail();
        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $admin->employee_id,
            'action' => 'location.created',
            'target' => 'location:'.$location->id,
        ]);

        $this->withToken($token)->getJson('/api/admin/locations')
            ->assertOk()
            ->assertJsonPath('meta.total', 1);

        $this->withToken($token)->getJson('/api/admin/locations/'.$location->id)
            ->assertOk()
            ->assertJsonPath('data.name', 'Kantor Pusat');
    }

    public function test_validasi_lokasi(): void
    {
        $admin = $this->makeEmployee(['role' => 'admin']);
        $token = $this->loginToken($admin);

        $this->withToken($token)->postJson('/api/admin/locations', [
            'name' => '',
            'latitude' => 95,
            'longitude' => -200,
            'radius_m' => 0,
            'status' => 'hapus',
        ])->assertStatus(422)->assertJsonValidationErrors(['name', 'latitude', 'longitude', 'radius_m', 'status']);

        $this->withToken($token)->postJson('/api/admin/locations', [
            'name' => 'Radius Bukan Angka',
            'latitude' => -6.2,
            'longitude' => 106.8,
            'radius_m' => 'seratus',
        ])->assertStatus(422)->assertJsonValidationErrors(['radius_m']);
    }

    public function test_admin_dapat_mengubah_dan_menghapus_lokasi(): void
    {
        $admin = $this->makeEmployee(['role' => 'admin']);
        $token = $this->loginToken($admin);
        $location = Location::create([
            'name' => 'Cabang Lama',
            'latitude' => -6.2088,
            'longitude' => 106.8456,
            'radius_m' => 50,
            'status' => 'active',
        ]);

        $this->withToken($token)->putJson('/api/admin/locations/'.$location->id, [
            'name' => 'Cabang Baru',
            'radius_m' => 150,
            'status' => 'inactive',
        ])->assertOk()
            ->assertJsonPath('data.name', 'Cabang Baru')
            ->assertJsonPath('data.radius_m', 150)
            ->assertJsonPath('data.status', 'inactive');

        // Update dengan latitude tidak valid
        $this->withToken($token)->putJson('/api/admin/locations/'.$location->id, [
            'latitude' => 91,
        ])->assertStatus(422);

        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $admin->employee_id,
            'action' => 'location.updated',
            'target' => 'location:'.$location->id,
        ]);

        $this->withToken($token)->deleteJson('/api/admin/locations/'.$location->id)->assertOk();
        $this->assertDatabaseCount('locations', 0);
        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $admin->employee_id,
            'action' => 'location.deleted',
            'target' => 'location:'.$location->id,
        ]);
    }

    public function test_karyawan_hanya_melihat_lokasi_aktif_dan_tidak_dapat_akses_admin(): void
    {
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);

        Location::create(['name' => 'Aktif', 'latitude' => -6.2, 'longitude' => 106.8, 'radius_m' => 100, 'status' => 'active']);
        Location::create(['name' => 'Nonaktif', 'latitude' => -6.2, 'longitude' => 106.8, 'radius_m' => 100, 'status' => 'inactive']);

        $this->withToken($token)->getJson('/api/locations/active')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.name', 'Aktif');

        // Tanpa token ditolak
        $this->flushHeaders()->getJson('/api/locations/active')->assertStatus(401);

        // Endpoint admin ditolak untuk karyawan
        $this->withToken($token)->getJson('/api/admin/locations')->assertStatus(403);
        $this->withToken($token)->postJson('/api/admin/locations', [])->assertStatus(403);
    }

    public function test_admin_dapat_memfilter_lokasi_berdasarkan_status(): void
    {
        $admin = $this->makeEmployee(['role' => 'admin']);
        $token = $this->loginToken($admin);

        Location::create(['name' => 'Lokasi A', 'latitude' => -6.2, 'longitude' => 106.8, 'radius_m' => 100, 'status' => 'active']);
        Location::create(['name' => 'Lokasi B', 'latitude' => -6.3, 'longitude' => 106.9, 'radius_m' => 100, 'status' => 'inactive']);

        $this->withToken($token)->getJson('/api/admin/locations?status=inactive')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.name', 'Lokasi B');
    }
}
