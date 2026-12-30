# Frontend

Aplikasi absensi Web + PWA (mobile-first). Semua halaman HTML dirender oleh React dari sumber di `src/` (satu bundel `assets/attendance-app/`).
Verifikasi wajah, anti-spoofing, dan liveness memakai `@vladmandic/human` v3.3.6 di browser
(library dan model disalin ke `vendor/human/`).

## Halaman
| File | Fungsi |
|---|---|
| `index.html` | Pengalih: ke `attendance.html` bila sudah login, selain itu ke `login.html` |
| `login.html` | Login email + kata sandi, verifikasi 2FA, pengaturan alamat server (React) |
| `activate.html` | Aktivasi akun via tautan undangan email, lalu lanjut ke pendaftaran wajah |
| `forgot-password.html` | Minta tautan reset kata sandi |
| `reset-password.html` | Atur kata sandi baru dari tautan email |
| `attendance.html` | Halaman React: ringkasan absensi hari ini, GPS/geofence, kamera + verifikasi wajah Human, check-in / check-out (PRD 6.8, 8.1) |
| `attendance-verify.html` | Layar React: ambil 3 foto (Selfie, Area Kerja, Bukti Aktivitas) + metadata GPS, lalu kirim absensi |
| `history.html` | Riwayat absensi pribadi (paginasi) |
| `profile.html` | Edit profil + foto, ganti kata sandi, 2FA, sesi aktif, logout, tautan admin |
| `face-enroll.html` | Pendaftaran wajah 3 pose (frontal, kiri, kanan) |
| `admin.html` | Panel admin: karyawan, lokasi, status wajah, rekap + CSV, anomali, audit log, pengaturan 2FA |

## Menjalankan
Halaman butuh HTTPS atau `localhost` agar kamera, GPS, dan service worker berjalan.

1. Jalankan backend:
   ```bash
   cd backend
   php artisan serve --port=8000
   ```
2. Jalankan server statis frontend (dari folder `frontend/`):
   ```bash
   npx serve . -l 5173
   ```
3. Pastikan origin `http://localhost:5173` ada di `CORS_ALLOWED_ORIGINS` backend
   dan `APP_URL` mengarah ke backend (`http://localhost:8000`).
4. Buka `http://localhost:5173/`. Bila backend berada di alamat lain, ubah lewat
   menu "Pengaturan server" di halaman login.

## Aset React
Sumber React + TypeScript + Tailwind ada di `src/`. Hasil build ditulis ke
`assets/attendance-app/` dan dipakai langsung oleh `attendance.html` serta
`attendance-verify.html`. Ubah sumber lalu jalankan:
```bash
cd frontend
npm install
npm run build
```
Untuk pengembangan dengan hot reload: `npm run dev` lalu buka
`http://localhost:5173/attendance-verify.html`.

## PWA
- `manifest.webmanifest` — nama, ikon SVG, `display: standalone`, warna tema.
- `sw.js` — cache kerangka aplikasi; permintaan API tidak pernah di-cache.
- Service worker didaftarkan otomatis dari `assets/js/common.js`.

## Produksi
Sajikan seluruh isi folder `frontend/` (kecuali `node_modules/`, `package*.json`,
`README.md`) lewat HTTPS. Bila frontend dan API berada di domain berbeda, isi
`CORS_ALLOWED_ORIGINS` di backend dan atur alamat API lewat menu "Pengaturan server"
di halaman login. Lebih mudah: satukan di satu domain, mis. frontend di `/` dan API
di `/api` melalui reverse proxy. Contoh konfigurasi ada di `../PANDUAN-DEPLOY.md`.

## Catatan keamanan
Token login disimpan di `localStorage` (PRD 6.2 mengizinkan httpOnly cookie atau
secure storage). Aplikasi harus selalu disajikan lewat HTTPS di produksi.

## File utama
- `assets/css/app.css` — gaya bersama seluruh halaman.
- `src/lib/` — API, alert, toast, navigasi bersama (port dari `common.js`).
- `src/auth/` — login, aktivasi, lupa & reset kata sandi.
- `src/attendance/` — halaman absensi: `AttendancePage.tsx`, `api.ts`, `geo.ts`, `face.ts`.
- `src/history/`, `src/profile/`, `src/face-enroll/`, `src/admin/` — riwayat, profil, pendaftaran wajah, panel admin.
- `assets/js/` — skrip halaman lama, tidak dipakai lagi oleh HTML (disimpan sebagai acuan).
- `src/attendance-verify/` — layar 3 foto React (form 3 foto + metadata GPS; mode demo bila endpoint belum diatur).
- `assets/js/history.js` — riwayat absensi.
- `assets/js/profile.js` — profil, 2FA, sesi.
- `assets/js/face-enroll.js` — pendaftaran 3 pose wajah.
- `assets/js/admin.js` — panel admin.
- `assets/js/human-engine.js` — inisialisasi Human, konfigurasi model.
- `assets/js/face-quality.js` — aturan kualitas & pose (tanpa dependensi browser).
- `assets/js/geo.js` — Haversine, lokasi terdekat, heuristik mock location.
- `vendor/human/` — `human.esm.js`, lisensi MIT, dan model: `blazeface`, `facemesh`, `faceres`, `antispoof`, `liveness`.
