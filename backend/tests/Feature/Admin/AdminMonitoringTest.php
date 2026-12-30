<?php

namespace Tests\Feature\Admin;

use App\Models\AttendanceAnomaly;
use App\Models\AttendanceRecord;
use App\Models\Employee;
use App\Models\FaceEnrollment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;
use Tests\Traits\CreatesEmployees;

class AdminMonitoringTest extends TestCase
{
    use CreatesEmployees, RefreshDatabase;

    /** @return array<int, float> */
    private function embedding(): array
    {
        return array_fill(0, 1024, 0.5);
    }

    private function enroll(Employee $employee, ?Carbon $enrolledAt = null): FaceEnrollment
    {
        return FaceEnrollment::create([
            'employee_id' => $employee->employee_id,
            'embedding_1' => $this->embedding(),
            'embedding_2' => $this->embedding(),
            'embedding_3' => $this->embedding(),
            'model_version' => 'human-3.3.6/faceres',
            'enrolled_at' => $enrolledAt ?? now(),
        ]);
    }

    private function makeRecord(Employee $employee, string $date, array $overrides = []): AttendanceRecord
    {
        return AttendanceRecord::create(array_merge([
            'employee_id' => $employee->employee_id,
            'date' => $date,
            'check_in_time' => $date.' 08:00:00',
            'check_in_lat' => -6.2088,
            'check_in_lng' => 106.8456,
            'check_in_distance_m' => 12,
            'check_in_face_similarity' => 0.95,
            'check_in_liveness_score' => 0.92,
            'check_in_antispoof_score' => 0.94,
            'status' => 'normal',
        ], $overrides));
    }

    public function test_hanya_admin_yang_dapat_mengakses_endpoint_monitoring(): void
    {
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);

        $urls = [
            ['GET', '/api/admin/face-status'],
            ['GET', '/api/admin/attendance/report'],
            ['GET', '/api/admin/attendance/export'],
            ['GET', '/api/admin/audit-logs'],
        ];

        foreach ($urls as [$method, $url]) {
            $this->flushHeaders()->json($method, $url)->assertStatus(401);
            $this->withToken($token)->json($method, $url)->assertStatus(403);
        }

        $this->flushHeaders()->postJson('/api/admin/face-status/1/reenroll')->assertStatus(401);
        $this->withToken($token)->postJson('/api/admin/face-status/1/reenroll')->assertStatus(403);

        $record = $this->makeRecord($employee, '2026-12-10');
        $anomaly = AttendanceAnomaly::create([
            'attendance_record_id' => $record->id,
            'employee_id' => $employee->employee_id,
            'type' => 'missing_check_out',
            'status' => 'open',
        ]);

        $this->flushHeaders()->postJson('/api/admin/anomalies/'.$anomaly->id.'/resolve', [])->assertStatus(401);
        $this->withToken($token)->postJson('/api/admin/anomalies/'.$anomaly->id.'/resolve', [])->assertStatus(403);
    }

    public function test_admin_dapat_melihat_status_pendaftaran_wajah_dan_memfilter(): void
    {
        $admin = $this->makeEmployee(['role' => 'admin']);
        $token = $this->loginToken($admin);

        $registered = $this->makeEmployee(['name' => 'Ahmad Terdaftar']);
        $notRegistered = $this->makeEmployee(['name' => 'Budi Belum']);
        $this->enroll($registered, Carbon::parse('2026-12-10 09:00:00'));

        $response = $this->withToken($token)->getJson('/api/admin/face-status');

        $response->assertOk()
            ->assertJsonPath('meta.total', 3);

        $rows = collect($response->json('data'))->keyBy('employee_id');

        $this->assertTrue($rows[$registered->employee_id]['face_registered']);
        $this->assertSame('human-3.3.6/faceres', $rows[$registered->employee_id]['face_model_version']);
        $this->assertNotNull($rows[$registered->employee_id]['face_enrolled_at']);
        $this->assertFalse($rows[$notRegistered->employee_id]['face_registered']);
        $this->assertNull($rows[$notRegistered->employee_id]['face_enrolled_at']);

        // Filter status
        $this->withToken($token)->getJson('/api/admin/face-status?status=registered')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.employee_id', $registered->employee_id);

        $this->withToken($token)->getJson('/api/admin/face-status?status=not_registered')
            ->assertOk()
            ->assertJsonPath('meta.total', 2);

        // Pencarian nama
        $this->withToken($token)->getJson('/api/admin/face-status?search=Budi')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.employee_id', $notRegistered->employee_id);

        // Embedding tidak pernah ikut terkirim
        $this->assertArrayNotHasKey('embedding_1', $response->json('data.0'));
        $this->assertArrayNotHasKey('faceEnrollment', $response->json('data.0'));
    }

    public function test_admin_dapat_memicu_pendaftaran_ulang_wajah(): void
    {
        $admin = $this->makeEmployee(['role' => 'admin']);
        $token = $this->loginToken($admin);

        $registered = $this->makeEmployee();
        $this->enroll($registered);
        $notRegistered = $this->makeEmployee();

        $response = $this->withToken($token)->postJson('/api/admin/face-status/'.$registered->id.'/reenroll');

        $response->assertOk()
            ->assertJsonPath('message', 'Permintaan pendaftaran ulang wajah berhasil dikirim.')
            ->assertJsonPath('data.employee_id', $registered->employee_id)
            ->assertJsonPath('data.reenroll_required', true)
            ->assertJsonPath('data.face_registered', true);

        $this->assertNotNull($registered->fresh()->reenroll_requested_at);

        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $admin->employee_id,
            'action' => 'face.reenroll_requested',
            'target' => $registered->employee_id,
        ]);

        // Karyawan yang belum terdaftar tidak perlu pendaftaran ulang
        $this->withToken($token)->postJson('/api/admin/face-status/'.$notRegistered->id.'/reenroll')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['employee']);

        $this->assertNull($notRegistered->fresh()->reenroll_requested_at);

        // ID tidak ditemukan
        $this->withToken($token)->postJson('/api/admin/face-status/999999/reenroll')->assertStatus(404);
    }

    public function test_admin_dapat_melihat_rekap_absensi_dan_ringkasan_status(): void
    {
        $this->travelTo(Carbon::parse('2026-12-15 10:00:00'));

        $admin = $this->makeEmployee(['role' => 'admin']);
        $token = $this->loginToken($admin);

        $employeeA = $this->makeEmployee(['name' => 'Karyawan A']);
        $employeeB = $this->makeEmployee(['name' => 'Karyawan B']);

        $this->makeRecord($employeeA, '2026-12-01', ['status' => 'normal']);
        $this->makeRecord($employeeA, '2026-12-02', ['status' => 'late']);
        $this->makeRecord($employeeB, '2026-12-03', ['status' => 'normal']);
        $this->makeRecord($employeeB, '2026-11-30', ['status' => 'absent']);

        // Tanpa parameter: awal bulan berjalan sampai hari ini
        $response = $this->withToken($token)->getJson('/api/admin/attendance/report');

        $response->assertOk()
            ->assertJsonPath('meta.total', 3)
            ->assertJsonPath('summary.total', 3)
            ->assertJsonPath('summary.normal', 2)
            ->assertJsonPath('summary.late', 1)
            ->assertJsonPath('summary.absent', 0)
            ->assertJsonPath('summary.leave', 0)
            ->assertJsonPath('data.0.date', '2026-12-03')
            ->assertJsonPath('data.0.employee_name', 'Karyawan B');

        // Filter rentang tanggal harian
        $this->withToken($token)->getJson('/api/admin/attendance/report?from=2026-12-02&to=2026-12-02')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.date', '2026-12-02')
            ->assertJsonPath('data.0.status', 'late');

        // Filter karyawan dan status
        $this->withToken($token)->getJson('/api/admin/attendance/report?from=2026-11-01&to=2026-12-31&employee_id='.$employeeB->employee_id)
            ->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('summary.total', 2)
            ->assertJsonPath('summary.normal', 1)
            ->assertJsonPath('summary.absent', 1);

        $this->withToken($token)->getJson('/api/admin/attendance/report?from=2026-11-01&to=2026-12-31&status=normal')
            ->assertOk()
            ->assertJsonPath('meta.total', 2);

        // Pagination
        $this->withToken($token)->getJson('/api/admin/attendance/report?per_page=1')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('meta.total', 3)
            ->assertJsonPath('meta.per_page', 1);
    }

    public function test_filter_rekap_absensi_divalidasi(): void
    {
        $admin = $this->makeEmployee(['role' => 'admin']);
        $token = $this->loginToken($admin);

        $this->withToken($token)->getJson('/api/admin/attendance/report?from=2026-12-10&to=2026-12-01')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['to']);

        $this->withToken($token)->getJson('/api/admin/attendance/report?from=10-12-2026')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['from']);

        $this->withToken($token)->getJson('/api/admin/attendance/report?status=hadir')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        $this->withToken($token)->getJson('/api/admin/attendance/report?per_page=500')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['per_page']);
    }

    public function test_admin_dapat_mengekspor_absensi_ke_csv(): void
    {
        $this->travelTo(Carbon::parse('2026-12-15 10:00:00'));

        $admin = $this->makeEmployee(['role' => 'admin']);
        $token = $this->loginToken($admin);

        $employee = $this->makeEmployee(['name' => 'Siti Ekspor']);
        $this->makeRecord($employee, '2026-12-10', [
            'check_out_time' => '2026-12-10 17:00:00',
            'status' => 'late',
        ]);
        $this->makeRecord($employee, '2026-11-10', ['status' => 'normal']);

        $response = $this->withToken($token)->get('/api/admin/attendance/export?from=2026-12-01&to=2026-12-31');

        $response->assertOk();
        $this->assertStringContainsString('text/csv', (string) $response->headers->get('content-type'));
        $this->assertStringContainsString(
            'attachment; filename=absensi-2026-12-01-2026-12-31.csv',
            (string) $response->headers->get('content-disposition'),
        );

        $csv = $response->streamedContent();

        // BOM UTF-8 lalu header kolom
        $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);
        $lines = preg_split('/\r\n|\r|\n/', trim(substr($csv, 3)));

        $this->assertSame(
            'employee_id,nama,tanggal,check_in_time,check_out_time,jarak_check_in_m,kemiripan_wajah,liveness_score,antispoof_score,status',
            $lines[0],
        );
        $this->assertCount(2, $lines);

        $row = str_getcsv($lines[1]);
        $this->assertSame($employee->employee_id, $row[0]);
        $this->assertSame('Siti Ekspor', $row[1]);
        $this->assertSame('2026-12-10', $row[2]);
        $this->assertSame('late', $row[9]);

        // Data November tidak ikut karena di luar rentang
        $this->assertStringNotContainsString('2026-11-10', $csv);

        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $admin->employee_id,
            'action' => 'attendance.exported',
            'target' => 'attendance',
        ]);

        $log = \App\Models\AuditLog::where('action', 'attendance.exported')->firstOrFail();
        $this->assertSame(1, $log->metadata['row_count']);
    }

    public function test_admin_dapat_menyelesaikan_anomali_absensi(): void
    {
        $admin = $this->makeEmployee(['role' => 'admin']);
        $token = $this->loginToken($admin);

        $employee = $this->makeEmployee();
        $record = $this->makeRecord($employee, '2026-12-10');

        $anomaly = AttendanceAnomaly::create([
            'attendance_record_id' => $record->id,
            'employee_id' => $employee->employee_id,
            'type' => 'missing_check_out',
            'description' => 'Karyawan lupa check-out.',
            'status' => 'open',
        ]);

        // Catatan wajib diisi
        $this->withToken($token)->postJson('/api/admin/anomalies/'.$anomaly->id.'/resolve', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resolution_note']);

        $response = $this->withToken($token)->postJson('/api/admin/anomalies/'.$anomaly->id.'/resolve', [
            'resolution_note' => 'Kompensasi: check-out diisi 17.00 sesuai keterangan atasan.',
        ]);

        $response->assertOk()
            ->assertJsonPath('message', 'Anomali berhasil diselesaikan.')
            ->assertJsonPath('data.status', 'resolved')
            ->assertJsonPath('data.resolved_by', $admin->employee_id)
            ->assertJsonPath('data.resolution_note', 'Kompensasi: check-out diisi 17.00 sesuai keterangan atasan.');

        $fresh = $anomaly->fresh();
        $this->assertSame('resolved', $fresh->status);
        $this->assertNotNull($fresh->resolved_at);

        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $admin->employee_id,
            'action' => 'anomaly.resolved',
            'target' => 'anomaly:'.$anomaly->id,
        ]);

        // Tidak dapat diselesaikan dua kali
        $this->withToken($token)->postJson('/api/admin/anomalies/'.$anomaly->id.'/resolve', [
            'resolution_note' => 'Ulangi',
        ])->assertStatus(409);

        // ID tidak ditemukan
        $this->withToken($token)->postJson('/api/admin/anomalies/999999/resolve', [
            'resolution_note' => 'Tidak ada',
        ])->assertStatus(404);
    }

    public function test_admin_dapat_melihat_dan_memfilter_audit_log(): void
    {
        $this->travelTo(Carbon::parse('2026-12-15 10:00:00'));

        $admin = $this->makeEmployee(['role' => 'admin']);
        $token = $this->loginToken($admin);

        // Hapus catatan login admin agar fokus pada data audit log uji
        \App\Models\AuditLog::query()->where('action', 'auth.login')->delete();

        $employee = $this->makeEmployee();
        $this->enroll($employee);

        $olderLog = \App\Models\AuditLog::create([
            'employee_id' => $employee->employee_id,
            'action' => 'profile.updated',
            'target' => $employee->employee_id,
            'metadata' => ['changed_fields' => ['name']],
            'ip_address' => '127.0.0.1',
        ]);
        // created_at tidak fillable; atur lewat forceFill
        $olderLog->forceFill(['created_at' => Carbon::parse('2026-12-10 08:00:00')])->save();

        $newerLog = \App\Models\AuditLog::create([
            'employee_id' => $admin->employee_id,
            'action' => 'location.created',
            'target' => 'location:1',
            'metadata' => ['name' => 'Kantor'],
            'ip_address' => '127.0.0.1',
        ]);
        $newerLog->forceFill(['created_at' => Carbon::parse('2026-12-12 09:00:00')])->save();

        $response = $this->withToken($token)->getJson('/api/admin/audit-logs');

        $response->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('data.0.action', 'location.created')
            ->assertJsonPath('data.0.target', 'location:1')
            ->assertJsonPath('data.0.metadata.name', 'Kantor')
            ->assertJsonPath('data.1.action', 'profile.updated');

        // Filter aksi
        $this->withToken($token)->getJson('/api/admin/audit-logs?action=profile.updated')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.employee_id', $employee->employee_id);

        // Filter pelaku
        $this->withToken($token)->getJson('/api/admin/audit-logs?employee_id='.$admin->employee_id)
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.action', 'location.created');

        // Filter tanggal
        $this->withToken($token)->getJson('/api/admin/audit-logs?from=2026-12-11&to=2026-12-15')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.action', 'location.created');

        // Pagination
        $this->withToken($token)->getJson('/api/admin/audit-logs?per_page=1')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('meta.total', 2);
    }
}
