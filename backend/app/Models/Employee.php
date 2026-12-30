<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

/**
 * Model karyawan / pengguna aplikasi (tabel employees, PRD 7.1).
 * Relasi ke tabel lain memakai kolom employee_id (VARCHAR), bukan id (BIGINT).
 */
class Employee extends Authenticatable
{
    use HasApiTokens, Notifiable;

    protected $fillable = [
        'employee_id',
        'name',
        'email',
        'phone',
        'profile_photo_path',
        'password',
        'role',
        'is_active',
        'failed_login_attempts',
        'locked_until',
        'invitation_token',
        'invitation_expires_at',
        'reset_token',
        'reset_expires_at',
        'reenroll_requested_at',
    ];

    protected $hidden = [
        'password',
        'invitation_token',
        'reset_token',
    ];

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'is_active' => 'boolean',
            'failed_login_attempts' => 'integer',
            'locked_until' => 'datetime',
            'invitation_expires_at' => 'datetime',
            'reset_expires_at' => 'datetime',
            'reenroll_requested_at' => 'datetime',
        ];
    }

    /** Cek apakah pengguna adalah admin absensi. */
    public function isAdmin(): bool
    {
        return $this->role === 'admin';
    }

    /** Template wajah karyawan (satu per karyawan). */
    public function faceEnrollment(): HasOne
    {
        return $this->hasOne(FaceEnrollment::class, 'employee_id', 'employee_id');
    }

    /** Catatan absensi karyawan. */
    public function attendanceRecords(): HasMany
    {
        return $this->hasMany(AttendanceRecord::class, 'employee_id', 'employee_id');
    }

    /** Anomali absensi karyawan. */
    public function attendanceAnomalies(): HasMany
    {
        return $this->hasMany(AttendanceAnomaly::class, 'employee_id', 'employee_id');
    }

    /** Pengaturan 2FA karyawan. */
    public function twoFactorAuth(): HasOne
    {
        return $this->hasOne(TwoFactorAuth::class, 'employee_id', 'employee_id');
    }

    /** Sesi aktif karyawan. */
    public function sessions(): HasMany
    {
        return $this->hasMany(EmployeeSession::class, 'employee_id', 'employee_id');
    }

    /** Audit log atas nama karyawan ini. */
    public function auditLogs(): HasMany
    {
        return $this->hasMany(AuditLog::class, 'employee_id', 'employee_id');
    }
}
