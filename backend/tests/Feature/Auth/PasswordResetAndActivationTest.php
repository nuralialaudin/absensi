<?php

namespace Tests\Feature\Auth;

use App\Models\Employee;
use App\Notifications\ResetPasswordNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;
use Tests\Traits\CreatesEmployees;

class PasswordResetAndActivationTest extends TestCase
{
    use CreatesEmployees, RefreshDatabase;

    public function test_aktivasi_akun_via_undangan(): void
    {
        $plainToken = str_repeat('a', 64);
        $employee = $this->makeEmployee([
            'password' => null,
            'is_active' => false,
            'invitation_token' => hash('sha256', $plainToken),
            'invitation_expires_at' => now()->addDays(7),
        ]);

        // Kata sandi lemah ditolak
        $this->postJson('/api/auth/activate', [
            'token' => $plainToken,
            'password' => 'pendek',
            'password_confirmation' => 'pendek',
        ])->assertStatus(422);

        // Aktivasi sukses
        $this->postJson('/api/auth/activate', [
            'token' => $plainToken,
            'password' => 'aktivasi123',
            'password_confirmation' => 'aktivasi123',
        ])->assertOk();

        $fresh = $employee->fresh();
        $this->assertTrue($fresh->is_active);
        $this->assertNull($fresh->invitation_token);
        $this->assertNull($fresh->invitation_expires_at);
        $this->assertDatabaseHas('audit_logs', ['action' => 'account.activated', 'employee_id' => $employee->employee_id]);

        // Token tidak dapat dipakai dua kali
        $this->postJson('/api/auth/activate', [
            'token' => $plainToken,
            'password' => 'aktivasi123',
            'password_confirmation' => 'aktivasi123',
        ])->assertStatus(422);

        // Login memakai kata sandi hasil aktivasi
        $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'aktivasi123',
        ])->assertOk();
    }

    public function test_aktivasi_ditolak_untuk_token_kedaluwarsa_atau_salah(): void
    {
        $plainToken = str_repeat('b', 64);
        $this->makeEmployee([
            'password' => null,
            'is_active' => false,
            'invitation_token' => hash('sha256', $plainToken),
            'invitation_expires_at' => now()->subMinute(),
        ]);

        $this->postJson('/api/auth/activate', [
            'token' => $plainToken,
            'password' => 'aktivasi123',
            'password_confirmation' => 'aktivasi123',
        ])->assertStatus(422);

        $this->postJson('/api/auth/activate', [
            'token' => 'token-tidak-ada',
            'password' => 'aktivasi123',
            'password_confirmation' => 'aktivasi123',
        ])->assertStatus(422);
    }

    public function test_lupa_dan_reset_password(): void
    {
        Notification::fake();

        $employee = $this->makeEmployee();
        $this->loginToken($employee);

        $this->postJson('/api/auth/forgot-password', ['email' => $employee->email])->assertOk();

        $resetToken = null;

        Notification::assertSentTo($employee, ResetPasswordNotification::class, function (ResetPasswordNotification $notification) use ($employee, &$resetToken) {
            $url = $notification->toMail($employee)->actionUrl;
            parse_str((string) parse_url($url, PHP_URL_QUERY), $query);
            $resetToken = $query['token'] ?? null;

            return $resetToken !== null;
        });

        $this->assertNotNull($resetToken);
        $this->assertNotNull($employee->fresh()->reset_token);

        // Token salah ditolak
        $this->postJson('/api/auth/reset-password', [
            'email' => $employee->email,
            'token' => 'salah',
            'password' => 'resetbaru123',
            'password_confirmation' => 'resetbaru123',
        ])->assertStatus(422);

        // Reset sukses
        $this->postJson('/api/auth/reset-password', [
            'email' => $employee->email,
            'token' => $resetToken,
            'password' => 'resetbaru123',
            'password_confirmation' => 'resetbaru123',
        ])->assertOk();

        $fresh = $employee->fresh();
        $this->assertNull($fresh->reset_token);
        $this->assertNull($fresh->reset_expires_at);

        // Semua token lama dicabut
        $this->assertDatabaseCount('personal_access_tokens', 0);

        // Token tidak dapat dipakai dua kali
        $this->postJson('/api/auth/reset-password', [
            'email' => $employee->email,
            'token' => $resetToken,
            'password' => 'resetbaru456',
            'password_confirmation' => 'resetbaru456',
        ])->assertStatus(422);

        // Login dengan kata sandi baru
        $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => 'resetbaru123',
        ])->assertOk();
    }

    public function test_lupa_password_tidak_membocorkan_keberadaan_email(): void
    {
        Notification::fake();

        $this->postJson('/api/auth/forgot-password', ['email' => 'tidakada@example.com'])
            ->assertOk()
            ->assertJsonPath('message', 'Jika email terdaftar, tautan reset password telah dikirim. Periksa kotak masuk Anda.');

        Notification::assertNothingSent();
    }

    public function test_reset_password_dibatasi_3_permintaan_per_jam_per_email(): void
    {
        Notification::fake();
        $employee = $this->makeEmployee();

        for ($i = 0; $i < 3; $i++) {
            $this->postJson('/api/auth/forgot-password', ['email' => $employee->email])->assertOk();
        }

        $this->postJson('/api/auth/forgot-password', ['email' => $employee->email])->assertStatus(429);
    }
}
