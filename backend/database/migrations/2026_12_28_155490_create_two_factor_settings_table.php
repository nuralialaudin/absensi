<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel kebijakan 2FA global (PRD 7.9). Hanya berisi satu baris pengaturan.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('two_factor_settings', function (Blueprint $table) {
            $table->id();
            $table->enum('mode', ['disabled', 'optional', 'required_admin', 'required_all'])
                ->default('disabled');
            $table->enum('method', ['totp', 'sms'])->default('totp');
            $table->unsignedInteger('otp_expiry_seconds')->default(30);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('two_factor_settings');
    }
};
