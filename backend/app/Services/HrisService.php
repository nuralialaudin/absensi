<?php

namespace App\Services;

use App\Models\AttendanceRecord;
use App\Models\Employee;
use App\Models\HrisPullLog;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

/**
 * Layanan penarikan data oleh HRIS (PRD 4.3, 6.9).
 * Aplikasi absensi hanya menyediakan endpoint baca; tidak pernah menghubungi HRIS.
 */
class HrisService
{
    private const DEFAULT_PER_PAGE = 100;

    private const MAX_PER_PAGE = 500;

    /**
     * Data absensi untuk rentang since/until, berdasarkan check_in_time.
     */
    public function attendance(array $filters, string $ip): LengthAwarePaginator
    {
        [$since, $until] = $this->resolveRange($filters);
        $perPage = $this->resolvePerPage($filters);

        $paginator = AttendanceRecord::query()
            ->where('check_in_time', '>=', $since->format('Y-m-d H:i:s'))
            ->where('check_in_time', '<=', $until->format('Y-m-d H:i:s'))
            ->orderBy('check_in_time')
            ->orderBy('id')
            ->paginate($perPage)
            ->withQueryString();

        $this->logPull($since, $until, $paginator->count(), $ip);

        return $paginator;
    }

    /**
     * Daftar karyawan untuk rentang since/until, berdasarkan updated_at (inkremental).
     */
    public function employees(array $filters, string $ip): LengthAwarePaginator
    {
        [$since, $until] = $this->resolveRange($filters);
        $perPage = $this->resolvePerPage($filters);

        $paginator = Employee::query()
            ->where('updated_at', '>=', $since->format('Y-m-d H:i:s'))
            ->where('updated_at', '<=', $until->format('Y-m-d H:i:s'))
            ->orderBy('updated_at')
            ->orderBy('id')
            ->paginate($perPage)
            ->withQueryString();

        $this->logPull($since, $until, $paginator->count(), $ip);

        return $paginator;
    }

    /**
     * Tentukan rentang waktu efektif.
     * - Tanpa since: semua data (sejak 1970-01-01).
     * - Tanpa until: sampai sekarang.
     * - Input tanggal saja (YYYY-MM-DD): since = awal hari, until = akhir hari.
     *
     * @return array{0: Carbon, 1: Carbon}
     */
    private function resolveRange(array $filters): array
    {
        $timezone = (string) config('app.timezone', 'UTC');

        $since = $this->parseDate($filters['since'] ?? null, $timezone, false)
            ?? Carbon::parse('1970-01-01 00:00:00', $timezone);
        $until = $this->parseDate($filters['until'] ?? null, $timezone, true)
            ?? now();

        if ($until->lt($since)) {
            throw ValidationException::withMessages([
                'until' => 'Tanggal akhir tidak boleh sebelum tanggal awal.',
            ]);
        }

        return [$since, $until];
    }

    private function parseDate(?string $value, string $timezone, bool $endOfDay): ?Carbon
    {
        if ($value === null || trim($value) === '') {
            return null;
        }

        $date = Carbon::parse($value, $timezone)->timezone($timezone);

        // Input hanya tanggal: perluas ke awal/akhir hari agar inklusif
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', trim($value)) === 1) {
            $endOfDay ? $date->endOfDay() : $date->startOfDay();
        }

        return $date;
    }

    private function resolvePerPage(array $filters): int
    {
        $perPage = (int) ($filters['per_page'] ?? self::DEFAULT_PER_PAGE);

        return max(1, min(self::MAX_PER_PAGE, $perPage));
    }

    /**
     * Catat setiap penarikan yang berhasil ke audit log penarikan (PRD 4.3.4, 7.5).
     */
    private function logPull(Carbon $since, Carbon $until, int $recordCount, string $ip): void
    {
        HrisPullLog::create([
            'pulled_at' => now(),
            'since' => $since,
            'until' => $until,
            'record_count' => $recordCount,
            'source_ip' => $ip,
        ]);
    }
}
