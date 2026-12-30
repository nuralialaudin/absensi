<?php

namespace Tests\Traits;

use App\Models\Employee;
use Illuminate\Support\Str;

/**
 * Helper pembuatan data karyawan untuk feature test.
 */
trait CreatesEmployees
{
    protected function makeEmployee(array $overrides = []): Employee
    {
        static $counter = 0;
        $counter++;

        return Employee::create(array_merge([
            'employee_id' => 'EMP'.str_pad((string) $counter, 5, '0', STR_PAD_LEFT).strtoupper(Str::random(3)),
            'name' => 'Karyawan Uji',
            'email' => 'karyawan'.$counter.Str::lower(Str::random(6)).'@example.com',
            'phone' => '081234567890',
            'password' => 'rahasia123',
            'role' => 'employee',
            'is_active' => true,
        ], $overrides));
    }

    protected function loginToken(Employee $employee, string $password = 'rahasia123'): string
    {
        $response = $this->postJson('/api/auth/login', [
            'email' => $employee->email,
            'password' => $password,
        ]);

        $response->assertOk();

        return (string) $response->json('token');
    }
}
