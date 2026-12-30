<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel log audit penarikan data oleh HRIS (PRD 7.5).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('hris_pull_logs', function (Blueprint $table) {
            $table->id();
            $table->dateTime('pulled_at');
            $table->dateTime('since');
            $table->dateTime('until');
            $table->unsignedInteger('record_count')->default(0);
            $table->string('source_ip', 45);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('hris_pull_logs');
    }
};
