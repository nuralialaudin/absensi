<?php

namespace App\Http\Resources;

use App\Models\EmployeeSession;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin EmployeeSession
 */
class SessionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $token = $request->user()?->currentAccessToken();
        $currentId = ($token !== null && method_exists($token, 'getKey'))
            ? (string) $token->getKey()
            : null;

        return [
            'id' => $this->id,
            'ip_address' => $this->ip_address,
            'user_agent' => $this->user_agent,
            'last_activity' => $this->last_activity?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
            'is_current' => $currentId !== null && (string) $this->id === $currentId,
        ];
    }
}
