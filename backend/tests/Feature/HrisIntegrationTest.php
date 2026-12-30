<?php

namespace Tests\Feature;

use App\Models\AttendanceRecord;
use App\Models\Employee;
use App\Models\HrisPullLog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;
use Tests\Traits\CreatesEmployees;

class HrisIntegrationTest extends TestCase
{
    use CreatesEmployees, RefreshDatabase;

    private const KEY = 'kunci-rahasia-hris-uji';

    protected function setUp(): void
    {
        parent::setUp();

        config(['services.hris.api_key' => self::KEY]);
    }

    private function hris(array $query = []): \Illuminate\Testing\TestResponse
    {
        $url = '/api/hris/attendance'.($query ? '?'.http_build_query($query) : '');

        return $this->flushHeaders()
            ->withHeaders(['X-API-Key' => self::KEY])
            ->getJson($url);
    }

    private function makeRecord(Employee $employee, string $checkInTime, array $overrides = []): AttendanceRecord
    {
        return AttendanceRecord::create(array_merge([
            'employee_id' => $employee->employee_id,
            'date' => substr($checkInTime, 0, 10),
            'check_in_time' => $checkInTime,
            'check_in_lat' => -6.2088,
            'check_in_lng' => 106.8456,
            'check_in_distance_m' => 15,
            'check_in_face_similarity' => 0.95,
            'check_in_liveness_score' => 0.92,
            'check_in_antispoof_score' => 0.94,
            'status' => 'normal',
        ], $overrides));
    }

    public function test_endpoint_hris_wajib_api_key_yang_benar(): void
    {
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);

        foreach (['/api/hris/attendance', '/api/hris/employees'] as $url) {
            // Tanpa header
            $this->flushHeaders()->getJson($url)->assertStatus(401);

            // API Key salah
            $this->flushHeaders()->withHeaders(['X-API-Key' => 'salah'])->getJson($url)->assertStatus(401);

            // Token karyawan tidak berlaku untuk endpoint HRIS
            $this->flushHeaders()->withToken($token)->getJson($url)->assertStatus(401);
        }

        // API Key belum dikonfigurasi (kosong) selalu ditolak
        config(['services.hris.api_key' => '']);
        $this->flushHeaders()->withHeaders(['X-API-Key' => self::KEY])->getJson('/api/hris/attendance')->assertStatus(401);
    }

    public function test_hris_dapat_menarik_absensi_inkremental_dengan_pagination_default(): void
    {
        $this->travelTo(Carbon::parse('2026-12-29 12:00:00'));

        $employee = $this->makeEmployee();
        $otherEmployee = $this->makeEmployee();
        $this->makeRecord($employee, '2026-12-28 08:00:00');
        $this->makeRecord($employee, '2026-12-29 08:00:00');
        $this->makeRecord($otherEmployee, '2026-12-29 09:00:00', [
            'check_out_time' => '2026-12-29 17:00:00',
            'status' => 'late',
        ]);

        $response = $this->hris([
            'since' => '2026-12-29T00:00:00+07:00',
            'until' => '2026-12-29 12:00:00',
        ]);

        $response->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.per_page', 100)
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.employee_id', $employee->employee_id)
            ->assertJsonPath('data.0.check_in_time', '2026-12-29T08:00:00+07:00')
            ->assertJsonPath('data.1.employee_id', $otherEmployee->employee_id)
            ->assertJsonPath('data.1.check_in_time', '2026-12-29T09:00:00+07:00')
            ->assertJsonPath('data.1.check_out_time', '2026-12-29T17:00:00+07:00')
            ->assertJsonPath('data.1.status', 'late');

        $log = HrisPullLog::firstOrFail();
        $this->assertSame('2026-12-29 00:00:00', $log->since->toDateTimeString());
        $this->assertSame('2026-12-29 12:00:00', $log->until->toDateTimeString());
        $this->assertSame('2026-12-29 12:00:00', $log->pulled_at->toDateTimeString());
        $this->assertSame(2, $log->record_count);
        $this->assertSame('127.0.0.1', $log->source_ip);
    }

    public function test_hris_dapat_meminta_halaman_berikutnya_dan_log_penarikan_tercatat(): void
    {
        $this->travelTo(Carbon::parse('2026-12-29 12:00:00'));

        $employee = $this->makeEmployee();
        $otherEmployee = $this->makeEmployee();
        $this->makeRecord($employee, '2026-12-29 08:00:00');
        $this->makeRecord($otherEmployee, '2026-12-29 09:00:00');

        $page1 = $this->hris(['per_page' => 1, 'page' => 1]);
        $page1->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.per_page', 1)
            ->assertJsonPath('meta.current_page', 1)
            ->assertJsonPath('data.0.check_in_time', '2026-12-29T08:00:00+07:00');

        $page2 = $this->hris(['per_page' => 1, 'page' => 2]);
        $page2->assertOk()
            ->assertJsonPath('data.0.check_in_time', '2026-12-29T09:00:00+07:00');

        $this->assertDatabaseCount('hris_pull_logs', 2);
        $this->assertSame([1, 1], HrisPullLog::orderBy('id')->pluck('record_count')->all());
    }

    public function test_tanpa_since_hris_mendapat_semua_data_dan_tanpa_until_sampai_sekarang(): void
    {
        $this->travelTo(Carbon::parse('2026-12-29 12:00:00'));

        $employee = $this->makeEmployee();
        $this->makeRecord($employee, '2026-12-27 08:00:00');
        $this->makeRecord($employee, '2026-12-29 08:00:00');

        $response = $this->hris();

        $response->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonCount(2, 'data');

        $log = HrisPullLog::firstOrFail();
        $this->assertSame('1970-01-01 00:00:00', $log->since->toDateTimeString());
        $this->assertSame('2026-12-29 12:00:00', $log->until->toDateTimeString());
        $this->assertSame(2, $log->record_count);
    }

    public function test_input_tanggal_saja_diperluas_ke_awal_dan_akhir_hari(): void
    {
        $this->travelTo(Carbon::parse('2026-12-30 12:00:00'));

        $employee = $this->makeEmployee();
        $otherEmployee = $this->makeEmployee();
        $this->makeRecord($employee, '2026-12-29 00:30:00');
        $this->makeRecord($otherEmployee, '2026-12-29 15:00:00');
        $this->makeRecord($employee, '2026-12-30 08:00:00');

        $response = $this->hris([
            'since' => '2026-12-29',
            'until' => '2026-12-29',
        ]);

        $response->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('data.0.check_in_time', '2026-12-29T00:30:00+07:00')
            ->assertJsonPath('data.1.check_in_time', '2026-12-29T15:00:00+07:00');

        $log = HrisPullLog::firstOrFail();
        $this->assertSame('2026-12-29 00:00:00', $log->since->toDateTimeString());
        $this->assertSame('2026-12-29 23:59:59', $log->until->toDateTimeString());
    }

    public function test_parameter_penarikan_hris_divalidasi(): void
    {
        $this->hris(['since' => 'bukan-tanggal'])->assertStatus(422)->assertJsonValidationErrors(['since']);
        $this->hris(['until' => 'bukan-tanggal'])->assertStatus(422)->assertJsonValidationErrors(['until']);
        $this->hris(['per_page' => 0])->assertStatus(422)->assertJsonValidationErrors(['per_page']);
        $this->hris(['per_page' => 501])->assertStatus(422)->assertJsonValidationErrors(['per_page']);
        $this->hris(['per_page' => 'banyak'])->assertStatus(422)->assertJsonValidationErrors(['per_page']);

        // until sebelum since
        $this->hris(['since' => '2026-12-29 10:00:00', 'until' => '2026-12-29 09:00:00'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['until']);

        $this->assertDatabaseCount('hris_pull_logs', 0);
    }

    public function test_hris_dapat_menarik_daftar_karyawan_secara_inkremental(): void
    {
        $this->travelTo(Carbon::parse('2026-12-29 12:00:00'));

        $older = $this->makeEmployee(['name' => 'Karyawan Lama']);
        $newer = $this->makeEmployee(['name' => 'Karyawan Baru']);

        // Atur updated_at secara eksplisit tanpa mengubah timestamp lain
        $older->timestamps = false;
        $older->forceFill(['updated_at' => Carbon::parse('2026-12-10 08:00:00')])->save();

        $newer->timestamps = false;
        $newer->forceFill(['updated_at' => Carbon::parse('2026-12-20 09:00:00')])->save();

        // Semua karyawan (tanpa parameter) dengan pagination default 100
        $all = $this->flushHeaders()
            ->withHeaders(['X-API-Key' => self::KEY])
            ->getJson('/api/hris/employees');

        $all->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.per_page', 100)
            ->assertJsonPath('data.0.employee_id', $older->employee_id)
            ->assertJsonPath('data.0.name', 'Karyawan Lama')
            ->assertJsonPath('data.1.name', 'Karyawan Baru');

        $row = $all->json('data.0');
        $this->assertSame(
            ['employee_id', 'name', 'email', 'phone', 'role', 'is_active', 'created_at', 'updated_at'],
            array_keys($row),
        );
        $this->assertArrayNotHasKey('password', $row);
        $this->assertArrayNotHasKey('invitation_token', $row);
        $this->assertArrayNotHasKey('reset_token', $row);

        // Inkremental berdasarkan updated_at
        $incremental = $this->flushHeaders()
            ->withHeaders(['X-API-Key' => self::KEY])
            ->getJson('/api/hris/employees?since=2026-12-15&until=2026-12-29&per_page=1');

        $incremental->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('meta.per_page', 1)
            ->assertJsonPath('data.0.employee_id', $newer->employee_id);

        $log = HrisPullLog::orderByDesc('id')->firstOrFail();
        $this->assertSame('2026-12-15 00:00:00', $log->since->toDateTimeString());
        // until berupa tanggal saja sehingga diperluas ke akhir hari
        $this->assertSame('2026-12-29 23:59:59', $log->until->toDateTimeString());
        $this->assertSame(1, $log->record_count);
        $this->assertSame('127.0.0.1', $log->source_ip);
    }
}
