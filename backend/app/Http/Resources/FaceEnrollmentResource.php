<?php

namespace App\Http\Resources;

use App\Models\FaceEnrollment;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin FaceEnrollment
 */
class FaceEnrollmentResource extends JsonResource
{
    /**
     * Embedding tidak pernah dikirim balik ke frontend.
     */
    public function toArray(Request $request): array
    {
        return [
            'employee_id' => $this->employee_id,
            'model_version' => $this->model_version,
            'enrolled_at' => $this->enrolled_at?->toIso8601String(),
            'templates_count' => 3,
        ];
    }
}
