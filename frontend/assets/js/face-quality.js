/**
 * Logika penilaian kualitas wajah dan pose pendaftaran (tanpa dependensi browser).
 * Dipisah dari human-engine.js agar mudah diuji dan dipakai ulang di Tahap 5.
 */

export const HUMAN_VERSION = '3.3.6';
export const EMBEDDING_DIMENSION = 1024;

/**
 * Ambang kualitas pendaftaran (PRD 6.7 tidak menyebut angka).
 * Ubah di sini bila perlu menyesuaikan kondisi perangkat.
 */
export const FACE_QUALITY = {
  minFaceConfidence: 0.4,
  minFaceSizeRatio: 0.12,
  minAntiSpoof: 0.1,
  minLiveness: 0.1,
};

/**
 * Tiga pose pendaftaran sesuai PRD 6.7:
 * frontal, sisi kiri 30-45 derajat, sisi kanan 30-45 derajat.
 */
export const ENROLL_POSES = [
  {
    key: 'embedding_1',
    id: 'frontal',
    label: 'Frontal',
    instruction: 'Hadapkan wajah lurus ke kamera.',
    gesture: 'facing center',
    minAbsYaw: 0,
    maxAbsYaw: 10,
  },
  {
    key: 'embedding_2',
    id: 'left',
    label: 'Sisi kiri',
    instruction: 'Putar wajah ke kiri 30–45°.',
    gesture: 'facing left',
    minAbsYaw: 20,
    maxAbsYaw: 40,
  },
  {
    key: 'embedding_3',
    id: 'right',
    label: 'Sisi kanan',
    instruction: 'Putar wajah ke kanan 30–45°.',
    gesture: 'facing right',
    minAbsYaw: 20,
    maxAbsYaw: 40,
  },
];

/** Hitung sudut yaw wajah dalam derajat (nilai Human dalam radian). */
export function getYawDegrees(face) {
  const yaw = face?.rotation?.angle?.yaw;
  if (typeof yaw !== 'number' || Number.isNaN(yaw)) return null;

  return (yaw * 180) / Math.PI;
}

/** Kumpulkan semua gestur wajah yang terdeteksi (mis. "facing left"). */
export function getFaceGestures(human) {
  const gestures = human?.result?.gesture;
  if (!Array.isArray(gestures)) return [];

  return [...new Set(gestures.map((g) => g?.gesture).filter(Boolean))];
}

/**
 * Evaluasi hasil deteksi terakhir Human untuk satu pose.
 * Mengembalikan alasan penolakan bila wajah tidak memenuhi kualitas/pose.
 */
export function evaluateFace(human, video, pose) {
  const faces = human?.result?.face ?? [];
  const info = { yaw: null, confidence: 0, antiSpoof: 0, liveness: 0, sizeRatio: 0 };

  if (faces.length === 0) {
    return { ok: false, reasons: ['Wajah tidak terdeteksi. Pastikan wajah berada di tengah kamera.'], embedding: null, info };
  }

  if (faces.length > 1) {
    return { ok: false, reasons: ['Lebih dari satu wajah terdeteksi. Pastikan hanya Anda di depan kamera.'], embedding: null, info };
  }

  const face = faces[0];
  const reasons = [];

  info.yaw = getYawDegrees(face);
  info.confidence = Number(face.faceScore ?? face.boxScore ?? 0);
  // Jika model tidak mengembalikan skor, jangan blokir (fallback lolos).
  info.antiSpoof = typeof face.real === 'number' ? Number(face.real) : 1;
  info.liveness = typeof face.live === 'number' ? Number(face.live) : 1;

  const box = face.box ?? [0, 0, 0, 0];
  const frameSize = Math.min(video.videoWidth || 0, video.videoHeight || 0);
  info.sizeRatio = frameSize > 0 ? Math.min(box[2], box[3]) / frameSize : 0;

  if (info.confidence < FACE_QUALITY.minFaceConfidence) {
    reasons.push('Wajah kurang jelas. Perbaiki pencahayaan dan posisikan wajah di tengah kamera.');
  }

  if (info.sizeRatio < FACE_QUALITY.minFaceSizeRatio) {
    reasons.push('Wajah terlalu kecil. Dekatkan wajah ke kamera.');
  }

  if (info.antiSpoof < FACE_QUALITY.minAntiSpoof) {
    reasons.push('Anti-spoofing gagal. Pastikan yang terlihat adalah wajah Anda langsung, bukan foto/layar.');
  }

  if (info.liveness < FACE_QUALITY.minLiveness) {
    reasons.push('Liveness belum lolos. Pastikan Anda menghadap kamera secara langsung.');
  }

  const yawAbs = info.yaw === null ? null : Math.abs(info.yaw);

  if (yawAbs === null) {
    reasons.push('Sudut wajah belum dapat dihitung. Pastikan seluruh wajah terlihat.');
  } else if (yawAbs < pose.minAbsYaw || yawAbs > pose.maxAbsYaw) {
    const target = pose.minAbsYaw === 0
      ? `menghadap lurus (0–${pose.maxAbsYaw}°)`
      : `${pose.minAbsYaw}–${pose.maxAbsYaw}°`;
    reasons.push(`Sudut wajah saat ini ${Math.round(yawAbs)}°. Posisi yang diminta: ${target}.`);
  }

  // Pemeriksaan gestur dinonaktifkan agar tidak terlalu ketat; cukup sudut yaw.
  // const gestures = getFaceGestures(human);
  // if (gestures.length > 0 && !gestures.includes(pose.gesture)) {
  //   reasons.push(pose.instruction);
  // }

  const embedding = Array.isArray(face.embedding) ? face.embedding : null;

  if (!embedding || embedding.length !== EMBEDDING_DIMENSION) {
    reasons.push('Embedding wajah tidak tersedia. Ulangi pemindaian.');
  } else if (embedding.some((value) => !Number.isFinite(value))) {
    reasons.push('Embedding wajah tidak valid.');
  }

  return {
    ok: reasons.length === 0,
    reasons,
    embedding: reasons.length === 0 ? embedding : null,
    info,
  };
}

/** Nilai `model_version` yang dikirim ke backend. */
export function getModelVersion(human) {
  return `human-${human?.version || HUMAN_VERSION}/faceres`;
}
