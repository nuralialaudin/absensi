<?php

namespace App\Http\Requests\Face;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Validasi payload pendaftaran wajah (PRD 6.7, 8.1).
 * Frontend mengirim 3 embedding hasil ekstraksi Human di browser:
 * embedding_1 = frontal, embedding_2 = sisi kiri, embedding_3 = sisi kanan.
 */
class EnrollFaceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $dimension = (int) config('attendance.embedding_dimension', 1024);

        return [
            'model_version' => ['required', 'string', 'max:50'],
            'embedding_1' => ['required', 'array', 'size:'.$dimension],
            'embedding_1.*' => ['required', 'numeric'],
            'embedding_2' => ['required', 'array', 'size:'.$dimension],
            'embedding_2.*' => ['required', 'numeric'],
            'embedding_3' => ['required', 'array', 'size:'.$dimension],
            'embedding_3.*' => ['required', 'numeric'],
        ];
    }

    public function messages(): array
    {
        $dimension = (int) config('attendance.embedding_dimension', 1024);

        return [
            'model_version.required' => 'Versi model wajib diisi.',
            'model_version.max' => 'Versi model maksimal 50 karakter.',
            'embedding_1.required' => 'Embedding frontal wajib diisi.',
            'embedding_1.array' => 'Embedding frontal harus berupa array angka.',
            'embedding_1.size' => "Embedding frontal harus berisi {$dimension} angka.",
            'embedding_1.*.numeric' => 'Setiap nilai embedding frontal harus berupa angka.',
            'embedding_2.required' => 'Embedding sisi kiri wajib diisi.',
            'embedding_2.array' => 'Embedding sisi kiri harus berupa array angka.',
            'embedding_2.size' => "Embedding sisi kiri harus berisi {$dimension} angka.",
            'embedding_2.*.numeric' => 'Setiap nilai embedding sisi kiri harus berupa angka.',
            'embedding_3.required' => 'Embedding sisi kanan wajib diisi.',
            'embedding_3.array' => 'Embedding sisi kanan harus berupa array angka.',
            'embedding_3.size' => "Embedding sisi kanan harus berisi {$dimension} angka.",
            'embedding_3.*.numeric' => 'Setiap nilai embedding sisi kanan harus berupa angka.',
        ];
    }
}
