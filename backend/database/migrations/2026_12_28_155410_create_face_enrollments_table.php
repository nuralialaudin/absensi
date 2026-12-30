<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel template wajah karyawan (PRD 7.2).
 * Embedding dienkripsi di lapisan aplikasi (cast EncryptedJson).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('face_enrollments', function (Blueprint $table) {
            $table->id();
            $table->string('employee_id', 50)->unique();
            $table->json('embedding_1'); // foto frontal
            $table->json('embedding_2'); // sisi kiri 30-45 derajat
            $table->json('embedding_3'); // sisi kanan 30-45 derajat
            $table->string('model_version', 50);
            $table->dateTime('enrolled_at');

            $table->foreign('employee_id')
                ->references('employee_id')
                ->on('employees')
                ->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('face_enrollments');
    }
};
