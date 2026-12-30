<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\StoreEmployeeRequest;
use App\Http\Requests\Admin\UpdateEmployeeRequest;
use App\Http\Resources\EmployeeResource;
use App\Models\Employee;
use App\Services\EmployeeManagementService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * Manajemen karyawan oleh admin (PRD Bagian 8): /api/admin/employees.
 */
class EmployeeController extends Controller
{
    public function __construct(private readonly EmployeeManagementService $employees) {}

    /** GET /api/admin/employees */
    public function index(Request $request): AnonymousResourceCollection
    {
        $employees = $this->employees->list($request->only(['search', 'role', 'status', 'per_page']));

        return EmployeeResource::collection($employees);
    }

    /** POST /api/admin/employees */
    public function store(StoreEmployeeRequest $request): JsonResponse
    {
        $employee = $this->employees->create($request->validated(), $request->user());

        $message = $employee->invitation_token === null
            ? 'Karyawan berhasil ditambahkan. Akun aktif, kata sandi sudah diatur.'
            : 'Karyawan berhasil ditambahkan. Email undangan telah dikirim.';

        return (new EmployeeResource($employee))
            ->additional(['message' => $message])
            ->response()
            ->setStatusCode(201);
    }

    /** GET /api/admin/employees/{employee} */
    public function show(Employee $employee): EmployeeResource
    {
        return new EmployeeResource($employee);
    }

    /** PUT /api/admin/employees/{employee} */
    public function update(UpdateEmployeeRequest $request, Employee $employee): EmployeeResource
    {
        $employee = $this->employees->update($employee, $request->validated(), $request->user());

        return (new EmployeeResource($employee))
            ->additional(['message' => 'Data karyawan berhasil diperbarui.']);
    }

    /**
     * DELETE /api/admin/employees/{employee}
     * Hapus = nonaktifkan akun dan cabut semua sesi (keputusan Tahap 1).
     */
    public function destroy(Request $request, Employee $employee): JsonResponse
    {
        $this->employees->deactivate($employee, $request->user());

        return response()->json(['message' => 'Karyawan berhasil dinonaktifkan.']);
    }

    /** POST /api/admin/employees/{employee}/resend-invitation */
    public function resendInvitation(Request $request, Employee $employee): JsonResponse
    {
        $this->employees->resendInvitation($employee, $request->user());

        return response()->json(['message' => 'Undangan aktivasi berhasil dikirim ulang.']);
    }
}
