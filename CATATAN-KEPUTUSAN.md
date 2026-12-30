# Catatan Keputusan dan Celah PRD

Dokumen ini mencatat keputusan yang diambil saat bagian PRD ambigu atau belum
dirinci, serta celah PRD yang masih terbuka. Acuan tetap `prd.md`.

## Celah PRD
1. **Bagian 9 tidak ada.** `prd.md` berhenti di Bagian 8.1 (payload check-in).
   Desain halaman, panduan deploy, dan kriteria penerimaan tidak dirinci.
2. **Payload check-out tidak ada.** Hanya check-in yang dicontohkan. Check-out
   memakai payload yang sama dengan check-in; yang disimpan hanya `check_out_time`,
   sedangkan detail verifikasi (jarak, skor wajah, GPS) dicatat di audit log.
3. **Tidak ada kolom check-out selain waktu.** Tabel `attendance_records` (PRD 7.4)
   tidak memuat koordinat/skor check-out, sehingga tidak ditambahkan.
4. **Ambang numerik tidak disebut.** PRD hanya menyebut ambang jarak wajah 0,6.
   Nilai liveness, anti-spoofing, dan akurasi GPS ditetapkan di `config/attendance.php`
   (bawaan 0,5 / 0,5 / 100 meter) dan dapat diubah lewat `.env`.
5. **Aturan status `late`, `absent`, `leave` tidak dirinci.** Check-in selalu
   menghasilkan status `normal`. Status lain tetap didukung di database, rekap, dan
   filter, tetapi belum ada proses yang mengisinya otomatis.
6. **Pembuat anomali absensi tidak ada.** Endpoint admin untuk menyelesaikan anomali
   (`POST /api/admin/anomalies/{id}/resolve`) dan tabelnya tersedia, tetapi PRD tidak
   merinci proses yang membuat baris anomali.
7. **Inkremental HRIS untuk absensi.** Tabel `attendance_records` tidak punya
   `updated_at`, jadi penarikan absensi memakai rentang `since`/`until` atas
   `check_in_time`. Penarikan karyawan memakai `updated_at`. Batas `per_page` 500.
8. **2FA via SMS tidak didukung.** PRD 5.1 menyebut OTP SMS (5 menit), tetapi
   implementasi hanya TOTP (aplikasi authenticator). Pengaturan `method` dan
   `otp_expiry_seconds` tetap ada di database.
9. **Deteksi mock location.** Browser tidak dapat memastikan lokasi palsu. Frontend
   hanya memakai heuristik (akurasi mencurigakan, koordinat tidak berubah, dsb.)
   sebelum mengirim ke server.
10. **Admin pertama.** PRD tidak menjelaskan cara membuat admin awal karena panel
    admin hanya bisa diakses admin. Ditambahkan perintah `php artisan absensi:create-admin`.

## Keputusan teknis
- **Relasi antar tabel** memakai `employees.employee_id` (VARCHAR), bukan `id`.
- **Hapus karyawan** berarti menonaktifkan akun dan mencabut semua sesi, bukan hapus
  permanen, agar riwayat absensi dan audit tetap utuh.
- **Tabel tambahan:** `attendance_anomalies` (untuk fitur penanganan anomali) dan
  kolom `profile_photo_path` di `employees` (untuk foto profil).
- **Token undangan dan reset** disimpan sebagai hash SHA-256; token asli hanya ada di
  email. **Embedding wajah** dan **secret TOTP** disimpan terenkripsi (cast
  `EncryptedJson`), memakai `APP_KEY`.
- **Percobaan wajah** maksimal 3 kali per karyawan per tanggal per aksi (check-in dan
  check-out terpisah), dihitung di cache dan direset setelah berhasil; percobaan
  berikutnya ditolak 429.
- **Kode status:** sudah check-in / belum check-in / sudah check-out → 409; di luar
  geofence, akurasi GPS buruk, wajah belum terdaftar, skor rendah, atau wajah tidak
  cocok → 422.
- **`check_in_distance_m`** adalah jarak ke lokasi aktif terdekat.
- **Karyawan mendaftar ulang wajah** (dipicu admin): pada login berikutnya karyawan
  diarahkan ke `face-enroll.html`; `EmployeeResource` memuat `face_registered`.
- **Rekap absensi** bawaan menampilkan bulan berjalan sampai hari ini; ekspor CSV
  memakai UTF-8 BOM dan dicatat di audit log (`attendance.exported`).
- **Penyelesaian anomali** wajib menyertakan `resolution_note` (maks. 1000 karakter);
  anomali yang sudah selesai → 409.
- **Rate limit** (per menit kecuali disebut lain, per pengguna atau IP): API umum 60,
  login 20, lupa password 3/jam per email, reset password 5, aktivasi 10, 2FA 10,
  absensi 20, pendaftaran wajah 10, HRIS 60.
- **Keamanan:** kata sandi di-hash (bcrypt), HTTPS wajib lewat `APP_FORCE_HTTPS`
  (didukung `TRUSTED_PROXIES` untuk reverse proxy), API Key HRIS dibandingkan dengan
  `hash_equals`, rate limit di semua endpoint sensitif, password/kredensial tidak
  pernah dikembalikan di respons.
- **Token login frontend** disimpan di `localStorage` (PRD 6.2 mengizinkan httpOnly
  cookie atau secure storage). Karena itu frontend wajib disajikan lewat HTTPS.
- **Zona waktu** `Asia/Jakarta`; input tanggal HRIS tanpa jam diperluas ke awal/akhir
  hari, input ISO 8601 dikonversi ke `Asia/Jakarta`.
- **Login gagal** mengembalikan pesan umum "Email atau kata sandi salah"; akun
  terkunci 15 menit setelah 5 kali gagal.
- **PWA:** tanpa langkah build, ikon SVG, service worker tidak pernah meng-cache
  permintaan API maupun metode non-GET.
