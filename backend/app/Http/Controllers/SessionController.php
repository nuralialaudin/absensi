<?php

namespace App\Http\Controllers;

use App\Http\Resources\SessionResource;
use App\Services\SessionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * Endpoint manajemen sesi aktif (PRD Bagian 8).
 */
class SessionController extends Controller
{
    public function __construct(private readonly SessionService $sessions) {}

    /** GET /api/sessions */
    public function index(Request $request): AnonymousResourceCollection
    {
        return SessionResource::collection($this->sessions->listFor($request->user()));
    }

    /** DELETE /api/sessions/{id} */
    public function destroy(Request $request, string $id): JsonResponse
    {
        $this->sessions->revoke($request->user(), $id);

        return response()->json(['message' => 'Sesi berhasil diakhiri.']);
    }

    /** DELETE /api/sessions/all */
    public function destroyAll(Request $request): JsonResponse
    {
        $this->sessions->revokeAll($request->user());

        return response()->json(['message' => 'Semua sesi berhasil diakhiri. Silakan login ulang.']);
    }
}
