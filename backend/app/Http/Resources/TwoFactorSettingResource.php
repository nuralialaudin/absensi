<?php

namespace App\Http\Resources;

use App\Models\TwoFactorSetting;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin TwoFactorSetting
 */
class TwoFactorSettingResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'mode' => $this->mode,
            'method' => $this->method,
            'otp_expiry_seconds' => (int) $this->otp_expiry_seconds,
        ];
    }
}
