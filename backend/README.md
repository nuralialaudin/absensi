# Backend — Absensi Edge (Laravel 12)

API untuk aplikasi absensi berbasis lokasi + wajah. Lihat `prd.md` di folder akar
proyek untuk acuan fitur, dan `PANDUAN-DEPLOY.md` untuk instalasi produksi.

## Kebutuhan
- PHP 8.2+ dengan ekstensi `pdo_mysql`, `mbstring`, `openssl`, `fileinfo`, `gd`/`imagick` (bila perlu)
- Composer 2
- MySQL 8

## Instalasi lokal
```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
# Buat database "absensi_edge" di MySQL, sesuaikan DB_* di .env
php artisan migrate --seed
php artisan storage:link
php artisan serve --port=8000
```

Akun admin awal dibuat oleh seeder (lihat `database/seeders`). Isi `HRIS_API_KEY`
di `.env` agar endpoint HRIS bisa dipakai. Untuk pengembangan frontend, pastikan
`CORS_ALLOWED_ORIGINS` memuat origin frontend (default `http://localhost:5173`).

## Tes
```bash
php artisan test
```
Tes memakai SQLite in-memory, `CACHE_STORE=array`, dan `MAIL_MAILER=array`
(lihat `phpunit.xml`); database MySQL tidak tersentuh.

## Ringkasan struktur
- `routes/api.php` — semua rute API (publik, karyawan, admin, HRIS).
- `app/Http/Middleware` — `ForceHttps`, `VerifyHrisApiKey`, `EnsureAdmin`, `EnsureEmployeeIsActive`, `UpdateSessionActivity`.
- `app/Http/Controllers` — controller API; `Admin/` untuk panel admin.
- `app/Http/Requests`, `app/Http/Resources` — validasi dan format respons.
- `app/Services` — logika bisnis (auth, absensi, wajah, 2FA, HRIS, audit).
- `app/Support/Geo.php` — Haversine dan geofence.
- `config/attendance.php` — ambang dan batas aturan absensi.
- `config/services.php` → `hris.api_key` — API Key HRIS.

## Produksi
Lihat `PANDUAN-DEPLOY.md` di folder akar proyek: `.env.production.example`, HTTPS,
trusted proxy, migrasi, cache konfigurasi, dan contoh konfigurasi web server.
