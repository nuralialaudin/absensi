<?php

namespace App\Http\Requests\Attendance;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Validasi payload check-in / check-out (PRD 8.1).
 * PRD hanya mendefinisikan payload check-in. Check-out memakai payload yang sama
 * karena PRD 4.1.9 mewajibkan verifikasi lokasi + wajah untuk check-in dan check-out.
 * Template wajah tidak pernah diterima dari frontend; yang dikirim hanya embedding probe.
 */
class ClockRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $dimension = (int) config('attendance.embedding_dimension', 1024);

        return [
            'latitude' => ['required', 'numeric', 'between:-90,90'],
            'longitude' => ['required', 'numeric', 'between:-180,180'],
            'accuracy' => ['required', 'numeric', 'gt:0'],
            'face_embedding' => ['required', 'array', 'size:'.$dimension],
            'face_embedding.*' => ['required', 'numeric'],
            'liveness_score' => ['required', 'numeric', 'between:0,1'],
            'antispoof_score' => ['required', 'numeric', 'between:0,1'],
        ];
    }

    public function messages(): array
    {
        $dimension = (int) config('attendance.embedding_dimension', 1024);

        return [
            'latitude.required' => 'Latitude wajib diisi.',
            'latitude.numeric' => 'Latitude harus berupa angka.',
            'latitude.between' => 'Latitude harus di antara -90 dan 90.',
            'longitude.required' => 'Longitude wajib diisi.',
            'longitude.numeric' => 'Longitude harus berupa angka.',
            'longitude.between' => 'Longitude harus di antara -180 dan 180.',
            'accuracy.required' => 'Akurasi lokasi wajib diisi.',
            'accuracy.numeric' => 'Akurasi lokasi harus berupa angka.',
            'accuracy.gt' => 'Akurasi lokasi tidak valid.',
            'face_embedding.required' => 'Embedding wajah wajib diisi.',
            'face_embedding.array' => 'Embedding wajah harus berupa array angka.',
            'face_embedding.size' => "Embedding wajah harus berisi {$dimension} angka.",
            'face_embedding.*.numeric' => 'Setiap nilai embedding wajah harus berupa angka.',
            'liveness_score.required' => 'Skor liveness wajib diisi.',
            'liveness_score.numeric' => 'Skor liveness harus berupa angka.',
            'liveness_score.between' => 'Skor liveness harus di antara 0 dan 1.',
            'antispoof_score.required' => 'Skor anti-spoofing wajib diisi.',
            'antispoof_score.numeric' => 'Skor anti-spoofing harus berupa angka.',
            'antispoof_score.between' => 'Skor anti-spoofing harus di antara 0 dan 1.',
        ];
    }
}
