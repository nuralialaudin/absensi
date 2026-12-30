<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel anomali absensi (keputusan Tahap 1, untuk endpoint
 * POST /api/admin/anomalies/{id}/resolve pada PRD Bagian 8).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('attendance_anomalies', function (Blueprint $table) {
            $table->id();
            $table->foreignId('attendance_record_id')
                ->constrained('attendance_records')
                ->cascadeOnDelete();
            $table->string('employee_id', 50);
            $table->string('type', 50);
            $table->text('description')->nullable();
            $table->enum('status', ['open', 'resolved'])->default('open');
            $table->text('resolution_note')->nullable();
            $table->string('resolved_by', 50)->nullable();
            $table->dateTime('resolved_at')->nullable();
            $table->timestamps();

            $table->foreign('employee_id')
                ->references('employee_id')
                ->on('employees')
                ->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('attendance_anomalies');
    }
};
