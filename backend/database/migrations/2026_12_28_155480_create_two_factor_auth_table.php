<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel data 2FA per karyawan (PRD 7.8).
 * Kolom "secret" disimpan terenkripsi (cast "encrypted" pada model).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('two_factor_auth', function (Blueprint $table) {
            $table->id();
            $table->string('employee_id', 50)->unique();
            $table->string('secret')->nullable();
            $table->enum('method', ['totp', 'sms'])->default('totp');
            $table->boolean('is_active')->default(false);
            $table->json('backup_codes')->nullable();
            $table->dateTime('activated_at')->nullable();

            $table->foreign('employee_id')
                ->references('employee_id')
                ->on('employees')
                ->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('two_factor_auth');
    }
};
