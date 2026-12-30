<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateTwoFactorSettingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'mode' => ['required', Rule::in(['disabled', 'optional', 'required_admin', 'required_all'])],
            'method' => ['required', Rule::in(['totp', 'sms'])],
            'otp_expiry_seconds' => ['required', 'integer', 'min:10', 'max:900'],
        ];
    }

    public function messages(): array
    {
        return [
            'mode.required' => 'Mode 2FA wajib diisi.',
            'mode.in' => 'Mode 2FA tidak valid.',
            'method.required' => 'Metode 2FA wajib diisi.',
            'method.in' => 'Metode 2FA tidak valid.',
            'otp_expiry_seconds.required' => 'Masa berlaku OTP wajib diisi.',
            'otp_expiry_seconds.integer' => 'Masa berlaku OTP harus berupa angka.',
            'otp_expiry_seconds.min' => 'Masa berlaku OTP minimal 10 detik.',
            'otp_expiry_seconds.max' => 'Masa berlaku OTP maksimal 900 detik.',
        ];
    }
}
