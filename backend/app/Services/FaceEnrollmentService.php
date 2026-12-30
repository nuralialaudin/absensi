<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\FaceEnrollment;
use Illuminate\Validation\ValidationException;

/**
 * Layanan pendaftaran wajah karyawan (PRD 6.7).
 * Backend hanya menerima embedding hasil ekstraksi Human di browser.
 * Template selalu dimuat/dikaitkan berdasarkan employee_id terautentikasi,
 * bukan dari data karyawan lain yang dikirim frontend.
 */
class FaceEnrollmentService
{
    public function __construct(private readonly AuditService $audit) {}

    /**
     * Simpan (atau ganti) 3 template embedding untuk karyawan yang login.
     *
     * @return array{enrollment: FaceEnrollment, reenrolled: bool}
     */
    public function enroll(Employee $employee, array $data): array
    {
        $dimension = (int) config('attendance.embedding_dimension', 1024);

        $embeddings = [];
        foreach (['embedding_1', 'embedding_2', 'embedding_3'] as $key) {
            $values = $this->normalizeEmbedding($data[$key] ?? null, $key, $dimension);
            $embeddings[$key] = $values;
        }

        $isReenroll = $employee->reenroll_requested_at !== null;

        $enrollment = FaceEnrollment::query()->updateOrCreate(
            ['employee_id' => $employee->employee_id],
            [
                'embedding_1' => $embeddings['embedding_1'],
                'embedding_2' => $embeddings['embedding_2'],
                'embedding_3' => $embeddings['embedding_3'],
                'model_version' => trim((string) $data['model_version']),
                'enrolled_at' => now(),
            ],
        );

        // Pendaftaran ulang selesai: hapus penanda permintaan dari admin
        if ($isReenroll) {
            $employee->forceFill(['reenroll_requested_at' => null])->save();
        }

        $this->audit->log($employee->employee_id, 'face.enrolled', $employee->employee_id, [
            'model_version' => $enrollment->model_version,
            'dimension' => $dimension,
            'reenrolled' => $isReenroll,
        ]);

        return [
            'enrollment' => $enrollment,
            'reenrolled' => $isReenroll,
        ];
    }

    public function hasEnrollment(Employee $employee): bool
    {
        return FaceEnrollment::query()->where('employee_id', $employee->employee_id)->exists();
    }

    /**
     * Pastikan embedding berupa daftar angka hingga dan panjangnya sesuai model.
     *
     * @return array<int, float>
     */
    private function normalizeEmbedding(mixed $raw, string $key, int $dimension): array
    {
        if (! is_array($raw) || count($raw) !== $dimension) {
            throw ValidationException::withMessages([
                $key => "Embedding harus berisi {$dimension} angka.",
            ]);
        }

        $values = [];
        foreach (array_values($raw) as $value) {
            if (! is_numeric($value) || ! is_finite((float) $value)) {
                throw ValidationException::withMessages([
                    $key => 'Setiap nilai embedding harus berupa angka yang valid.',
                ]);
            }

            $values[] = (float) $value;
        }

        // Embedding nol semua berarti tidak ada wajah yang valid
        if (array_reduce($values, fn (float $carry, float $v) => $carry + abs($v), 0.0) === 0.0) {
            throw ValidationException::withMessages([
                $key => 'Embedding tidak valid (semua nilai nol).',
            ]);
        }

        return $values;
    }
}
