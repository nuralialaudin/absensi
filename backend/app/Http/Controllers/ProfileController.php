<?php

namespace App\Http\Controllers;

use App\Http\Requests\Profile\UpdateProfileRequest;
use App\Http\Resources\EmployeeResource;
use App\Services\ProfileService;
use Illuminate\Http\Request;

/**
 * Endpoint profil (PRD Bagian 8): GET /api/profile dan PUT /api/profile.
 */
class ProfileController extends Controller
{
    public function __construct(private readonly ProfileService $profile) {}

    /** GET /api/profile */
    public function show(Request $request): EmployeeResource
    {
        return new EmployeeResource($request->user());
    }

    /** PUT /api/profile */
    public function update(UpdateProfileRequest $request): EmployeeResource
    {
        $employee = $this->profile->update($request->user(), $request->validated());

        return (new EmployeeResource($employee))
            ->additional(['message' => 'Profil berhasil diperbarui.']);
    }
}
