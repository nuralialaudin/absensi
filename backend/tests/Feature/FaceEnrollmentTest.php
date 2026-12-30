<?php

namespace Tests\Feature;

use App\Models\FaceEnrollment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;
use Tests\Traits\CreatesEmployees;

class FaceEnrollmentTest extends TestCase
{
    use CreatesEmployees, RefreshDatabase;

    private const DIMENSION = 1024;

    /** @return array<int, float> */
    private function embedding(float $seed): array
    {
        $values = [];
        for ($i = 0; $i < self::DIMENSION; $i++) {
            $values[] = round($seed + ($i / 10000), 6);
        }

        return $values;
    }

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'model_version' => 'human-3.3.6/faceres',
            'embedding_1' => $this->embedding(0.11),
            'embedding_2' => $this->embedding(0.22),
            'embedding_3' => $this->embedding(0.33),
        ], $overrides);
    }

    public function test_tamu_tidak_dapat_mendaftarkan_wajah(): void
    {
        $this->postJson('/api/face/enroll', $this->payload())->assertStatus(401);
    }

    public function test_karyawan_dapat_mendaftarkan_tiga_template_wajah_terenkripsi(): void
    {
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);

        $response = $this->withToken($token)->postJson('/api/face/enroll', $this->payload());

        $response->assertStatus(201)
            ->assertJsonPath('message', 'Pendaftaran wajah berhasil.')
            ->assertJsonPath('data.employee_id', $employee->employee_id)
            ->assertJsonPath('data.model_version', 'human-3.3.6/faceres')
            ->assertJsonPath('data.templates_count', 3)
            ->assertJsonMissingPath('data.embedding_1');

        $this->assertDatabaseCount('face_enrollments', 1);
        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $employee->employee_id,
            'action' => 'face.enrolled',
            'target' => $employee->employee_id,
        ]);

        // Profil kini menandai wajah sudah terdaftar (dipakai pengarahan setelah login)
        $this->withToken($token)->getJson('/api/profile')
            ->assertOk()
            ->assertJsonPath('data.face_registered', true);

        // Data mentah di database terenkripsi, bukan JSON embedding biasa
        $raw = (string) DB::table('face_enrollments')->value('embedding_1');
        $this->assertStringContainsString('ciphertext', $raw);
        $this->assertStringNotContainsString('0.1100', $raw);

        // Dekripsi lewat model mengembalikan nilai embedding awal
        $enrollment = FaceEnrollment::firstOrFail();
        $this->assertCount(self::DIMENSION, $enrollment->embedding_1);
        $this->assertEqualsWithDelta(0.11, $enrollment->embedding_1[0], 0.000001);
        $this->assertEqualsWithDelta(0.33, $enrollment->embedding_3[0], 0.000001);
    }

    public function test_payload_embedding_tidak_valid_ditolak(): void
    {
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);

        // Tanpa embedding
        $this->withToken($token)->postJson('/api/face/enroll', [
            'model_version' => 'human-3.3.6/faceres',
        ])->assertStatus(422)->assertJsonValidationErrors(['embedding_1', 'embedding_2', 'embedding_3']);

        // Dimensi salah
        $this->withToken($token)->postJson('/api/face/enroll', $this->payload([
            'embedding_2' => array_fill(0, 128, 0.5),
        ]))->assertStatus(422)->assertJsonValidationErrors(['embedding_2']);

        // Ada nilai bukan angka
        $bad = $this->embedding(0.5);
        $bad[10] = 'bukan-angka';
        $this->withToken($token)->postJson('/api/face/enroll', $this->payload([
            'embedding_3' => $bad,
        ]))->assertStatus(422)->assertJsonValidationErrors(['embedding_3.10']);

        // Versi model kosong
        $this->withToken($token)->postJson('/api/face/enroll', $this->payload([
            'model_version' => '',
        ]))->assertStatus(422)->assertJsonValidationErrors(['model_version']);

        // Embedding nol semua dianggap tidak valid
        $this->withToken($token)->postJson('/api/face/enroll', $this->payload([
            'embedding_1' => array_fill(0, self::DIMENSION, 0),
        ]))->assertStatus(422)->assertJsonValidationErrors(['embedding_1']);

        $this->assertDatabaseCount('face_enrollments', 0);
    }

    public function test_pendaftaran_ulang_mengganti_template_dan_menghapus_penanda_reenroll(): void
    {
        $employee = $this->makeEmployee();
        $token = $this->loginToken($employee);

        $this->withToken($token)->postJson('/api/face/enroll', $this->payload())->assertStatus(201);

        $employee->forceFill(['reenroll_requested_at' => now()])->save();

        $response = $this->withToken($token)->postJson('/api/face/enroll', $this->payload([
            'model_version' => 'human-3.4.0/faceres',
            'embedding_1' => $this->embedding(0.44),
        ]));

        $response->assertOk()
            ->assertJsonPath('message', 'Pendaftaran ulang wajah berhasil.')
            ->assertJsonPath('data.model_version', 'human-3.4.0/faceres');

        $this->assertDatabaseCount('face_enrollments', 1);
        $this->assertNull($employee->fresh()->reenroll_requested_at);

        $enrollment = FaceEnrollment::firstOrFail();
        $this->assertEqualsWithDelta(0.44, $enrollment->embedding_1[0], 0.000001);

        $this->assertDatabaseHas('audit_logs', [
            'employee_id' => $employee->employee_id,
            'action' => 'face.enrolled',
        ]);
    }

    public function test_template_selalu_terikat_ke_karyawan_terautentikasi(): void
    {
        $employee = $this->makeEmployee();
        $other = $this->makeEmployee();
        $token = $this->loginToken($employee);

        // Frontend mencoba menyisipkan employee_id karyawan lain
        $this->withToken($token)->postJson('/api/face/enroll', $this->payload([
            'employee_id' => $other->employee_id,
        ]))->assertStatus(201);

        $this->assertDatabaseHas('face_enrollments', ['employee_id' => $employee->employee_id]);
        $this->assertDatabaseMissing('face_enrollments', ['employee_id' => $other->employee_id]);
    }
}
