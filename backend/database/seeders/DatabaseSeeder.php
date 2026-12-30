<?php

namespace Database\Seeders;

use App\Models\TwoFactorSetting;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    /**
     * Isi data awal: satu baris kebijakan 2FA global (PRD 7.9).
     */
    public function run(): void
    {
        TwoFactorSetting::query()->firstOrCreate(
            ['id' => 1],
            [
                'mode' => 'disabled',
                'method' => 'totp',
                'otp_expiry_seconds' => 30,
            ],
        );
    }
}
