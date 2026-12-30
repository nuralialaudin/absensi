<?php

namespace Tests\Feature;

use App\Models\AttendanceRecord;
use App\Models\Employee;
use App\Models\FaceEnrollment;
use App\Models\Location;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;
use Tests\Traits\CreatesEmployees;

class AttendanceClockTest extends TestCase
{
    use CreatesEmployees, RefreshDatabase;

    private const DIMENSION = 1024;

    private const LAT = -6.2088;

    private const LNG = 106.8456;

    /** @return array<int, float> */
    private function embedding(float $seed): array
    {
        $values = [];
        for ($i = 0; $i < self::DIMENSION; $i++) {
            $values[] = round($seed + ($i / 10000), 6);
        }

        return $values;
    }

    private function enroll(Employee $employee, float $seed = 0.11): FaceEnrollment
    {
        return FaceEnrollment::create([
            'employee_id' => $employee->employee_id,
            'embedding_1' => $this->embedding($seed),
            'embedding_2' => $this->embedding($seed + 0.001),
            'embedding_3' => $this->embedding($seed + 0.002),
            'model_version' => 'human-3.3.6/faceres',
            'enrolled_at' => now(),
        ]);
    }

    private function makeLocation(array $overrides = []): Location
    {
        return Location::create(array_merge([
            'name' => 'Kantor Pusat',
            'latitude' => self::LAT,
            'longitude' => self::LNG,
            'radius_m' => 100,
            'status' => 'active',
        ], $overrides));
    }

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'latitude' => self::LAT,
            'longitude' => self::LNG,
            'accuracy' => 10.0,
            'face_embedding' => $this->embedding(0.11),
            'liveness_score' => 0.92,
            'antispoof_score' => 0.94,
        ], $overrides);
    }

    private function readyEmployee(): array
    {
        $this->makeLocation();
        $employee = $this->makeEmployee();
        $this->enroll($employee);
        $token = $this->loginToken($employee);

        return [$employee, $token];
    }

    public function test_tamu_tidak_dapat_mengakses_endpoint_absensi(): void
    {
        $this->postJson('/api/attendance/clock-in', $this->payload())->assertStatus(401);
        $this->postJson('/api/attendance/clock-out', $this->payload())->assertStatus(401);
        $this->getJson('/api/attendance/today')->assertStatus(401);
        $this->getJson('/api/attendance/history')->assertStatus(401);
    }

    public function test_check_in_berhasil_dan_menyimpan_catatan_absensi(): void
    {
        [$employee, $token] = $this->readyEmployee();

        $response = $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload());

        $response->assertStatus(201)
            ->assertJsonPath('message', 'Check-in berhasil.')
            ->assertJsonPath('data.employee_id', $employee->employee_id)
            ->assertJsonPath('data.date', now()->toDateString())
            ->assertJsonPath('data.check_in_distance_m', 0)
            ->assertJsonPath('data.status', 'normal');

        $this->assertEqualsWithDelta(1.0, $response->json('data.check_in_face_similarity'), 0.0001);
        $this->assertEqualsWithDelta(0.92, $response->json('data.check_in_liveness_score'), 0.0001);
        $this->assertEqualsWithDelta(0.94, $response->json('data.check_in_antispoof_score'), 0.0001);
        $this->assertNotNull($response->json('data.check_in_time'));
        $this->assertNull($response->json('data.check_out_time'));

        $record = AttendanceRecord::firstOrFail();
        $this->assertSame($employee->employee_id, $record->employee_id);
        $this->assertNotNull($record->check_in_time);
        $this->assertSame('normal', $record->status);

        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $employee->employee_id,
            'action' => 'attendance.clock_in',
            'target' => 'attendance:'.$record->id,
        ]);
    }

    public function test_check_in_ditolak_di_luar_radius_lokasi(): void
    {
        [$employee, $token] = $this->readyEmployee();

        // Sekitar 1,1 km dari kantor
        $response = $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload([
            'latitude' => -6.2188,
            'longitude' => 106.8456,
        ]));

        $response->assertStatus(422);
        $this->assertStringContainsString('di luar radius', (string) $response->json('message'));

        $this->assertDatabaseCount('attendance_records', 0);
    }

    public function test_check_in_memakai_lokasi_aktif_saja(): void
    {
        $this->makeLocation(['name' => 'Nonaktif', 'status' => 'inactive']);
        $employee = $this->makeEmployee();
        $this->enroll($employee);
        $token = $this->loginToken($employee);

        $response = $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload());
        $response->assertStatus(422);
        $this->assertStringContainsString('Belum ada lokasi aktif', (string) $response->json('message'));
        $this->assertDatabaseCount('attendance_records', 0);
    }

    public function test_check_in_ditolak_bila_akurasi_lokasi_terlalu_rendah(): void
    {
        [$employee, $token] = $this->readyEmployee();

        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload([
            'accuracy' => 150,
        ]))->assertStatus(422)
            ->assertJsonPath('message', 'Akurasi lokasi terlalu rendah (150 m). Maksimal 100 m.');

        $this->assertDatabaseCount('attendance_records', 0);
    }

    public function test_check_in_ditolak_bila_wajah_belum_terdaftar(): void
    {
        $this->makeLocation();
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);

        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload())
            ->assertStatus(422)
            ->assertJsonPath('message', 'Pendaftaran wajah belum tersedia. Lakukan pendaftaran wajah terlebih dahulu.');

        $this->assertDatabaseCount('attendance_records', 0);
    }

    public function test_check_in_ditolak_bila_liveness_atau_antispoof_di_bawah_ambang(): void
    {
        [$employee, $token] = $this->readyEmployee();

        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload([
            'liveness_score' => 0.2,
        ]))->assertStatus(422)
            ->assertJsonPath('message', 'Skor liveness di bawah ambang batas. Sisa percobaan: 2.');

        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload([
            'antispoof_score' => 0.2,
        ]))->assertStatus(422)
            ->assertJsonPath('message', 'Skor anti-spoofing di bawah ambang batas. Sisa percobaan: 1.');

        $this->assertDatabaseCount('attendance_records', 0);
    }

    public function test_check_in_ditolak_bila_wajah_tidak_cocok_dengan_template(): void
    {
        [$employee, $token] = $this->readyEmployee();

        // Jarak Euclidean jauh di atas ambang 0.6
        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload([
            'face_embedding' => $this->embedding(0.5),
        ]))->assertStatus(422)
            ->assertJsonPath('message', 'Wajah tidak cocok dengan data pendaftaran. Sisa percobaan: 2.');

        $this->assertDatabaseCount('attendance_records', 0);
    }

    public function test_template_wajah_selalu_dimuat_dari_database_karyawan_terautentikasi(): void
    {
        $this->makeLocation();
        $employee = $this->makeEmployee();
        $other = $this->makeEmployee();

        $this->enroll($employee, 0.11);
        $this->enroll($other, 0.5);

        $token = $this->loginToken($employee);

        // Frontend mengirim embedding milik karyawan lain beserta employee_id karyawan lain
        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload([
            'employee_id' => $other->employee_id,
            'face_embedding' => $this->embedding(0.5),
        ]))->assertStatus(422)
            ->assertJsonPath('message', 'Wajah tidak cocok dengan data pendaftaran. Sisa percobaan: 2.');

        $this->assertDatabaseCount('attendance_records', 0);
    }

    public function test_percobaan_verifikasi_wajah_dibatasi_tiga_kali_per_hari(): void
    {
        [$employee, $token] = $this->readyEmployee();

        // Tiga kegagalan berturut-turut (liveness, antispoof, wajah tidak cocok)
        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload(['liveness_score' => 0.2]))
            ->assertStatus(422)
            ->assertJsonPath('message', 'Skor liveness di bawah ambang batas. Sisa percobaan: 2.');

        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload(['antispoof_score' => 0.2]))
            ->assertStatus(422)
            ->assertJsonPath('message', 'Skor anti-spoofing di bawah ambang batas. Sisa percobaan: 1.');

        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload(['face_embedding' => $this->embedding(0.5)]))
            ->assertStatus(422)
            ->assertJsonPath('message', 'Wajah tidak cocok dengan data pendaftaran. Tidak ada sisa percobaan verifikasi wajah untuk hari ini.');

        // Percobaan keempat ditolak walau payload valid
        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload())
            ->assertStatus(429);

        $this->assertDatabaseCount('attendance_records', 0);
    }

    public function test_verifikasi_berhasil_mereset_penghitung_percobaan(): void
    {
        [$employee, $token] = $this->readyEmployee();

        // Dua kali gagal, lalu berhasil: penghitung direset
        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload(['liveness_score' => 0.2]))
            ->assertStatus(422);
        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload(['liveness_score' => 0.2]))
            ->assertStatus(422)
            ->assertJsonPath('message', 'Skor liveness di bawah ambang batas. Sisa percobaan: 1.');
        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload())
            ->assertStatus(201);

        // Check-out gagal pertama memakai penghitung sendiri (aksi berbeda)
        $this->withToken($token)->postJson('/api/attendance/clock-out', $this->payload(['liveness_score' => 0.2]))
            ->assertStatus(422)
            ->assertJsonPath('message', 'Skor liveness di bawah ambang batas. Sisa percobaan: 2.');
    }

    public function test_check_in_kedua_di_hari_yang_sama_ditolak(): void
    {
        [$employee, $token] = $this->readyEmployee();

        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload())->assertStatus(201);
        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload())
            ->assertStatus(409)
            ->assertJsonPath('message', 'Anda sudah check-in hari ini.');

        $this->assertDatabaseCount('attendance_records', 1);
    }

    public function test_validasi_payload_clock_in(): void
    {
        [, $token] = $this->readyEmployee();

        $this->withToken($token)->postJson('/api/attendance/clock-in', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors([
                'latitude', 'longitude', 'accuracy', 'face_embedding', 'liveness_score', 'antispoof_score',
            ]);

        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload([
            'latitude' => 95,
            'longitude' => -200,
            'accuracy' => 0,
            'liveness_score' => 1.5,
            'antispoof_score' => -0.1,
            'face_embedding' => array_fill(0, 128, 0.5),
        ]))->assertStatus(422)->assertJsonValidationErrors([
            'latitude', 'longitude', 'accuracy', 'liveness_score', 'antispoof_score', 'face_embedding',
        ]);

        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload([
            'face_embedding' => array_fill(0, self::DIMENSION, 0),
        ]))->assertStatus(422)->assertJsonValidationErrors(['face_embedding']);

        $this->assertDatabaseCount('attendance_records', 0);
    }

    public function test_check_out_berhasil_dan_hanya_mengisi_check_out_time(): void
    {
        [$employee, $token] = $this->readyEmployee();

        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload())->assertStatus(201);
        $before = AttendanceRecord::firstOrFail();

        // Geser waktu check-in agar perubahan check_out_time terlihat jelas
        $checkInTime = now()->subHours(8);
        $before->forceFill(['check_in_time' => $checkInTime])->save();

        $response = $this->withToken($token)->postJson('/api/attendance/clock-out', $this->payload());

        $response->assertOk()
            ->assertJsonPath('message', 'Check-out berhasil.')
            ->assertJsonPath('data.employee_id', $employee->employee_id)
            ->assertJsonPath('data.status', 'normal');

        $this->assertNotNull($response->json('data.check_out_time'));

        $record = AttendanceRecord::firstOrFail();
        $this->assertNotNull($record->check_out_time);
        $this->assertSame($checkInTime->toDateTimeString(), $record->check_in_time->toDateTimeString());
        $this->assertEqualsWithDelta(1.0, (float) $record->check_in_face_similarity, 0.0001);

        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $employee->employee_id,
            'action' => 'attendance.clock_out',
            'target' => 'attendance:'.$record->id,
        ]);
    }

    public function test_check_out_ditolak_bila_belum_check_in_atau_sudah_check_out(): void
    {
        [$employee, $token] = $this->readyEmployee();

        $this->withToken($token)->postJson('/api/attendance/clock-out', $this->payload())
            ->assertStatus(409)
            ->assertJsonPath('message', 'Anda belum check-in hari ini.');

        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload())->assertStatus(201);
        $this->withToken($token)->postJson('/api/attendance/clock-out', $this->payload())->assertOk();
        $this->withToken($token)->postJson('/api/attendance/clock-out', $this->payload())
            ->assertStatus(409)
            ->assertJsonPath('message', 'Anda sudah check-out hari ini.');
    }

    public function test_check_out_tetap_memverifikasi_lokasi_dan_wajah(): void
    {
        [$employee, $token] = $this->readyEmployee();

        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload())->assertStatus(201);

        $this->withToken($token)->postJson('/api/attendance/clock-out', $this->payload([
            'latitude' => -6.2188,
        ]))->assertStatus(422);

        $this->withToken($token)->postJson('/api/attendance/clock-out', $this->payload([
            'face_embedding' => $this->embedding(0.5),
        ]))->assertStatus(422)
            ->assertJsonPath('message', 'Wajah tidak cocok dengan data pendaftaran. Sisa percobaan: 2.');

        $this->assertNull(AttendanceRecord::firstOrFail()->check_out_time);
    }

    public function test_absensi_hari_ini_kosong_sebelum_check_in_dan_berisi_setelahnya(): void
    {
        [$employee, $token] = $this->readyEmployee();

        $this->withToken($token)->getJson('/api/attendance/today')
            ->assertOk()
            ->assertJsonPath('data', null);

        $this->withToken($token)->postJson('/api/attendance/clock-in', $this->payload())->assertStatus(201);

        $this->withToken($token)->getJson('/api/attendance/today')
            ->assertOk()
            ->assertJsonPath('data.employee_id', $employee->employee_id)
            ->assertJsonPath('data.date', now()->toDateString())
            ->assertJsonPath('data.status', 'normal');
    }

    public function test_riwayat_absensi_hanya_milik_karyawan_dan_terbaru_lebih_dulu(): void
    {
        [$employee, $token] = $this->readyEmployee();
        $other = $this->makeEmployee();

        AttendanceRecord::create([
            'employee_id' => $employee->employee_id,
            'date' => now()->subDays(2)->toDateString(),
            'check_in_time' => now()->subDays(2),
            'status' => 'normal',
        ]);
        AttendanceRecord::create([
            'employee_id' => $employee->employee_id,
            'date' => now()->subDay()->toDateString(),
            'check_in_time' => now()->subDay(),
            'status' => 'late',
        ]);
        AttendanceRecord::create([
            'employee_id' => $other->employee_id,
            'date' => now()->subDay()->toDateString(),
            'check_in_time' => now()->subDay(),
            'status' => 'normal',
        ]);

        $response = $this->withToken($token)->getJson('/api/attendance/history?per_page=1');

        $response->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.per_page', 1)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.date', now()->subDay()->toDateString())
            ->assertJsonPath('data.0.status', 'late');

        $this->withToken($token)->getJson('/api/attendance/history')
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.date', now()->subDay()->toDateString())
            ->assertJsonPath('data.1.date', now()->subDays(2)->toDateString());
    }
}
