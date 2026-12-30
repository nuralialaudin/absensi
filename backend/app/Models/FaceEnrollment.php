<?php

namespace App\Models;

use App\Casts\EncryptedJson;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Model template wajah karyawan (tabel face_enrollments, PRD 7.2).
 * Embedding disimpan terenkripsi melalui cast EncryptedJson.
 */
class FaceEnrollment extends Model
{
    protected $table = 'face_enrollments';

    // Tabel hanya memiliki kolom enrolled_at (tanpa created_at/updated_at)
    public $timestamps = false;

    protected $fillable = [
        'employee_id',
        'embedding_1',
        'embedding_2',
        'embedding_3',
        'model_version',
        'enrolled_at',
    ];

    protected $hidden = [
        'embedding_1',
        'embedding_2',
        'embedding_3',
    ];

    protected function casts(): array
    {
        return [
            'embedding_1' => EncryptedJson::class,
            'embedding_2' => EncryptedJson::class,
            'embedding_3' => EncryptedJson::class,
            'enrolled_at' => 'datetime',
        ];
    }

    public function employee(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'employee_id', 'employee_id');
    }
}
