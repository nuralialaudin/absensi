<?php

namespace App\Console\Commands;

use App\Models\Employee;
use App\Rules\PasswordPolicy;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

/**
 * Membuat akun admin aktif dari CLI (dipakai saat instalasi awal).
 * Panel admin hanya bisa diakses oleh akun dengan role "admin", sehingga
 * akun admin pertama harus dibuat lewat perintah ini.
 */
class CreateAdminCommand extends Command
{
    protected $signature = 'absensi:create-admin
        {email : Email admin}
        {--employee-id= : ID karyawan (kosong = dibuat otomatis)}
        {--name= : Nama lengkap (kosong = diminta)}
        {--password= : Kata sandi (kosong = diminta secara tersembunyi)}';

    protected $description = 'Buat akun admin aktif untuk aplikasi absensi';

    public function handle(): int
    {
        $email = strtolower(trim((string) $this->argument('email')));
        $name = trim((string) $this->option('name'));
        $password = (string) $this->option('password');
        $employeeId = trim((string) $this->option('employee-id'));

        if ($name === '') {
            $name = trim((string) $this->ask('Nama lengkap admin'));
        }

        if ($password === '') {
            $password = (string) $this->secret('Kata sandi (min. 8 karakter, huruf + angka)');
            $confirm = (string) $this->secret('Ulangi kata sandi');

            if ($password !== $confirm) {
                $this->error('Konfirmasi kata sandi tidak cocok.');

                return self::FAILURE;
            }
        }

        if ($employeeId === '') {
            do {
                $employeeId = 'ADM-'.Str::upper(Str::random(6));
            } while (Employee::query()->where('employee_id', $employeeId)->exists());
        }

        $validator = Validator::make([
            'employee_id' => $employeeId,
            'name' => $name,
            'email' => $email,
            'password' => $password,
        ], [
            'employee_id' => ['required', 'string', 'max:50', 'unique:employees,employee_id'],
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:employees,email'],
            'password' => ['required', 'string', new PasswordPolicy],
        ], [
            'email.required' => 'Email wajib diisi.',
            'email.email' => 'Format email tidak valid.',
            'email.unique' => 'Email sudah terdaftar.',
            'employee_id.unique' => 'ID karyawan sudah dipakai.',
            'employee_id.max' => 'ID karyawan maksimal 50 karakter.',
            'name.required' => 'Nama wajib diisi.',
            'name.max' => 'Nama maksimal 255 karakter.',
            'password.required' => 'Kata sandi wajib diisi.',
        ]);

        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $message) {
                $this->error($message);
            }

            return self::FAILURE;
        }

        // Cast "hashed" pada model Employee meng-hash kata sandi secara otomatis.
        $employee = Employee::create([
            'employee_id' => $employeeId,
            'name' => $name,
            'email' => $email,
            'phone' => null,
            'password' => $password,
            'role' => 'admin',
            'is_active' => true,
        ]);

        $this->info("Admin dibuat: {$employee->employee_id} <{$employee->email}>");

        return self::SUCCESS;
    }
}
