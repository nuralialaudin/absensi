<?php

namespace Tests\Feature\Admin;

use App\Models\Employee;
use App\Notifications\EmployeeInvitationNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;
use Tests\Traits\CreatesEmployees;

class EmployeeManagementTest extends TestCase
{
    use CreatesEmployees, RefreshDatabase;

    public function test_hanya_admin_yang_dapat_mengakses_manajemen_karyawan(): void
    {
        $employee = $this->makeEmployee();
        $employeeToken = $this->loginToken($employee);

        $this->getJson('/api/admin/employees')->assertStatus(401);
        $this->withToken($employeeToken)->getJson('/api/admin/employees')->assertStatus(403);
        $this->withToken($employeeToken)->postJson('/api/admin/employees', [])->assertStatus(403);
    }

    public function test_admin_menambah_karyawan_dan_karyawan_mengaktivasi_via_undangan(): void
    {
        Notification::fake();

        $admin = $this->makeEmployee(['role' => 'admin']);
        $adminToken = $this->loginToken($admin);

        $response = $this->withToken($adminToken)->postJson('/api/admin/employees', [
            'employee_id' => 'EMP-100',
            'name' => 'Budi Santoso',
            'email' => 'Budi.Santoso@Example.com',
            'phone' => '081234567890',
            'role' => 'employee',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.employee_id', 'EMP-100')
            ->assertJsonPath('data.email', 'budi.santoso@example.com')
            ->assertJsonPath('data.is_active', false)
            ->assertJsonPath('data.invitation_pending', true)
            ->assertJsonMissingPath('data.password');

        $employee = Employee::where('employee_id', 'EMP-100')->firstOrFail();
        $this->assertFalse($employee->is_active);
        $this->assertNull($employee->password);
        $this->assertNotEmpty($employee->invitation_token);
        $this->assertNotSame(str_repeat('a', 64), $employee->invitation_token);
        $this->assertTrue($employee->invitation_expires_at->isFuture());
        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $admin->employee_id,
            'action' => 'employee.created',
            'target' => 'EMP-100',
        ]);

        $inviteToken = null;

        Notification::assertSentTo($employee, EmployeeInvitationNotification::class, function (EmployeeInvitationNotification $notification) use ($employee, &$inviteToken) {
            $url = $notification->toMail($employee)->actionUrl;
            parse_str((string) parse_url($url, PHP_URL_QUERY), $query);
            $inviteToken = $query['token'] ?? null;

            return $inviteToken !== null;
        });

        $this->assertNotNull($inviteToken);

        // Karyawan belum dapat login sebelum aktivasi
        $this->postJson('/api/auth/login', [
            'email' => 'budi.santoso@example.com',
            'password' => 'apa12345saja',
        ])->assertStatus(401);

        // Aktivasi
        $this->postJson('/api/auth/activate', [
            'token' => $inviteToken,
            'password' => 'aktivasi123',
            'password_confirmation' => 'aktivasi123',
        ])->assertOk();

        $fresh = $employee->fresh();
        $this->assertTrue($fresh->is_active);
        $this->assertNull($fresh->invitation_token);

        $this->postJson('/api/auth/login', [
            'email' => 'budi.santoso@example.com',
            'password' => 'aktivasi123',
        ])->assertOk();
    }

    public function test_validasi_data_karyawan_baru(): void
    {
        Notification::fake();
        $admin = $this->makeEmployee(['role' => 'admin', 'employee_id' => 'ADM-1', 'email' => 'admin@example.com']);
        $adminToken = $this->loginToken($admin);

        // employee_id dan email duplikat
        $this->withToken($adminToken)->postJson('/api/admin/employees', [
            'employee_id' => 'ADM-1',
            'name' => 'Duplikat',
            'email' => 'admin@example.com',
            'role' => 'employee',
        ])->assertStatus(422)->assertJsonValidationErrors(['employee_id', 'email']);

        // Role tidak valid dan field wajib kosong
        $this->withToken($adminToken)->postJson('/api/admin/employees', [
            'role' => 'superadmin',
            'phone' => 'abc',
        ])->assertStatus(422)->assertJsonValidationErrors(['employee_id', 'name', 'email', 'phone', 'role']);
    }

    public function test_admin_mengedit_karyawan(): void
    {
        $admin = $this->makeEmployee(['role' => 'admin']);
        $employee = $this->makeEmployee(['employee_id' => 'EMP-200']);
        $other = $this->makeEmployee();
        $adminToken = $this->loginToken($admin);

        $this->withToken($adminToken)->putJson('/api/admin/employees/'.$employee->id, [
            'name' => 'Nama Diperbarui',
            'email' => 'baru@example.com',
            'phone' => '081211112222',
            'role' => 'admin',
            'employee_id' => 'EMP-DIABAIKAN',
        ])->assertOk()
            ->assertJsonPath('data.name', 'Nama Diperbarui')
            ->assertJsonPath('data.email', 'baru@example.com')
            ->assertJsonPath('data.role', 'admin')
            ->assertJsonPath('data.employee_id', 'EMP-200');

        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $admin->employee_id,
            'action' => 'employee.updated',
            'target' => 'EMP-200',
        ]);

        // Email bentrok dengan karyawan lain
        $this->withToken($adminToken)->putJson('/api/admin/employees/'.$employee->id, [
            'email' => $other->email,
        ])->assertStatus(422);

        // Admin tidak dapat menurunkan role sendiri
        $this->withToken($adminToken)->putJson('/api/admin/employees/'.$admin->id, [
            'role' => 'employee',
        ])->assertStatus(422);

        // Admin tidak dapat menonaktifkan diri lewat edit
        $this->withToken($adminToken)->putJson('/api/admin/employees/'.$admin->id, [
            'is_active' => false,
        ])->assertStatus(422);
    }

    public function test_hapus_karyawan_berarti_nonaktifkan_dan_cabut_sesi(): void
    {
        $admin = $this->makeEmployee(['role' => 'admin']);
        $employee = $this->makeEmployee();
        $adminToken = $this->loginToken($admin);
        $employeeToken = $this->loginToken($employee);

        $this->withToken($adminToken)->deleteJson('/api/admin/employees/'.$employee->id)->assertOk();

        $this->assertFalse($employee->fresh()->is_active);
        $this->assertDatabaseCount('personal_access_tokens', 1); // token admin masih ada
        $this->assertDatabaseMissing('sessions', ['employee_id' => $employee->employee_id]);
        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $admin->employee_id,
            'action' => 'employee.deactivated',
            'target' => $employee->employee_id,
        ]);

        $this->withToken($employeeToken)->getJson('/api/profile')->assertStatus(401);

        // Admin tidak dapat menonaktifkan diri sendiri
        $this->withToken($adminToken)->deleteJson('/api/admin/employees/'.$admin->id)->assertStatus(422);

        // Aktifkan kembali lewat edit
        $this->withToken($adminToken)->putJson('/api/admin/employees/'.$employee->id, [
            'is_active' => true,
        ])->assertOk()->assertJsonPath('data.is_active', true);
    }

    public function test_kirim_ulang_undangan_membuat_token_baru(): void
    {
        Notification::fake();

        $admin = $this->makeEmployee(['role' => 'admin']);
        $adminToken = $this->loginToken($admin);

        $this->withToken($adminToken)->postJson('/api/admin/employees', [
            'employee_id' => 'EMP-300',
            'name' => 'Menunggu Aktivasi',
            'email' => 'menunggu@example.com',
            'role' => 'employee',
        ])->assertStatus(201);

        $employee = Employee::where('employee_id', 'EMP-300')->firstOrFail();
        $oldHash = $employee->invitation_token;

        $this->travel(1)->days();

        $this->withToken($adminToken)
            ->postJson('/api/admin/employees/'.$employee->id.'/resend-invitation')
            ->assertOk();

        $fresh = $employee->fresh();
        $this->assertNotSame($oldHash, $fresh->invitation_token);
        $this->assertTrue($fresh->invitation_expires_at->isFuture());

        Notification::assertSentToTimes($fresh, EmployeeInvitationNotification::class, 2);
        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $admin->employee_id,
            'action' => 'employee.invitation_resent',
            'target' => 'EMP-300',
        ]);

        // Karyawan yang sudah aktif tidak dapat dikirimi undangan ulang
        $active = $this->makeEmployee();
        $this->withToken($adminToken)
            ->postJson('/api/admin/employees/'.$active->id.'/resend-invitation')
            ->assertStatus(422);
    }

    public function test_daftar_karyawan_dengan_pencarian_dan_filter(): void
    {
        $admin = $this->makeEmployee(['role' => 'admin', 'name' => 'Admin Satu']);
        $this->makeEmployee(['name' => 'Citra Lestari', 'employee_id' => 'CITRA-01', 'role' => 'employee']);
        $this->makeEmployee(['name' => 'Dedi Admin', 'employee_id' => 'DEDI-01', 'role' => 'admin']);
        $adminToken = $this->loginToken($admin);

        $list = $this->withToken($adminToken)->getJson('/api/admin/employees')->assertOk();
        $this->assertCount(3, $list->json('data'));
        $this->assertSame(3, $list->json('meta.total'));

        $search = $this->withToken($adminToken)->getJson('/api/admin/employees?search=citra')->assertOk();
        $this->assertCount(1, $search->json('data'));
        $this->assertSame('Citra Lestari', $search->json('data.0.name'));

        $admins = $this->withToken($adminToken)->getJson('/api/admin/employees?role=admin')->assertOk();
        $this->assertSame(2, $admins->json('meta.total'));

        $show = $this->withToken($adminToken)->getJson('/api/admin/employees/'.$admin->id)->assertOk();
        $show->assertJsonPath('data.employee_id', $admin->employee_id);

        $this->withToken($adminToken)->getJson('/api/admin/employees/999999')->assertStatus(404);
    }
}
