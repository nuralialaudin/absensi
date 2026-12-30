<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;
use Tests\Traits\CreatesEmployees;

class ProfileAndSessionTest extends TestCase
{
    use CreatesEmployees, RefreshDatabase;

    public function test_karyawan_dapat_melihat_dan_mengubah_profil(): void
    {
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);

        $this->withToken($token)->getJson('/api/profile')
            ->assertOk()
            ->assertJsonPath('data.email', $employee->email)
            ->assertJsonPath('data.face_registered', false)
            ->assertJsonMissingPath('data.password');

        $this->withToken($token)->putJson('/api/profile', [
            'name' => 'Nama Baru',
            'email' => 'nama.baru@example.com',
            'phone' => '081298765432',
        ])->assertOk()
            ->assertJsonPath('data.name', 'Nama Baru')
            ->assertJsonPath('data.email', 'nama.baru@example.com')
            ->assertJsonPath('data.phone', '081298765432');

        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $employee->employee_id,
            'action' => 'profile.updated',
        ]);

        // Nomor ponsel tidak valid
        $this->withToken($token)->putJson('/api/profile', [
            'phone' => 'abc',
        ])->assertStatus(422);

        // Email sudah dipakai karyawan lain
        $other = $this->makeEmployee();
        $this->withToken($token)->putJson('/api/profile', [
            'email' => $other->email,
        ])->assertStatus(422);

        // Email milik sendiri tetap boleh
        $this->withToken($token)->putJson('/api/profile', [
            'email' => 'nama.baru@example.com',
        ])->assertOk();
    }

    public function test_manajemen_sesi_daftar_dan_akhiri(): void
    {
        $employee = $this->makeEmployee();
        $token1 = $this->loginToken($employee);
        $this->loginToken($employee);

        $list = $this->withToken($token1)->getJson('/api/sessions')->assertOk();
        $this->assertCount(2, $list->json('data'));

        $current = collect($list->json('data'))->firstWhere('is_current', true);
        $this->assertNotNull($current);

        $other = collect($list->json('data'))->firstWhere('is_current', false);

        // Akhiri sesi lain
        $this->withToken($token1)->deleteJson('/api/sessions/'.$other['id'])->assertOk();
        $this->assertCount(1, $this->withToken($token1)->getJson('/api/sessions')->json('data'));

        // Sesi tidak dikenal
        $this->withToken($token1)->deleteJson('/api/sessions/tidak-ada')->assertStatus(404);

        // Akhiri semua sesi (termasuk sesi saat ini)
        $this->withToken($token1)->deleteJson('/api/sessions/all')->assertOk();
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->assertDatabaseCount('sessions', 0);
        $this->withToken($token1)->getJson('/api/profile')->assertStatus(401);
    }

    public function test_admin_dapat_memaksa_logout_sesi_karyawan(): void
    {
        $admin = $this->makeEmployee(['role' => 'admin']);
        $employee = $this->makeEmployee();
        $adminToken = $this->loginToken($admin);
        $employeeToken = $this->loginToken($employee);

        $employeeSession = $this->withToken($employeeToken)->getJson('/api/sessions')->json('data.0.id');

        $this->withToken($adminToken)->deleteJson('/api/sessions/'.$employeeSession)->assertOk();

        $this->withToken($employeeToken)->getJson('/api/profile')->assertStatus(401);
        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $admin->employee_id,
            'action' => 'session.revoked_by_admin',
        ]);

        // Karyawan tidak dapat mengakhiri sesi karyawan lain
        $tokenA = $this->loginToken($this->makeEmployee());
        $tokenB = $this->loginToken($this->makeEmployee());
        $otherB = $this->withToken($tokenB)->getJson('/api/sessions')->json('data.0.id');

        $this->withToken($tokenA)->deleteJson('/api/sessions/'.$otherB)->assertStatus(403);
    }
}
