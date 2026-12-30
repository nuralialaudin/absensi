<?php

namespace Tests\Feature\Auth;

use App\Models\TwoFactorSetting;
use App\Models\TwoFactorAuth;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;
use Tests\Traits\CreatesEmployees;

class TwoFactorTest extends TestCase
{
    use CreatesEmployees, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
    }

    private function setPolicy(string $mode = 'optional', string $method = 'totp'): void
    {
        TwoFactorSetting::updateOrCreate(['id' => 1], [
            'mode' => $mode,
            'method' => $method,
            'otp_expiry_seconds' => 30,
        ]);
    }

    /** Aktifkan 2FA untuk karyawan dan kembalikan backup codes. */
    private function activateTwoFactor(string $token): array
    {
        $enable = $this->withToken($token)->postJson('/api/2fa/enable')->assertOk();
        $secret = (string) $enable->json('data.secret');

        $verify = $this->withToken($token)->postJson('/api/2fa/verify', [
            'code' => (new Google2FA)->getCurrentOtp($secret),
        ])->assertOk();

        return [(string) $enable->json('data.secret'), $verify->json('backup_codes')];
    }

    public function test_aktivasi_2fa_menghasilkan_qr_dan_8_kode_cadangan(): void
    {
        $this->setPolicy('optional');
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);

        $enable = $this->withToken($token)->postJson('/api/2fa/enable')->assertOk();
        $enable->assertJsonStructure(['data' => ['secret', 'otpauth_url', 'qr_code']]);

        $secret = (string) $enable->json('data.secret');
        $this->assertStringStartsWith('data:image/svg+xml;base64,', (string) $enable->json('data.qr_code'));
        $this->assertStringContainsString('otpauth://totp/', (string) $enable->json('data.otpauth_url'));

        // Belum aktif sebelum kode diverifikasi
        $this->assertFalse(TwoFactorAuth::first()->is_active);

        // Kode salah ditolak
        $this->withToken($token)->postJson('/api/2fa/verify', ['code' => '000000'])->assertStatus(422);

        $verify = $this->withToken($token)->postJson('/api/2fa/verify', [
            'code' => (new Google2FA)->getCurrentOtp($secret),
        ])->assertOk();

        $this->assertCount(8, $verify->json('backup_codes'));
        $this->assertTrue(TwoFactorAuth::first()->is_active);
        $this->assertNotNull(TwoFactorAuth::first()->activated_at);
        $this->assertDatabaseHas('audit_logs', ['action' => '2fa.enabled']);

        // Secret tersimpan terenkripsi di database
        $rawSecret = \Illuminate\Support\Facades\DB::table('two_factor_auth')->value('secret');
        $this->assertNotSame($secret, $rawSecret);
    }

    public function test_login_meminta_kode_2fa_lalu_verifikasi_totp(): void
    {
        $this->setPolicy('optional');
        $employee = $this->makeEmployee();
        [$secret] = $this->activateTwoFactor($this->loginToken($employee));

        $login = $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'rahasia123',
        ])->assertOk()
            ->assertJsonPath('two_factor_required', true)
            ->assertJsonMissingPath('token');

        $challenge = (string) $login->json('challenge_token');
        $this->assertNotEmpty($challenge);

        // Kode salah
        $this->postJson('/api/2fa/verify', [
            'challenge_token' => $challenge,
            'code' => '000000',
        ])->assertStatus(422);

        // Kode benar
        $this->postJson('/api/2fa/verify', [
            'challenge_token' => $challenge,
            'code' => (new Google2FA)->getCurrentOtp($secret),
        ])->assertOk()
            ->assertJsonPath('two_factor_required', false)
            ->assertJsonStructure(['token', 'employee']);
    }

    public function test_kode_cadangan_hanya_dapat_dipakai_sekali(): void
    {
        $this->setPolicy('optional');
        $employee = $this->makeEmployee();
        [$secret, $backupCodes] = $this->activateTwoFactor($this->loginToken($employee));
        $backup = $backupCodes[0];

        $challenge1 = $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'rahasia123',
        ])->json('challenge_token');

        $this->postJson('/api/2fa/verify', [
            'challenge_token' => $challenge1,
            'code' => $backup,
        ])->assertOk();

        $challenge2 = $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'rahasia123',
        ])->json('challenge_token');

        // Kode cadangan yang sama ditolak
        $this->postJson('/api/2fa/verify', [
            'challenge_token' => $challenge2,
            'code' => $backup,
        ])->assertStatus(422);

        // Kode cadangan lain masih berlaku
        $this->postJson('/api/2fa/verify', [
            'challenge_token' => $challenge2,
            'code' => $backupCodes[1],
        ])->assertOk();

        $this->assertCount(6, TwoFactorAuth::first()->backup_codes);
    }

    public function test_lima_kali_kode_2fa_salah_mengunci_akun(): void
    {
        $this->setPolicy('optional');
        $employee = $this->makeEmployee();
        $this->activateTwoFactor($this->loginToken($employee));

        $challenge = $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'rahasia123',
        ])->json('challenge_token');

        for ($i = 1; $i <= 4; $i++) {
            $this->postJson('/api/2fa/verify', [
                'challenge_token' => $challenge,
                'code' => '000000',
            ])->assertStatus(422);
        }

        $this->postJson('/api/2fa/verify', [
            'challenge_token' => $challenge,
            'code' => '000000',
        ])->assertStatus(423);

        $this->assertNotNull($employee->fresh()->locked_until);

        // Login ulang pun ditolak selama terkunci
        $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'rahasia123',
        ])->assertStatus(423);
    }

    public function test_nonaktifkan_2fa_perlu_password_dan_kode(): void
    {
        $this->setPolicy('optional');
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);
        [$secret] = $this->activateTwoFactor($token);

        // Password salah
        $this->withToken($token)->postJson('/api/2fa/disable', [
            'password' => 'salah123',
            'code' => (new Google2FA)->getCurrentOtp($secret),
        ])->assertStatus(422);

        // Kode salah
        $this->withToken($token)->postJson('/api/2fa/disable', [
            'password' => 'rahasia123',
            'code' => '000000',
        ])->assertStatus(422);

        // Sukses
        $this->withToken($token)->postJson('/api/2fa/disable', [
            'password' => 'rahasia123',
            'code' => (new Google2FA)->getCurrentOtp($secret),
        ])->assertOk();

        $this->assertDatabaseCount('two_factor_auth', 0);
        $this->assertDatabaseHas('audit_logs', ['action' => '2fa.disabled']);
    }

    public function test_2fa_wajib_tidak_dapat_dinonaktifkan_dan_login_minta_setup(): void
    {
        $this->setPolicy('required_all');
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);
        [$secret] = $this->activateTwoFactor($token);

        $this->withToken($token)->postJson('/api/2fa/disable', [
            'password' => 'rahasia123',
            'code' => (new Google2FA)->getCurrentOtp($secret),
        ])->assertStatus(422);

        // Karyawan lain belum punya 2FA: login tetap boleh tetapi diminta setup
        $other = $this->makeEmployee();
        $this->postJson('/api/auth/login', [
            'email' => $other->email,
            'password' => 'rahasia123',
        ])->assertOk()->assertJsonPath('two_factor_setup_required', true);
    }

    public function test_enable_2fa_ditolak_saat_kebijakan_disabled_atau_metode_sms(): void
    {
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);

        $this->setPolicy('disabled', 'totp');
        $this->withToken($token)->postJson('/api/2fa/enable')->assertStatus(422);

        $this->setPolicy('optional', 'sms');
        $this->withToken($token)->postJson('/api/2fa/enable')->assertStatus(422);
    }

    public function test_admin_mengubah_kebijakan_2fa_dan_reset_2fa_karyawan(): void
    {
        $this->setPolicy('disabled');
        $admin = $this->makeEmployee(['role' => 'admin']);
        $employee = $this->makeEmployee();
        $adminToken = $this->loginToken($admin);

        // Non-admin ditolak
        $this->withToken($this->loginToken($employee))
            ->getJson('/api/admin/2fa/settings')
            ->assertStatus(403);

        // Lihat kebijakan
        $this->withToken($adminToken)->getJson('/api/admin/2fa/settings')
            ->assertOk()
            ->assertJsonPath('data.mode', 'disabled');

        // Ubah kebijakan
        $this->withToken($adminToken)->putJson('/api/admin/2fa/settings', [
            'mode' => 'required_all',
            'method' => 'totp',
            'otp_expiry_seconds' => 30,
        ])->assertOk()->assertJsonPath('data.mode', 'required_all');

        // Nilai tidak valid ditolak
        $this->withToken($adminToken)->putJson('/api/admin/2fa/settings', [
            'mode' => 'sembarang',
            'method' => 'totp',
            'otp_expiry_seconds' => 30,
        ])->assertStatus(422);

        // Aktifkan 2FA karyawan lalu reset oleh admin
        $this->setPolicy('optional');
        $this->activateTwoFactor($this->loginToken($employee));
        $this->assertDatabaseCount('two_factor_auth', 1);

        $this->withToken($adminToken)->postJson('/api/admin/2fa/reset/'.$employee->employee_id)->assertOk();

        $this->assertDatabaseCount('two_factor_auth', 0);
        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $admin->employee_id,
            'action' => '2fa.reset_by_admin',
            'target' => $employee->employee_id,
        ]);

        // Reset untuk karyawan tidak dikenal
        $this->withToken($adminToken)->postJson('/api/admin/2fa/reset/TIDAKADA')->assertStatus(404);
    }
}
