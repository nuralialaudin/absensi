# Panduan Deploy — Absensi Edge

Panduan singkat menaikkan backend (Laravel 12) dan frontend (PWA statis) ke produksi.
PRD mewajibkan HTTPS untuk seluruh lalu lintas.

## 1. Kebutuhan server
- PHP 8.2+ dengan ekstensi `pdo_mysql`, `mbstring`, `openssl`, `fileinfo`, `curl`, `dom`
- Composer 2
- MySQL 8
- Web server (contoh di bawah: nginx + PHP-FPM; Apache juga bisa)
- Sertifikat TLS yang valid untuk domain API dan domain frontend
- Folder `storage/app/private` dan database tidak boleh bisa diakses lewat URL publik

## 2. Backend

```bash
cd /var/www/absensi/backend
composer install --no-dev --optimize-autoloader
cp .env.production.example .env
```

Isi nilai di `.env`:

| Variabel | Nilai produksi |
| --- | --- |
| `APP_ENV` | `production` |
| `APP_DEBUG` | `false` |
| `APP_KEY` | hasil `php artisan key:generate --show` |
| `APP_URL` | alamat HTTPS backend, mis. `https://api.absensi.example.com` |
| `APP_FORCE_HTTPS` | `true` (tolak request non-HTTPS dengan 403) |
| `TRUSTED_PROXIES` | IP/CIDR proxy di depan Laravel (mis. `127.0.0.1`) bila TLS ditangani proxy lain; kosongkan bila PHP menerima HTTPS langsung |
| `DB_*` | database MySQL produksi |
| `MAIL_*` | SMTP untuk undangan dan reset kata sandi |
| `FRONTEND_URL` | alamat HTTPS frontend, untuk tautan di email |
| `CORS_ALLOWED_ORIGINS` | origin frontend, mis. `https://absensi.example.com` (pisahkan koma bila lebih dari satu) |
| `HRIS_API_KEY` | string acak panjang, mis. hasil `php -r "echo bin2hex(random_bytes(32)).PHP_EOL;"` |

Lanjutkan:
Admin yang dibuat:
- Email/username:  admin@example.com 
- Password:  Admin1234 


```bash
php artisan key:generate --force      # bila APP_KEY masih kosong
php artisan migrate --force
php artisan db:seed --force           # baris kebijakan 2FA awal
php artisan storage:link              # foto profil di storage/app/public
php artisan absensi:create-admin admin@example.com
php artisan optimize                  # cache config, route, view
```

Perintah `absensi:create-admin` membuat admin aktif pertama. Opsi: `--name="Nama"`,
`--password="..."`, `--employee-id=ADM-001`. Bila `--password` kosong, kata sandi
diminta secara tersembunyi.

Izin folder (Linux): pemilik proses PHP (mis. `www-data`) harus bisa menulis ke
`storage/` dan `bootstrap/cache/`. Jangan beri akses tulis ke `public/`.

### Contoh nginx (backend)

```nginx
server {
    listen 80;
    server_name api.absensi.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name api.absensi.example.com;

    ssl_certificate     /etc/ssl/certs/absensi-api.crt;
    ssl_certificate_key /etc/ssl/private/absensi-api.key;

    root /var/www/absensi/backend/public;
    index index.php;
    client_max_body_size 8m;

    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }

    location ~ \.php$ {
        include fastcgi_params;
        fastcgi_pass unix:/run/php/php8.2-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $realpath_root$fastcgi_script_name;
        fastcgi_param HTTPS on;
    }

    location ~ /\.(?!well-known) {
        deny all;
    }
}
```

Apache: arahkan DocumentRoot ke `backend/public`, aktifkan `mod_rewrite`, dan beri
`AllowOverride All` agar `.htaccess` bawaan Laravel berjalan. `public/.htaccess`
sudah membaca header `Authorization`.

### Catatan HTTPS dan proxy
- Bila TLS berhenti di nginx yang sama dengan PHP-FPM, `fastcgi_param HTTPS on`
  membuat Laravel mengenali request sebagai HTTPS.
- Bila ada proxy lain di depan (load balancer/CDN) yang meneruskan header
  `X-Forwarded-Proto: https`, isi `TRUSTED_PROXIES` dengan IP/CIDR proxy tersebut.
  Tanpa itu `APP_FORCE_HTTPS=true` akan menolak request dengan 403.
- jangan gunakan `TRUSTED_PROXIES=*` bila server bisa diakses langsung dari internet.

## 3. Frontend (PWA statis)

Salin isi folder `frontend/` ke web root, kecuali `node_modules/`, `package*.json`,
dan `README.md`:

```bash
rsync -av --exclude node_modules --exclude 'package*.json' --exclude README.md \
  /path/ke/frontend/ /var/www/absensi/frontend/
```

Contoh nginx (frontend, domain terpisah):

```nginx
server {
    listen 80;
    server_name absensi.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name absensi.example.com;

    ssl_certificate     /etc/ssl/certs/absensi.crt;
    ssl_certificate_key /etc/ssl/private/absensi.key;

    root /var/www/absensi/frontend;
    index index.html;

    # Service worker tidak di-cache lama agar pembaruan cepat terdeteksi
    location = /sw.js {
        add_header Cache-Control "no-cache";
    }

    location / {
        try_files $uri $uri/ =404;
    }
}
```

Atur alamat API di aplikasi: halaman login → "Pengaturan server" → isi
`https://api.absensi.example.com/api`, atau satukan domain dengan meneruskan
`/api` dari nginx frontend ke backend:

```nginx
    location /api/ {
        proxy_pass https://api.absensi.example.com/api/;
        proxy_set_header Host api.absensi.example.com;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
```

Lalu alamat server yang dipakai frontend adalah `https://absensi.example.com/api`.
Bila frontend dan API beda origin, pastikan origin frontend ada di
`CORS_ALLOWED_ORIGINS` backend. Frontend HTTPS tidak boleh memanggil API `http://`
(browser memblokir mixed content), dan kamera/GPS/PWA hanya aktif di HTTPS atau
`localhost`.

## 4. Integrasi HRIS
- Isi `HRIS_API_KEY` di `.env` backend. Tanpa nilai ini semua endpoint `/api/hris/*`
  mengembalikan 401.
- HRIS memanggil `GET https://api.absensi.example.com/api/hris/attendance` dan
  `GET .../api/hris/employees` dengan header `X-API-Key: <nilai HRIS_API_KEY>`.
- Rate limit 60 permintaan/menit per IP. Setiap penarikan sukses tercatat di tabel
  `hris_pull_logs`.

## 5. Pemeriksaan setelah deploy
1. `curl -i https://api.absensi.example.com/up` → 200.
2. `curl -i http://api.absensi.example.com/api/hris/employees` dengan
   `APP_FORCE_HTTPS=true` → 403 "Koneksi harus menggunakan HTTPS.".
3. `curl -i https://api.absensi.example.com/api/hris/employees` tanpa header →
   401 "API Key tidak valid."; dengan header benar → 200.
4. Login admin di frontend, buka panel admin, buat lokasi dan karyawan.
5. Undangan email diterima karyawan; aktivasi akun berhasil.
6. Di ponsel (HTTPS): izin kamera dan GPS muncul, pendaftaran wajah 3 pose berhasil,
   check-in/check-out berhasil, riwayat tampil, PWA bisa dipasang ke layar utama.
7. Ekspor CSV di panel admin terunduh dan terbuka benar di Excel.
8. Uji 2FA: aktifkan di Profil, login ulang meminta kode 6 digit.

## 6. Pembaruan aplikasi
```bash
cd /var/www/absensi/backend
composer install --no-dev --optimize-autoloader
php artisan migrate --force
php artisan optimize
# frontend: salin ulang file yang berubah, lalu naikkan versi cache di sw.js bila perlu
```

## 7. Backup
- Dump database MySQL secara berkala (`mysqldump absensi_edge`).
- Cadangkan folder `backend/storage/app/` (foto profil dan file privat).
- Simpan `.env` dan kunci `APP_KEY` di tempat aman; kehilangan `APP_KEY` membuat data
  terenkripsi (embedding wajah, secret 2FA) tidak bisa dibaca.
