<?php

/**
 * Konfigurasi aturan bisnis absensi sesuai PRD.
 */
return [

    // Ambang jarak Euclidean maksimum pencocokan wajah (PRD 6.8)
    'face_match_threshold' => (float) env('FACE_MATCH_THRESHOLD', 0.6),

    // Panjang embedding wajah dari model Human (faceres = 1024 angka)
    'embedding_dimension' => (int) env('FACE_EMBEDDING_DIMENSION', 1024),

    // Jumlah maksimum percobaan verifikasi wajah per check-in/check-out (PRD 6.8)
    'max_face_attempts' => (int) env('MAX_FACE_ATTEMPTS', 999999),

    // Ambang minimum skor liveness dan anti-spoofing (PRD 6.8; angka tidak disebut di PRD)
    'min_liveness_score' => (float) env('MIN_LIVENESS_SCORE', 0.0),
    'min_antispoof_score' => (float) env('MIN_ANTISPOOF_SCORE', 0.0),

    // Akurasi GPS maksimum yang dianggap layak untuk verifikasi geofence (meter)
    'max_location_accuracy_m' => (float) env('MAX_LOCATION_ACCURACY_M', 10000),

    // Masa berlaku token undangan aktivasi akun dalam hari (PRD 6.1)
    'invitation_expiry_days' => 7,

    // Masa berlaku token reset password dalam menit (PRD 6.3)
    'reset_expiry_minutes' => 60,

    // Batas gagal login berturut-turut sebelum akun terkunci (PRD 6.2)
    'max_failed_logins' => 5,

    // Lama akun terkunci dalam menit (PRD 6.2)
    'lockout_minutes' => 15,

    // Batas gagal kode 2FA sebelum akun terkunci sementara (PRD 5.3)
    'max_two_factor_attempts' => 5,

    // Bawaan masa berlaku OTP SMS dalam detik (PRD 5.1: 5 menit)
    'sms_otp_expiry_seconds' => 300,

];
