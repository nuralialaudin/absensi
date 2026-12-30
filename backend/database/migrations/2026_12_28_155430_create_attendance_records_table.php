<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel catatan absensi harian (PRD 7.4).
 * Satu baris untuk satu karyawan pada satu tanggal.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('attendance_records', function (Blueprint $table) {
            $table->id();
            $table->string('employee_id', 50);
            $table->date('date');
            $table->dateTime('check_in_time')->nullable();
            $table->dateTime('check_out_time')->nullable();
            $table->decimal('check_in_lat', 10, 7)->nullable();
            $table->decimal('check_in_lng', 10, 7)->nullable();
            $table->unsignedInteger('check_in_distance_m')->nullable();
            $table->decimal('check_in_face_similarity', 5, 4)->nullable();
            $table->decimal('check_in_liveness_score', 5, 4)->nullable();
            $table->decimal('check_in_antispoof_score', 5, 4)->nullable();
            $table->enum('status', ['normal', 'late', 'absent', 'leave'])->default('normal');

            $table->unique(['employee_id', 'date']);
            $table->foreign('employee_id')
                ->references('employee_id')
                ->on('employees')
                ->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('attendance_records');
    }
};
