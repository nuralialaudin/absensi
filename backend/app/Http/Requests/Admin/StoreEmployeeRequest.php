<?php

namespace App\Http\Requests\Admin;

use App\Rules\PasswordPolicy;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreEmployeeRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->email)) {
            $this->merge(['email' => strtolower(trim($this->email))]);
        }

        if (is_string($this->employee_id)) {
            $this->merge(['employee_id' => trim($this->employee_id)]);
        }
    }

    public function rules(): array
    {
        return [
            'employee_id' => ['required', 'string', 'max:50', Rule::unique('employees', 'employee_id')],
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', Rule::unique('employees', 'email')],
            'phone' => ['nullable', 'string', 'max:30', 'regex:/^\+?[0-9]{9,15}$/'],
            'role' => ['required', Rule::in(['employee', 'admin'])],
            // Kata sandi opsional: bila diisi, akun langsung aktif tanpa undangan email
            'password' => ['nullable', 'string', new PasswordPolicy, 'confirmed'],
            'password_confirmation' => ['nullable', 'string'],
        ];
    }

    public function messages(): array
    {
        return [
            'employee_id.required' => 'ID karyawan wajib diisi.',
            'employee_id.unique' => 'ID karyawan sudah digunakan.',
            'name.required' => 'Nama wajib diisi.',
            'email.required' => 'Email wajib diisi.',
            'email.email' => 'Format email tidak valid.',
            'email.unique' => 'Email sudah digunakan.',
            'phone.regex' => 'Format nomor ponsel tidak valid.',
            'role.required' => 'Role wajib diisi.',
            'role.in' => 'Role tidak valid.',
            'password.confirmed' => 'Konfirmasi kata sandi tidak cocok.',
        ];
    }
}
