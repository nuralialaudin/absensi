<?php

namespace App\Http\Controllers;

use App\Http\Requests\Face\EnrollFaceRequest;
use App\Http\Resources\FaceEnrollmentResource;
use App\Services\FaceEnrollmentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Endpoint pendaftaran wajah (PRD Bagian 8): POST /api/face/enroll.
 */
class FaceEnrollmentController extends Controller
{
    public function __construct(private readonly FaceEnrollmentService $faceEnrollment) {}

    /** POST /api/face/enroll */
    public function store(EnrollFaceRequest $request): JsonResponse
    {
        $result = $this->faceEnrollment->enroll($request->user(), $request->validated());

        $message = $result['reenrolled']
            ? 'Pendaftaran ulang wajah berhasil.'
            : 'Pendaftaran wajah berhasil.';

        return (new FaceEnrollmentResource($result['enrollment']))
            ->additional(['message' => $message])
            ->response()
            ->setStatusCode($result['enrollment']->wasRecentlyCreated ? 201 : 200);
    }
}
