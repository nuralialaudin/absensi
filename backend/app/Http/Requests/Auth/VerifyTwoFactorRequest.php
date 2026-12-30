<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;

class VerifyTwoFactorRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            // Untuk verifikasi saat login
            'challenge_token' => ['nullable', 'string', 'max:100'],
            // Kode TOTP 6 digit atau kode cadangan
            'code' => ['required', 'string', 'max:20'],
        ];
    }

    public function messages(): array
    {
        return [
            'code.required' => 'Kode 2FA wajib diisi.',
        ];
    }
}
