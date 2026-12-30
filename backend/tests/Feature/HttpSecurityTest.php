<?php

namespace Tests\Feature;

use Tests\TestCase;

/**
 * Pemeriksaan konfigurasi HTTPS wajib dan trusted proxy.
 */
class HttpSecurityTest extends TestCase
{
    public function test_permintaan_http_ditolak_saat_force_https_aktif(): void
    {
        config(['app.force_https' => true, 'app.trusted_proxies' => '']);

        $this->getJson('/api/hris/employees')
            ->assertStatus(403)
            ->assertJson(['message' => 'Koneksi harus menggunakan HTTPS.']);
    }

    public function test_header_forwarded_proto_dipercaya_bila_proxy_terdaftar(): void
    {
        config(['app.force_https' => true, 'app.trusted_proxies' => '127.0.0.1']);

        // Lolos middleware HTTPS, lalu ditolak oleh pemeriksaan API Key HRIS (401)
        $this->withHeaders(['X-Forwarded-Proto' => 'https'])
            ->getJson('/api/hris/employees')
            ->assertStatus(401)
            ->assertJson(['message' => 'API Key tidak valid.']);
    }

    public function test_header_forwarded_proto_diabaikan_bila_tanpa_proxy_terdaftar(): void
    {
        config(['app.force_https' => true, 'app.trusted_proxies' => '']);

        $this->withHeaders(['X-Forwarded-Proto' => 'https'])
            ->getJson('/api/hris/employees')
            ->assertStatus(403);
    }
}
