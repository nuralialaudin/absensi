<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * Aturan kata sandi PRD: minimal 8 karakter, kombinasi huruf dan angka.
 */
class PasswordPolicy implements ValidationRule
{
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (
            ! is_string($value)
            || strlen($value) < 8
            || ! preg_match('/[A-Za-z]/', $value)
            || ! preg_match('/\d/', $value)
        ) {
            $fail('Kata sandi minimal 8 karakter dan harus berisi huruf dan angka.');
        }
    }
}
