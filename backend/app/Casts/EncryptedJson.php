<?php

namespace App\Casts;

use Illuminate\Contracts\Database\Eloquent\CastsAttributes;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Crypt;
use InvalidArgumentException;

/**
 * Cast untuk menyimpan array terenkripsi di kolom bertipe JSON.
 * Nilai di database berbentuk {"ciphertext": "<hasil enkripsi>"} sehingga
 * tetap valid sebagai JSON MySQL, sedangkan isinya terenkripsi dengan APP_KEY.
 */
class EncryptedJson implements CastsAttributes
{
    public function get(Model $model, string $key, mixed $value, array $attributes): ?array
    {
        if ($value === null) {
            return null;
        }

        $decoded = json_decode((string) $value, true);
        if (! is_array($decoded) || ! isset($decoded['ciphertext'])) {
            return null;
        }

        $plain = Crypt::decryptString($decoded['ciphertext']);

        return json_decode($plain, true);
    }

    public function set(Model $model, string $key, mixed $value, array $attributes): ?string
    {
        if ($value === null) {
            return null;
        }

        if (! is_array($value)) {
            throw new InvalidArgumentException("Nilai untuk kolom {$key} harus berupa array.");
        }

        return json_encode([
            'ciphertext' => Crypt::encryptString(json_encode($value)),
        ]);
    }
}
