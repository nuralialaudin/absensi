<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel karyawan (PRD 7.1). Tabel ini dipakai sebagai tabel pengguna utama,
 * bukan tabel "users" bawaan Laravel.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('employees', function (Blueprint $table) {
            $table->id();
            // ID karyawan (bukan primary key) dipakai sebagai kunci relasi antar tabel
            $table->string('employee_id', 50)->unique();
            $table->string('name');
            $table->string('email')->unique();
            $table->string('phone', 30)->nullable();
            // Kolom tambahan untuk fitur foto profil (PRD 4.1 butir 5)
            $table->string('profile_photo_path')->nullable();
            // Nullable karena akun baru mendapat kata sandi saat aktivasi undangan
            $table->string('password')->nullable();
            $table->enum('role', ['employee', 'admin'])->default('employee');
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('failed_login_attempts')->default(0);
            $table->dateTime('locked_until')->nullable();
            // Token disimpan dalam bentuk hash SHA-256 (64 karakter hex); disimpan NULL jika tidak ada
            $table->string('invitation_token', 64)->nullable()->index();
            $table->dateTime('invitation_expires_at')->nullable();
            $table->string('reset_token', 64)->nullable()->index();
            $table->dateTime('reset_expires_at')->nullable();
            // Penanda admin agar karyawan mendaftar ulang wajah (keputusan Tahap 1)
            $table->dateTime('reenroll_requested_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('employees');
    }
};
