<?php

namespace App\Http\Requests\Hris;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Validasi parameter penarikan data oleh HRIS (PRD 4.3, 6.9).
 * Header X-API-Key diverifikasi oleh middleware VerifyHrisApiKey.
 */
class HrisPullRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'since' => ['nullable', 'date'],
            'until' => ['nullable', 'date'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:500'],
        ];
    }

    public function messages(): array
    {
        return [
            'since.date' => 'Parameter since harus berupa tanggal atau waktu yang valid.',
            'until.date' => 'Parameter until harus berupa tanggal atau waktu yang valid.',
            'per_page.integer' => 'Parameter per_page harus berupa angka.',
            'per_page.min' => 'Parameter per_page minimal 1.',
            'per_page.max' => 'Parameter per_page maksimal 500.',
        ];
    }
}
