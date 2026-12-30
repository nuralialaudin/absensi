<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\FaceStatusResource;
use App\Models\Employee;
use App\Services\FaceStatusService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * Pemantauan status pendaftaran wajah karyawan oleh admin (PRD Bagian 8):
 * GET /api/admin/face-status, POST /api/admin/face-status/{id}/reenroll.
 */
class FaceStatusController extends Controller
{
    public function __construct(private readonly FaceStatusService $faceStatus) {}

    /** GET /api/admin/face-status */
    public function index(Request $request): AnonymousResourceCollection
    {
        $employees = $this->faceStatus->list($request->only(['search', 'status', 'role', 'per_page']));

        return FaceStatusResource::collection($employees);
    }

    /**
     * POST /api/admin/face-status/{employee}/reenroll
     * {employee} memakai primary key id karyawan, sama seperti rute admin lain.
     */
    public function reenroll(Request $request, Employee $employee): FaceStatusResource
    {
        $employee = $this->faceStatus->requestReenroll($employee, $request->user());

        return (new FaceStatusResource($employee))
            ->additional(['message' => 'Permintaan pendaftaran ulang wajah berhasil dikirim.']);
    }
}
