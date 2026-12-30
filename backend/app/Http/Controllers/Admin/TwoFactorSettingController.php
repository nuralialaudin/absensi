<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\UpdateTwoFactorSettingRequest;
use App\Http\Resources\TwoFactorSettingResource;
use App\Services\TwoFactorService;
use Illuminate\Http\Request;

/**
 * Endpoint kebijakan 2FA global (PRD 5.7): GET/PUT /api/admin/2fa/settings.
 */
class TwoFactorSettingController extends Controller
{
    public function __construct(private readonly TwoFactorService $twoFactor) {}

    /** GET /api/admin/2fa/settings */
    public function show(): TwoFactorSettingResource
    {
        return new TwoFactorSettingResource($this->twoFactor->settings());
    }

    /** PUT /api/admin/2fa/settings */
    public function update(UpdateTwoFactorSettingRequest $request): TwoFactorSettingResource
    {
        $settings = $this->twoFactor->updateSettings($request->validated(), $request->user());

        return (new TwoFactorSettingResource($settings))
            ->additional(['message' => 'Kebijakan 2FA berhasil diperbarui.']);
    }
}
