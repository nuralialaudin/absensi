# PRD — Aplikasi Absensi Berbasis Lokasi + Wajah (Web + PWA)

## 1. Ringkasan Produk

Aplikasi absensi mandiri untuk karyawan, berbasis lokasi (geofence) dan verifikasi wajah 1:1 dengan anti-spoofing + liveness. Aplikasi berjalan sebagai Web + PWA (responsif, dapat di-install di ponsel). Data absensi disimpan di database aplikasi sendiri. HRIS internal menarik data secara berkala melalui API (satu arah, tanpa VPN, tanpa IP publik).

Batasan inti: HRIS berada di LAN internal, tanpa IP publik, tanpa VPN, tanpa port masuk. Aplikasi absensi tidak menginisiasi permintaan apa pun ke HRIS.

## 2. Pengguna Sasaran

| Peran         | Deskripsi                           | Kebutuhan Inti                                                    |
| ------------- | ----------------------------------- | ----------------------------------------------------------------- |
| Karyawan      | Staf yang check-in/check-out harian | Check-in cepat, verifikasi lokasi, verifikasi wajah, kelola akun  |
| Admin Absensi | Personel HR                         | Kelola lokasi, karyawan, pantau pendaftaran wajah, rekap, anomali |
| HRIS (sistem) | Sistem HR internal                  | Tarik data absensi via API secara berkala                         |

## 3. Stack Teknologi

| Komponen             | Teknologi                                                            |
| -------------------- | -------------------------------------------------------------------- |
| Frontend             | Web + PWA (HTML/CSS/JS atau framework pilihan), responsive           |
| Verifikasi Wajah     | @vladmandic/human (MIT License) — embedding, anti-spoofing, liveness |
| Backend              | Laravel (PHP)                                                        |
| Database             | MySQL                                                                |
| Autentikasi API HRIS | API Key (header X-API-Key)                                           |
| Email                | SMTP (undangan, reset password, notifikasi)                          |
| 2FA                  | TOTP (authenticator app), opsional SMS OTP                           |

## 4. Fitur Inti

### 4.1 Sisi Karyawan

1. Login (email + kata sandi), dengan 2FA jika diaktifkan.
2. Lupa password / reset password via email.
3. Aktivasi akun via undangan email.
4. Ganti password.
5. Edit profil (nama, email, nomor ponsel, foto profil).
6. Manajemen sesi (lihat sesi aktif, logout semua perangkat).
7. Aktivasi/nonaktivasi 2FA (jika kebijakan opsional).
8. Pendaftaran wajah: ambil 3 foto (frontal, sisi kiri, sisi kanan), ekstrak embedding, simpan.
9. Check-in / check-out: verifikasi lokasi (geofence) + verifikasi wajah (1:1 + anti-spoofing + liveness).
10. Melihat riwayat absensi pribadi.
11. Logout.

### 4.2 Sisi Admin

1. Login, logout, ganti password, edit profil, 2FA.
2. Manajemen karyawan: tambah, edit, nonaktifkan, hapus, kirim ulang undangan.
3. Manajemen lokasi (geofence): nama, latitude, longitude, radius (meter), status aktif/nonaktif.
4. Memantau status pendaftaran wajah karyawan (sudah/belum).
5. Memicu pendaftaran ulang wajah.
6. Rekap absensi harian/bulanan.
7. Ekspor data (Excel/CSV).
8. Penanganan anomali (kompensasi, pembatalan).
9. Manajemen sesi (paksa logout sesi karyawan).
10. Melihat audit log aktivitas.
11. **Pengaturan 2FA**: mode (nonaktif/opsional/wajib admin/wajib semua), metode (TOTP/SMS), masa berlaku OTP, reset 2FA karyawan.

### 4.3 Sisi Integrasi (HRIS)

1. Endpoint API kueri data absensi (autentikasi API Key).
2. Dukungan penarikan inkremental berdasarkan since/until.
3. Pagination (per_page default 100).
4. Log audit penarikan.

## 5. Two-Factor Authentication (2FA) — Opsional, Diatur Admin

### 5.1 Pengaturan 2FA (Admin)

Admin dapat mengatur kebijakan 2FA melalui panel admin:

1. Mode 2FA: nonaktif / opsional (pengguna dapat mengaktifkan sendiri) / wajib untuk role admin / wajib untuk semua.
2. Metode 2FA: TOTP (authenticator app seperti Google Authenticator) — default; SMS OTP (opsional, memerlukan gateway SMS).
3. Masa berlaku kode OTP: default 30 detik (TOTP) atau 5 menit (SMS).
4. Kode cadangan (backup codes): 8 kode sekali pakai, diberikan saat aktivasi 2FA.

### 5.2 Aktivasi 2FA (Karyawan/Admin)

Jika kebijakan 2FA "opsional" atau "wajib":

1. Pengguna masuk ke halaman Profil → "Keamanan" → "Aktifkan 2FA".
2. Sistem menampilkan QR code TOTP (atau mengirim OTP via SMS).
3. Pengguna memindai QR code dengan authenticator app, memasukkan kode 6 digit untuk verifikasi.
4. Jika berhasil, 2FA aktif; sistem menampilkan 8 kode cadangan.
5. Pengguna menyimpan kode cadangan di tempat aman.

### 5.3 Login dengan 2FA

1. Pengguna memasukkan email + kata sandi.
2. Jika 2FA aktif, sistem meminta kode 6 digit (TOTP/SMS).
3. Pengguna memasukkan kode; jika valid, login sukses.
4. Jika kode salah, tampilkan pesan error; setelah 5 kali gagal, akun terkunci sementara.
5. Pengguna dapat menggunakan kode cadangan jika kehilangan akses ke authenticator.

### 5.4 Menonaktifkan 2FA

1. Pengguna masuk ke Profil → Keamanan → "Nonaktifkan 2FA".
2. Sistem meminta verifikasi (kata sandi + kode 2FA saat ini).
3. Jika valid, 2FA nonaktif.

### 5.5 Reset 2FA (Admin)

Admin dapat mereset 2FA karyawan (mis. karyawan kehilangan ponsel) melalui panel admin:

1. Admin memilih karyawan → "Reset 2FA".
2. Sistem menonaktifkan 2FA karyawan tersebut.
3. Karyawan dapat mengaktifkan ulang 2FA saat login berikutnya.
4. Aksi ini dicatat di audit log.

### 5.6 Tabel Database 2FA

Tabel `two_factor_auth`:
| Field | Tipe | Deskripsi |
|---|---|---|
| id | BIGINT PK | — |
| employee_id | VARCHAR UNIQUE | ID karyawan |
| secret | VARCHAR | Secret TOTP (terenkripsi) |
| method | ENUM | totp/sms |
| is_active | BOOLEAN | Status 2FA |
| backup_codes | JSON | Hash kode cadangan |
| activated_at | DATETIME | Waktu aktivasi |

Tabel `two_factor_settings` (kebijakan global):
| Field | Tipe | Deskripsi |
|---|---|---|
| id | BIGINT PK | — |
| mode | ENUM | disabled/optional/required_admin/required_all |
| method | ENUM | totp/sms |
| otp_expiry_seconds | INT | Masa berlaku OTP |

### 5.7 Endpoint 2FA

| Method | Endpoint                           | Fungsi                         | Auth  |
| ------ | ---------------------------------- | ------------------------------ | ----- |
| GET    | /api/admin/2fa/settings            | Lihat kebijakan 2FA            | Admin |
| PUT    | /api/admin/2fa/settings            | Ubah kebijakan 2FA             | Admin |
| POST   | /api/2fa/enable                    | Aktifkan 2FA (generate QR)     | Token |
| POST   | /api/2fa/verify                    | Verifikasi kode 2FA saat login | —     |
| POST   | /api/2fa/disable                   | Nonaktifkan 2FA                | Token |
| POST   | /api/admin/2fa/reset/{employee_id} | Reset 2FA karyawan             | Admin |

## 6. Alur Bisnis

### 6.1 Aktivasi Akun (Karyawan Baru)

Admin menambahkan karyawan melalui panel admin (nama, employee_id, email, role). Backend membuat token undangan (berlaku 7 hari) dan mengirim email undangan berisi tautan aktivasi. Karyawan klik tautan, mengatur kata sandi (minimal 8 karakter, kombinasi huruf + angka), akun aktif, lalu diarahkan ke halaman pendaftaran wajah. Jika token kedaluwarsa atau sudah digunakan, tampilkan pesan dan minta admin mengirim ulang undangan.

### 6.2 Login

Karyawan membuka halaman login, memasukkan email dan kata sandi, menekan "Masuk". Backend memverifikasi kredensial. Jika gagal, tampilkan pesan spesifik ("Email atau kata sandi salah"). Setelah 5 kali gagal berturut-turut, akun terkunci sementara selama 15 menit. Jika 2FA aktif, sistem meminta kode 6 digit; jika valid, login sukses. Token disimpan (httpOnly cookie atau secure storage), redirect ke dashboard sesuai role.

### 6.3 Lupa Password / Reset Password

Karyawan klik "Lupa Password", memasukkan email, menekan "Kirim Tautan Reset". Backend mengirim email berisi token reset (berlaku 60 menit, sekali pakai). Karyawan klik tautan, mengisi kata sandi baru + konfirmasi, sukses, lalu diarahkan ke halaman login. Rate limiting: maksimal 3 permintaan reset per jam per email.

### 6.4 Ganti Password

Karyawan masuk ke halaman Profil, klik "Ganti Password", mengisi kata sandi lama, kata sandi baru, konfirmasi. Validasi: kata sandi lama benar, kata sandi baru minimal 8 karakter (huruf + angka), konfirmasi cocok. Setelah sukses, tampilkan toast "Kata sandi berhasil diubah" dan logout semua sesi lain (opsional).

### 6.5 Edit Profil

Karyawan masuk ke halaman Profil, klik "Edit Profil", mengubah nama, email, nomor ponsel, atau foto profil. Validasi: email unik, format nomor ponsel valid. Setelah sukses, tampilkan toast "Profil berhasil diperbarui".

### 6.6 Manajemen Sesi

Karyawan dapat melihat daftar sesi aktif (perangkat, IP, waktu login terakhir) dan mengakhiri sesi tertentu atau semua sesi. Admin dapat memaksa logout sesi karyawan tertentu melalui panel admin.

### 6.7 Pendaftaran Wajah (Karyawan)

Karyawan login, masuk ke halaman "Pendaftaran Wajah". Sistem menampilkan panduan: pencahayaan cukup, wajah tidak terhalang, tanpa kacamata hitam. Karyawan mengambil 3 foto: frontal, sisi kiri (30–45°), sisi kanan (30–45°). Setiap foto melewati deteksi wajah dan pemeriksaan kualitas. Jika gagal, sistem meminta ulang dan menampilkan alasan. Jika lolos, sistem mengekstrak embedding dari 3 foto, mengirimkannya ke server, dan menyimpannya dalam keadaan terenkripsi. Terakhir, sistem menampilkan "Pendaftaran berhasil".

### 6.8 Check-in / Check-out

Karyawan membuka aplikasi, login, lalu menekan tombol check-in. Langkah pertama: aplikasi mengambil koordinat GPS dan memverifikasi apakah berada dalam radius lokasi yang ditentukan. Jika di luar radius atau terdeteksi mock location, check-in ditolak. Langkah kedua: aplikasi memanggil kamera depan dan mendeteksi wajah. Langkah ketiga: sistem menjalankan anti-spoofing dan liveness (Human: face.antispoof, face.liveness). Jika skor di bawah ambang batas, check-in ditolak. Langkah keempat: sistem mencocokkan wajah 1:1 dengan 3 template embedding karyawan. Jika jarak melebihi ambang batas (default 0.6), check-in ditolak. Langkah kelima: jika semua lolos, sistem menyimpan catatan absensi dan mengembalikan hasil ke karyawan. Karyawan diizinkan coba ulang maksimal 3 kali jika verifikasi wajah gagal.

### 6.9 HRIS Menarik Data (Satu-satunya Jalur Integrasi)

Cron HRIS berjalan di server internal (setiap 1 jam atau harian). HRIS memanggil GET /api/hris/attendance?since=<watermark>&until=<sekarang> dengan header X-API-Key. Aplikasi absensi mengembalikan JSON berisi data dan meta pagination. HRIS menyimpan data ke database HRIS, lalu memperbarui watermark "waktu penarikan terakhir". HRIS tidak perlu membuka port apa pun, tidak perlu IP publik, dan aplikasi absensi tidak pernah menginisiasi permintaan ke HRIS.

### 6.10 Logout

Karyawan/admin menekan tombol logout, muncul dialog konfirmasi ("Yakin ingin keluar?"). Saat dikonfirmasi, panggil endpoint logout, hapus token, redirect ke halaman login.

## 7. Struktur Data Inti

### 7.1 Tabel employees

| Field                 | Tipe           | Deskripsi               |
| --------------------- | -------------- | ----------------------- |
| id                    | BIGINT PK      | —                       |
| employee_id           | VARCHAR UNIQUE | ID karyawan             |
| name                  | VARCHAR        | Nama                    |
| email                 | VARCHAR UNIQUE | Email                   |
| phone                 | VARCHAR        | Nomor ponsel            |
| password              | VARCHAR        | Hash kata sandi         |
| role                  | ENUM           | employee/admin          |
| is_active             | BOOLEAN        | Status aktif            |
| failed_login_attempts | INT            | Jumlah gagal login      |
| locked_until          | DATETIME       | Terkunci sampai         |
| invitation_token      | VARCHAR        | Token undangan          |
| invitation_expires_at | DATETIME       | Kedaluwarsa undangan    |
| reset_token           | VARCHAR        | Token reset password    |
| reset_expires_at      | DATETIME       | Kedaluwarsa token reset |
| created_at            | DATETIME       | —                       |
| updated_at            | DATETIME       | —                       |

### 7.2 Tabel face_enrollments

| Field         | Tipe           | Deskripsi              |
| ------------- | -------------- | ---------------------- |
| id            | BIGINT PK      | —                      |
| employee_id   | VARCHAR UNIQUE | ID karyawan            |
| embedding_1   | JSON           | Embedding foto frontal |
| embedding_2   | JSON           | Embedding sisi kiri    |
| embedding_3   | JSON           | Embedding sisi kanan   |
| model_version | VARCHAR        | Versi model            |
| enrolled_at   | DATETIME       | Waktu pendaftaran      |

### 7.3 Tabel locations

| Field     | Tipe      | Deskripsi       |
| --------- | --------- | --------------- |
| id        | BIGINT PK | —               |
| name      | VARCHAR   | Nama lokasi     |
| latitude  | DECIMAL   | Lintang         |
| longitude | DECIMAL   | Bujur           |
| radius_m  | INT       | Radius (meter)  |
| status    | ENUM      | active/inactive |

### 7.4 Tabel attendance_records

| Field                    | Tipe      | Deskripsi                                        |
| ------------------------ | --------- | ------------------------------------------------ |
| id                       | BIGINT PK | —                                                |
| employee_no              | VARCHAR   | Nomor karyawan (kunci HRIS, bukan ID internal)   |
| date                     | DATE      | Tanggal                                          |
| check_in                 | DATETIME  | Waktu check-in                                   |
| check_out                | DATETIME  | Waktu check-out                                  |
| check_in_lat             | DECIMAL   | Lintang check-in                                 |
| check_in_lng             | DECIMAL   | Bujur check-in                                   |
| check_out_lat            | DECIMAL   | Lintang check-out                                |
| check_out_lng            | DECIMAL   | Bujur check-out                                  |
| check_in_location        | VARCHAR   | Nama lokasi check-in (dari tabel locations)      |
| check_out_location       | VARCHAR   | Nama lokasi check-out (dari tabel locations)     |
| check_in_photo           | VARCHAR   | Path/URL foto selfie check-in (nullable)         |
| check_out_photo          | VARCHAR   | Path/URL foto selfie check-out (nullable)        |
| check_in_distance_m      | INT       | Jarak dari kantor (meter)                        |
| check_in_face_similarity | DECIMAL   | Skor kemiripan wajah                             |
| check_in_liveness_score  | DECIMAL   | Skor liveness                                    |
| check_in_antispoof_score | DECIMAL   | Skor anti-spoofing                               |
| status                   | ENUM      | normal/late/absent/leave (dipetakan ke HRIS)     |
| late_duration            | INT       | Keterlambatan dalam menit                        |
| work_duration            | INT       | Durasi kerja dalam menit                         |
| shift_id                 | BIGINT    | ID shift HRIS (nullable)                         |
| source                   | VARCHAR   | Asal data, nilai `mobile_app`                    |

Batasan: **UNIQUE (employee_no, date)** — satu baris per karyawan per tanggal,
sama dengan kunci upsert HRIS `(employee_id, date)`.

### 7.5 Tabel hris_pull_logs

| Field        | Tipe      | Deskripsi       |
| ------------ | --------- | --------------- |
| id           | BIGINT PK | —               |
| pulled_at    | DATETIME  | Waktu penarikan |
| since        | DATETIME  | Awal rentang    |
| until        | DATETIME  | Akhir rentang   |
| record_count | INT       | Jumlah data     |
| source_ip    | VARCHAR   | IP pemanggil    |

### 7.6 Tabel sessions

| Field         | Tipe       | Deskripsi          |
| ------------- | ---------- | ------------------ |
| id            | VARCHAR PK | ID sesi            |
| employee_id   | VARCHAR    | ID karyawan        |
| ip_address    | VARCHAR    | IP                 |
| user_agent    | VARCHAR    | Perangkat          |
| last_activity | DATETIME   | Aktivitas terakhir |
| created_at    | DATETIME   | —                  |

### 7.7 Tabel audit_logs

| Field       | Tipe      | Deskripsi         |
| ----------- | --------- | ----------------- |
| id          | BIGINT PK | —                 |
| employee_id | VARCHAR   | Pelaku            |
| action      | VARCHAR   | Jenis aksi        |
| target      | VARCHAR   | Objek yang diubah |
| metadata    | JSON      | Detail perubahan  |
| ip_address  | VARCHAR   | IP                |
| created_at  | DATETIME  | —                 |

### 7.8 Tabel two_factor_auth

| Field        | Tipe           | Deskripsi                 |
| ------------ | -------------- | ------------------------- |
| id           | BIGINT PK      | —                         |
| employee_id  | VARCHAR UNIQUE | ID karyawan               |
| secret       | VARCHAR        | Secret TOTP (terenkripsi) |
| method       | ENUM           | totp/sms                  |
| is_active    | BOOLEAN        | Status 2FA                |
| backup_codes | JSON           | Hash kode cadangan        |
| activated_at | DATETIME       | Waktu aktivasi            |

### 7.9 Tabel two_factor_settings

| Field              | Tipe      | Deskripsi                                     |
| ------------------ | --------- | --------------------------------------------- |
| id                 | BIGINT PK | —                                             |
| mode               | ENUM      | disabled/optional/required_admin/required_all |
| method             | ENUM      | totp/sms                                      |
| otp_expiry_seconds | INT       | Masa berlaku OTP                              |

## 8. Desain API Backend Laravel

| Method              | Endpoint                             | Fungsi                          | Auth    |
| ------------------- | ------------------------------------ | ------------------------------- | ------- |
| POST                | /api/auth/login                      | Login                           | —       |
| POST                | /api/auth/logout                     | Logout                          | Token   |
| POST                | /api/auth/forgot-password            | Kirim tautan reset              | —       |
| POST                | /api/auth/reset-password             | Reset password                  | —       |
| POST                | /api/auth/activate                   | Aktivasi akun via token         | —       |
| POST                | /api/auth/change-password            | Ganti password                  | Token   |
| GET                 | /api/profile                         | Lihat profil                    | Token   |
| PUT                 | /api/profile                         | Edit profil                     | Token   |
| GET                 | /api/sessions                        | Daftar sesi aktif               | Token   |
| DELETE              | /api/sessions/{id}                   | Akhiri sesi                     | Token   |
| DELETE              | /api/sessions/all                    | Logout semua perangkat          | Token   |
| POST                | /api/2fa/enable                      | Aktifkan 2FA                    | Token   |
| POST                | /api/2fa/verify                      | Verifikasi kode 2FA             | —       |
| POST                | /api/2fa/disable                     | Nonaktifkan 2FA                 | Token   |
| POST                | /api/face/enroll                     | Pendaftaran wajah (3 embedding) | Token   |
| POST                | /api/attendance/clock-in             | Check-in                        | Token   |
| POST                | /api/attendance/clock-out            | Check-out                       | Token   |
| GET                 | /api/attendance/today                | Absensi hari ini                | Token   |
| GET                 | /api/attendance/history              | Riwayat absensi                 | Token   |
| GET                 | /api/locations/active                | Lokasi aktif                    | Token   |
| GET/POST/PUT/DELETE | /api/admin/employees                 | Manajemen karyawan              | Admin   |
| GET/POST/PUT/DELETE | /api/admin/locations                 | Manajemen lokasi                | Admin   |
| GET                 | /api/admin/face-status               | Status pendaftaran wajah        | Admin   |
| POST                | /api/admin/face-status/{id}/reenroll | Picu pendaftaran ulang          | Admin   |
| GET                 | /api/admin/attendance/report         | Rekap absensi                   | Admin   |
| GET                 | /api/admin/attendance/export         | Ekspor CSV                      | Admin   |
| POST                | /api/admin/anomalies/{id}/resolve    | Tangani anomali                 | Admin   |
| GET                 | /api/admin/audit-logs                | Audit log                       | Admin   |
| GET                 | /api/admin/2fa/settings              | Lihat kebijakan 2FA             | Admin   |
| PUT                 | /api/admin/2fa/settings              | Ubah kebijakan 2FA              | Admin   |
| POST                | /api/admin/2fa/reset/{employee_id}   | Reset 2FA karyawan              | Admin   |
| GET                 | /api/hris/attendance                 | Tarik data absensi              | API Key |
| GET                 | /api/hris/employees                  | Tarik daftar karyawan           | API Key |

### 8.1 Payload Check-in

````json
{
  "latitude": -6.2088,
  "longitude": 106.8456,
  "accuracy": 12.5,
  "face_embedding": [0.123, -0.456, ...],
  "liveness_score": 0.92,
  "antispoof_score": 0.94
}
````

## 19. Kompatibilitas Data dengan HRIS Existing

### 19.1 Skema HRIS yang Harus Diikuti
Aplikasi absensi harus menghasilkan data yang kompatibel dengan tabel `attendance_logs` di HRIS existing:

| Kolom HRIS | Sumber dari Aplikasi Absensi |
|---|---|
| employee_id | ID internal HRIS (bukan employee_id aplikasi absensi) |
| date | Tanggal absensi (Y-m-d) |
| check_in | Jam check-in (H:i:s, null jika tidak ada) |
| check_out | Jam check-out (H:i:s, null jika tidak ada) |
| check_in_lat / lng | Koordinat check-in |
| check_out_lat / lng | Koordinat check-out |
| check_in_location | Nama lokasi check-in (dari tabel locations) |
| check_out_location | Nama lokasi check-out |
| check_in_photo | URL/path foto selfie check-in |
| check_out_photo | URL/path foto selfie check-out |
| status | Present / Normal / Late / Absent / Leave |
| work_duration | Durasi kerja (menit) |
| late_duration | Keterlambatan (menit) |
| shift_id | ID shift karyawan (diambil dari HRIS saat mapping) |
| source | 'mobile_app' (menandai data berasal dari aplikasi absensi) |
| created_by / updated_by | ID user sistem (opsional, null jika dari API) |

### 19.2 Mapping employee_id
Aplikasi absensi harus menyimpan **`employee_no`** (kunci HRIS) di tabel `employees`. Saat HRIS menarik data, API mengembalikan `employee_no` (bukan ID internal aplikasi), sehingga HRIS bisa langsung melakukan lookup `Employee::pluck('id', 'employee_no')`.

### 19.3 Format CSV Ekspor (Kompatibel dengan Import HRIS)
Ekspor CSV dari aplikasi absensi harus mengikuti urutan kolom yang dibaca `AttendanceImportController::import()`:

| Index | Kolom | Format |
|---|---|---|
| 0 | date | d/m/Y |
| 1 | employee_no | string |
| 2 | name | string (opsional, HRIS tidak membaca) |
| 3 | shift_name | string (opsional) |
| 4 | shift_start | H:i (opsional) |
| 5 | shift_end | H:i (opsional) |
| 6 | check_in | H:i (00:00 jika kosong) |
| 7 | check_out | H:i (00:00 jika kosong) |
| 8 | check_in_lat | decimal (opsional) |
| 9 | check_in_lng | decimal (opsional) |
| 10 | check_out_lat | decimal (opsional) |
| 11 | check_out_lng | decimal (opsional) |
| 12 | status | Present/Normal/Late/Absent/Leave |
| 13 | late_duration | menit (integer) |
| 14 | work_duration | H:i (mis. 08:30 = 8 jam 30 menit) |
| 15 | note | string (opsional) |

Catatan: kolom `[14]` dibaca HRIS dengan `convertToMinutes()` yang mengharapkan format `H:i`, bukan angka menit. Jadi `work_duration` di CSV harus diformat `H:i` (jam:menit), meskipun di database aplikasi disimpan sebagai integer menit.

### 19.4 Aturan Status
Aplikasi absensi harus memetakan status internalnya ke status teknis HRIS:
- `normal` → `Normal`
- `late` → `Late`
- `absent` → `Absent`
- `leave` → `Leave`

HRIS akan menampilkan `Normal` sebagai "Hadir" dan `Late` sebagai "Terlambat" (lihat `transformAttendanceData()`).

### 19.5 Shift dan Toleransi Keterlambatan
Jika karyawan memiliki shift di HRIS, aplikasi absensi perlu menyimpan `shift_id` (dari HRIS) atau minimal `shift_start_time` dan `late_tolerance` untuk menghitung `late_duration`. Jika tidak, `late_duration` diisi 0 dan HRIS akan menghitung ulang berdasarkan shift-nya saat import.

### 19.6 API HRIS — Response yang Diharapkan
`GET /api/hris/attendance?since=&until=&page=` mengembalikan data dengan field yang langsung bisa dipetakan ke `attendance_logs`:

```json
{
  "success": true,
  "data": [
    {
      "employee_no": "EMP001",
      "date": "2026-12-28",
      "check_in": "08:02:11",
      "check_out": "17:05:33",
      "check_in_lat": -6.2088,
      "check_in_lng": 106.8456,
      "check_out_lat": -6.2088,
      "check_out_lng": 106.8456,
      "check_in_location": "Kantor Pusat",
      "check_out_location": "Kantor Pusat",
      "check_in_photo": "https://absensi.domain.com/storage/selfie/...",
      "check_out_photo": "https://absensi.domain.com/storage/selfie/...",
      "status": "Normal",
      "late_duration": 0,
      "work_duration": 543,
      "shift_id": 2,
      "source": "mobile_app"
    }
  ],
  "meta": { "current_page": 1, "last_page": 3, "per_page": 100, "total": 250 }
}
```

### 19.7 Contoh Cron HRIS (PHP)

Contoh skrip cron di server HRIS untuk menarik data absensi dari API aplikasi
absensi lalu upsert ke tabel `attendance_logs` HRIS dengan kunci `(employee_id, date)`.
Jalankan tiap jam, mis. `0 * * * * php /path/ke/hris/cron/hris_sync_attendance.php`.

```php
<?php

// cron/hris_sync_attendance.php — jalankan dari root aplikasi HRIS (Laravel).
// Contoh: 0 * * * * cd /path/ke/hris && php cron/hris_sync_attendance.php

use App\Models\AttendanceLog;
use App\Models\Employee;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\Http;

require __DIR__.'/../vendor/autoload.php';
$app = require __DIR__.'/../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

$apiUrl = 'https://absensi.domain.com/api/hris/attendance';
$apiKey = 'ISI_SAMA_DENGAN_HRIS_API_KEY_DI_APLIKASI_ABSENSI';

// Watermark: waktu penarikan terakhir, disimpan di file agar tidak butuh tabel baru.
$watermarkFile = storage_path('app/hris_attendance_watermark.txt');
$since = is_file($watermarkFile)
    ? trim((string) file_get_contents($watermarkFile))
    : now()->subDay()->format('Y-m-d H:i:s');
$until = now()->format('Y-m-d H:i:s');

// Peta employee_no HRIS -> employee_id (PK) HRIS untuk lookup cepat.
$employeeMap = Employee::pluck('id', 'employee_no');

$page = 1;
$synced = 0;

// Nilai waktu 00:00 / 00:00:00 dari aplikasi absensi berarti kosong.
$toTimeOrNull = fn ($value) => empty($value) || in_array($value, ['00:00', '00:00:00'], true)
    ? null
    : $value;

do {
    $response = Http::withHeaders(['X-API-Key' => $apiKey])
        ->timeout(60)
        ->get($apiUrl, [
            'since' => $since,
            'until' => $until,
            'page' => $page,
            'per_page' => 100,
        ]);

    if (! $response->successful()) {
        fwrite(STDERR, "Gagal menarik data (HTTP {$response->status()}): {$response->body()}\n");
        exit(1);
    }

    $json = $response->json();

    foreach ($json['data'] ?? [] as $row) {
        $employeeId = $employeeMap[$row['employee_no']] ?? null;

        if (! $employeeId) {
            fwrite(STDERR, "Lewati: employee_no {$row['employee_no']} tidak ada di HRIS\n");
            continue;
        }

        AttendanceLog::upsert([[
            'employee_id' => $employeeId,
            'date' => $row['date'],
            'check_in' => $toTimeOrNull($row['check_in']),
            'check_out' => $toTimeOrNull($row['check_out']),
            'check_in_location' => $row['check_in_location'],
            'check_out_location' => $row['check_out_location'],
            'check_in_lat' => $row['check_in_lat'],
            'check_in_lng' => $row['check_in_lng'],
            'check_out_lat' => $row['check_out_lat'],
            'check_out_lng' => $row['check_out_lng'],
            'status' => $row['status'],
            'work_duration' => $row['work_duration'],
            'late_duration' => $row['late_duration'],
            'shift_id' => $row['shift_id'],
            'check_in_photo' => $row['check_in_photo'],
            'check_out_photo' => $row['check_out_photo'],
            'source' => $row['source'] ?? 'mobile_app',
            'updated_by' => null,
            'created_at' => now(),
            'updated_at' => now(),
        ]], ['employee_id', 'date'], [
            'check_in', 'check_out',
            'check_in_location', 'check_out_location',
            'check_in_lat', 'check_in_lng', 'check_out_lat', 'check_out_lng',
            'status', 'work_duration', 'late_duration', 'shift_id',
            'check_in_photo', 'check_out_photo', 'source',
            'updated_by', 'updated_at',
        ]);

        $synced++;
    }

    $meta = $json['meta'] ?? [];
    $hasMore = $page < (int) ($meta['last_page'] ?? $page);
    $page++;
} while ($hasMore);

// since berikutnya = until. Rentang inklusif dan upsert aman diulang, jadi data
// di batas waktu tidak hilang dan tidak terduplikasi.
file_put_contents($watermarkFile, $until);

echo "Selesai. {$synced} baris disinkronkan sampai {$until}\n";
```
