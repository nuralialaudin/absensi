<?php

namespace Tests\Feature\Auth;

use App\Models\EmployeeSession;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;
use Tests\Traits\CreatesEmployees;

class AuthenticationTest extends TestCase
{
    use CreatesEmployees, RefreshDatabase;

    public function test_login_sukses_mengembalikan_token_dan_mencatat_sesi(): void
    {
        $employee = $this->makeEmployee();

        $response = $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'rahasia123',
        ]);

        $response->assertOk()
            ->assertJsonPath('two_factor_required', false)
            ->assertJsonPath('employee.employee_id', $employee->employee_id)
            ->assertJsonStructure(['token', 'token_type', 'employee' => ['id', 'employee_id', 'name', 'email', 'role']]);

        $this->assertNotEmpty($response->json('token'));
        $this->assertDatabaseHas('sessions', ['employee_id' => $employee->employee_id]);
        $this->assertDatabaseCount('personal_access_tokens', 1);
        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $employee->employee_id,
            'action' => 'auth.login',
        ]);

        // Token dipakai untuk mengakses profil
        $this->withToken((string) $response->json('token'))
            ->getJson('/api/profile')
            ->assertOk()
            ->assertJsonPath('data.employee_id', $employee->employee_id);

        // Waktu aktivitas sesi diperbarui middleware session.activity
        $this->assertNotNull(EmployeeSession::first()->last_activity);
    }

    public function test_login_gagal_dan_akun_terkunci_setelah_5_kali(): void
    {
        $employee = $this->makeEmployee();

        for ($i = 1; $i <= 4; $i++) {
            $this->postJson('/api/auth/login', [
                'email' => $employee->email,
                'password' => 'salah123',
            ])->assertStatus(401)->assertJsonPath('message', 'Email atau kata sandi salah.');
        }

        $this->assertSame(4, $employee->fresh()->failed_login_attempts);

        // Percobaan ke-5 mengunci akun
        $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'salah123',
        ])->assertStatus(423);

        $this->assertNotNull($employee->fresh()->locked_until);

        // Kata sandi benar pun tetap ditolak selama terkunci
        $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'rahasia123',
        ])->assertStatus(423);

        // Setelah 15 menit, login berhasil lagi
        $this->travel(16)->minutes();

        $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'rahasia123',
        ])->assertOk();

        $this->assertSame(0, $employee->fresh()->failed_login_attempts);
        $this->assertNull($employee->fresh()->locked_until);
    }

    public function test_login_email_tidak_terdaftar_mengembalikan_pesan_sama(): void
    {
        $this->postJson('/api/auth/login', [
            'email' => 'tidakada@example.com',
            'password' => 'rahasia123',
        ])->assertStatus(401)->assertJsonPath('message', 'Email atau kata sandi salah.');
    }

    public function test_karyawan_nonaktif_tidak_dapat_login(): void
    {
        $employee = $this->makeEmployee(['is_active' => false]);

        $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'rahasia123',
        ])->assertStatus(403);
    }

    public function test_logout_mencabut_token_dan_sesi(): void
    {
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);

        $this->withToken($token)->postJson('/api/auth/logout')->assertOk();

        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->assertDatabaseCount('sessions', 0);

        $this->withToken($token)->getJson('/api/profile')->assertStatus(401);
    }

    public function test_ganti_password_validasi_dan_mencabut_sesi_lain(): void
    {
        $employee = $this->makeEmployee();
        $token1 = $this->loginToken($employee);
        $token2 = $this->loginToken($employee);

        // Kata sandi lama salah
        $this->withToken($token1)->postJson('/api/auth/change-password', [
            'current_password' => 'salah123',
            'new_password' => 'barubaru123',
            'new_password_confirmation' => 'barubaru123',
        ])->assertStatus(422);

        // Kata sandi baru tanpa angka ditolak (PRD: huruf + angka)
        $this->withToken($token1)->postJson('/api/auth/change-password', [
            'current_password' => 'rahasia123',
            'new_password' => 'hanyahuruf',
            'new_password_confirmation' => 'hanyahuruf',
        ])->assertStatus(422);

        // Konfirmasi tidak cocok
        $this->withToken($token1)->postJson('/api/auth/change-password', [
            'current_password' => 'rahasia123',
            'new_password' => 'barubaru123',
            'new_password_confirmation' => 'barubaru124',
        ])->assertStatus(422);

        // Sukses
        $this->withToken($token1)->postJson('/api/auth/change-password', [
            'current_password' => 'rahasia123',
            'new_password' => 'barubaru123',
            'new_password_confirmation' => 'barubaru123',
        ])->assertOk();

        // Sesi saat ini tetap aktif, sesi lain dicabut
        $this->withToken($token1)->getJson('/api/profile')->assertOk();
        $this->withToken($token2)->getJson('/api/profile')->assertStatus(401);

        $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'rahasia123',
        ])->assertStatus(401);

        $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'barubaru123',
        ])->assertOk();
    }

    public function test_karyawan_dinonaktifkan_tidak_dapat_memakai_token_lama(): void
    {
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);

        $employee->forceFill(['is_active' => false])->save();

        $this->withToken($token)->getJson('/api/profile')->assertStatus(403);
    }
}
