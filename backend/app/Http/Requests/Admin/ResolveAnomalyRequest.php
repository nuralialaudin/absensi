<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Validasi penyelesaian anomali absensi (PRD 4.2.8).
 */
class ResolveAnomalyRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'resolution_note' => ['required', 'string', 'max:1000'],
        ];
    }

    public function messages(): array
    {
        return [
            'resolution_note.required' => 'Catatan penyelesaian wajib diisi.',
            'resolution_note.max' => 'Catatan penyelesaian maksimal 1000 karakter.',
        ];
    }
}
