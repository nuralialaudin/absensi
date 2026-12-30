<?php

namespace App\Services;

use App\Models\AttendanceRecord;
use App\Models\Employee;
use App\Models\FaceEnrollment;
use App\Models\Location;
use App\Support\Geo;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Layanan absensi karyawan: check-in, check-out, absensi hari ini, dan riwayat (PRD 6.8).
 *
 * Urutan verifikasi check-in sesuai PRD 6.8:
 * 1. Geofence lokasi aktif
 * 2. Deteksi wajah (dilakukan di browser; backend menerima embedding probe)
 * 3. Anti-spoofing dan liveness terhadap ambang batas
 * 4. Pencocokan 1:1 dengan 3 template wajah dari database (jarak Euclidean <= ambang)
 * 5. Simpan catatan absensi
 */
class AttendanceService
{
    public function __construct(private readonly AuditService $audit)
    {
    }

    /**
     * Check-in karyawan pada tanggal hari ini.
     */
    public function clockIn(Employee $employee, array $data): AttendanceRecord
    {
        $date = now()->toDateString();

        if ($this->recordForDate($employee, $date) !== null) {
            abort(409, 'Anda sudah check-in hari ini.');
        }

        $locationCheck = $this->verifyLocation($data);
        $enrollment = $this->enrollmentFor($employee);
        $faceCheck = $this->verifyFace($employee, $enrollment, $data, 'clock-in', $date);

        $record = DB::transaction(function () use ($employee, $data, $date, $locationCheck, $faceCheck) {
            // Cegah dua permintaan bersamaan membuat dua baris untuk tanggal yang sama
            if ($this->recordForDate($employee, $date) !== null) {
                abort(409, 'Anda sudah check-in hari ini.');
            }

            return AttendanceRecord::create([
                'employee_id' => $employee->employee_id,
                'date' => $date,
                'check_in_time' => now(),
                'check_in_lat' => $data['latitude'],
                'check_in_lng' => $data['longitude'],
                'check_in_distance_m' => $locationCheck['distance_m'],
                // Skor kemiripan = 1 - jarak Euclidean, dibatasi 0..1 (1 = identik)
                'check_in_face_similarity' => $faceCheck['similarity'],
                'check_in_liveness_score' => round((float) $data['liveness_score'], 4),
                'check_in_antispoof_score' => round((float) $data['antispoof_score'], 4),
                // PRD tidak mendefinisikan aturan jam kerja untuk status "late",
                // sehingga check-in yang lolos selalu dicatat "normal".
                'status' => 'normal',
            ]);
        });

        $this->audit->log($employee->employee_id, 'attendance.clock_in', 'attendance:' . $record->id, [
            'date' => $date,
            'location_id' => $locationCheck['location']->id,
            'distance_m' => $locationCheck['distance_m'],
            'face_distance' => $faceCheck['distance'],
            'threshold_used' => $faceCheck['threshold_used'],
            'similarity' => $faceCheck['similarity'],
            'liveness_score' => round((float) $data['liveness_score'], 4),
            'antispoof_score' => round((float) $data['antispoof_score'], 4),
            'needs_manual_review' => $faceCheck['needs_manual_review'],
            'matched_dimensions' => $faceCheck['matched_dimensions'],
            'probe_norm' => $faceCheck['probe_norm'],
        ]);

        return $record;
    }

    /**
     * Check-out karyawan untuk catatan check-in hari ini.
     * PRD 7.4 tidak memiliki kolom koordinat/skor check-out, jadi hanya
     * check_out_time yang disimpan; detail verifikasi dicatat di audit log.
     */
    public function clockOut(Employee $employee, array $data): AttendanceRecord
    {
        $date = now()->toDateString();
        $record = $this->recordForDate($employee, $date);

        if ($record === null || $record->check_in_time === null) {
            abort(409, 'Anda belum check-in hari ini.');
        }

        if ($record->check_out_time !== null) {
            abort(409, 'Anda sudah check-out hari ini.');
        }

        $locationCheck = $this->verifyLocation($data);
        $enrollment = $this->enrollmentFor($employee);
        $faceCheck = $this->verifyFace($employee, $enrollment, $data, 'clock-out', $date);

        $record->forceFill(['check_out_time' => now()])->save();

        $this->audit->log($employee->employee_id, 'attendance.clock_out', 'attendance:' . $record->id, [
            'date' => $date,
            'location_id' => $locationCheck['location']->id,
            'distance_m' => $locationCheck['distance_m'],
            'face_distance' => $faceCheck['distance'],
            'threshold_used' => $faceCheck['threshold_used'],
            'similarity' => $faceCheck['similarity'],
            'liveness_score' => round((float) $data['liveness_score'], 4),
            'antispoof_score' => round((float) $data['antispoof_score'], 4),
            'needs_manual_review' => $faceCheck['needs_manual_review'],
            'matched_dimensions' => $faceCheck['matched_dimensions'],
            'probe_norm' => $faceCheck['probe_norm'],
        ]);

        return $record;
    }

    /**
     * Catatan absensi karyawan pada hari ini (null bila belum check-in).
     */
    public function today(Employee $employee): ?AttendanceRecord
    {
        return $this->recordForDate($employee, now()->toDateString());
    }

    /**
     * Riwayat absensi pribadi karyawan, terbaru lebih dulu.
     */
    public function history(Employee $employee, array $filters = []): LengthAwarePaginator
    {
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 15)));

        return AttendanceRecord::query()
            ->where('employee_id', $employee->employee_id)
            ->orderByDesc('date')
            ->paginate($perPage)
            ->withQueryString();
    }

    private function recordForDate(Employee $employee, string $date): ?AttendanceRecord
    {
        return AttendanceRecord::query()
            ->where('employee_id', $employee->employee_id)
            ->whereDate('date', $date)
            ->first();
    }

    /**
     * Pastikan karyawan sudah punya template wajah di database.
     */
    private function enrollmentFor(Employee $employee): FaceEnrollment
    {
        $enrollment = FaceEnrollment::query()
            ->where('employee_id', $employee->employee_id)
            ->first();

        if ($enrollment === null) {
            abort(422, 'Pendaftaran wajah belum tersedia. Lakukan pendaftaran wajah terlebih dahulu.');
        }

        return $enrollment;
    }

    /**
     * Verifikasi lokasi: akurasi GPS wajar dan berada dalam radius salah satu lokasi aktif.
     *
     * @return array{location: Location, distance_m: int}
     */
    private function verifyLocation(array $data): array
    {
        $accuracy = (float) $data['accuracy'];
        $maxAccuracy = (float) config('attendance.max_location_accuracy_m', 100);

        if ($accuracy > $maxAccuracy) {
            abort(422, "Akurasi lokasi terlalu rendah ({$accuracy} m). Maksimal {$maxAccuracy} m.");
        }

        $locations = Location::query()->where('status', 'active')->get();

        if ($locations->isEmpty()) {
            abort(422, 'Belum ada lokasi aktif untuk verifikasi.');
        }

        $latitude = (float) $data['latitude'];
        $longitude = (float) $data['longitude'];

        $nearest = null;
        $nearestDistance = PHP_FLOAT_MAX;

        foreach ($locations as $location) {
            $distance = Geo::distanceMeters(
                $latitude,
                $longitude,
                (float) $location->latitude,
                (float) $location->longitude,
            );

            if ($distance < $nearestDistance) {
                $nearest = $location;
                $nearestDistance = $distance;
            }
        }

        $distanceM = (int) round($nearestDistance);

        if ($nearestDistance > $nearest->radius_m) {
            abort(422, "Anda berada di luar radius lokasi \"{$nearest->name}\" (jarak {$distanceM} m, radius {$nearest->radius_m} m).");
        }

        return [
            'location' => $nearest,
            'distance_m' => $distanceM,
        ];
    }

    /**
     * Verifikasi wajah 1:1: anti-spoofing, liveness, lalu jarak Euclidean ter-normalisasi L2
     * terhadap 3 template DB. Tanpa batas maksimal percobaan (unlimited retry).
     *
     * @return array{
     *     distance: float,
     *     similarity: float,
     *     threshold_used: float,
     *     needs_manual_review: bool,
     *     matched_dimensions: int,
     *     probe_norm: float
     * }
     */
    private function verifyFace(
        Employee $employee,
        FaceEnrollment $enrollment,
        array $data,
        string $action,
        string $date,
    ): array {
        $cacheKey = "attendance:face-attempts:{$employee->employee_id}:{$date}:{$action}";
        $attempts = (int) Cache::get($cacheKey, 0);

        $minLiveness = (float) config('attendance.min_liveness_score', 0.0);
        $minAntiSpoof = (float) config('attendance.min_antispoof_score', 0.0);

        $needsManualReview = (float) $data['liveness_score'] < $minLiveness
            || (float) $data['antispoof_score'] < $minAntiSpoof;

        [$probe, $probeNorm] = $this->parseAndNormalizeEmbedding($data['face_embedding'], 'face_embedding');
        $probeDim = count($probe);

        $minDistance = PHP_FLOAT_MAX;
        $matchedDimensions = 0;

        foreach ([$enrollment->embedding_1, $enrollment->embedding_2, $enrollment->embedding_3] as $template) {
            if (!is_array($template) || count($template) !== $probeDim) {
                continue;
            }

            try {
                [$normalizedTemplate] = $this->parseAndNormalizeEmbedding($template, 'enrollment_embedding');
            } catch (ValidationException) {
                continue;
            }

            $matchedDimensions++;
            $distance = $this->euclideanDistance($probe, $normalizedTemplate);

            if ($distance < $minDistance) {
                $minDistance = $distance;
            }
        }

        $threshold = (float) config('attendance.face_match_threshold', 0.6);

        if ($matchedDimensions === 0 || $minDistance === PHP_FLOAT_MAX) {
            $this->registerFaceFailure(
                $cacheKey,
                $attempts,
                "Template wajah tidak kompatibel dengan data pendaftaran (dimensi probe: {$probeDim}).",
            );
        }

        if ($minDistance > $threshold) {
            $distanceRounded = round($minDistance, 4);
            $this->registerFaceFailure(
                $cacheKey,
                $attempts,
                "Wajah tidak cocok dengan data karyawan (jarak {$distanceRounded}, batas <= {$threshold}).",
            );
        }

        // Verifikasi berhasil: reset penghitung percobaan
        Cache::forget($cacheKey);

        return [
            'distance' => round($minDistance, 4),
            'similarity' => round(max(0.0, min(1.0, 1 - $minDistance)), 4),
            'threshold_used' => $threshold,
            'needs_manual_review' => $needsManualReview,
            'matched_dimensions' => $matchedDimensions,
            'probe_norm' => round($probeNorm, 4),
        ];
    }

    /**
     * Catat percobaan gagal untuk audit/diagnostik tanpa batas maksimal atau lock-out.
     */
    private function registerFaceFailure(
        string $cacheKey,
        int $attempts,
        string $message,
    ): never {
        $attempts++;
        Cache::put($cacheKey, $attempts, now()->endOfDay());

        abort(422, "{$message} (percobaan ke-{$attempts}, silakan ulangi).");
    }

    /**
     * Validasi array embedding lalu kembalikan vektor ter-normalisasi L2 beserta norma aslinya.
     *
     * @return array{0: array<int, float>, 1: float}
     */
    private function parseAndNormalizeEmbedding(mixed $raw, string $field): array
    {
        if (!is_array($raw) || $raw === []) {
            throw ValidationException::withMessages([
                $field => 'Embedding wajah harus berupa array angka yang tidak kosong.',
            ]);
        }

        $values = [];
        $sumSq = 0.0;

        foreach (array_values($raw) as $value) {
            if (!is_numeric($value) || !is_finite((float) $value)) {
                throw ValidationException::withMessages([
                    $field => 'Setiap nilai embedding wajah harus berupa angka yang valid.',
                ]);
            }

            $floatVal = (float) $value;
            $values[] = $floatVal;
            $sumSq += $floatVal * $floatVal;
        }

        $norm = sqrt($sumSq);

        if (!is_finite($norm) || $norm <= 1e-12) {
            throw ValidationException::withMessages([
                $field => 'Embedding wajah tidak valid (norma vektor nol).',
            ]);
        }

        $normalized = [];
        foreach ($values as $value) {
            $normalized[] = $value / $norm;
        }

        return [$normalized, $norm];
    }

    /**
     * Jarak Euclidean dua vektor embedding dengan panjang sama.
     *
     * @param  array<int, float>  $a
     * @param  array<int, float>  $b
     */
    private function euclideanDistance(array $a, array $b): float
    {
        $sum = 0.0;
        $count = count($a);

        for ($i = 0; $i < $count; $i++) {
            $diff = $a[$i] - $b[$i];
            $sum += $diff * $diff;
        }

        return sqrt($sum);
    }
}
