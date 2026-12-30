/**
 * Verifikasi wajah 1:1 di browser memakai @vladmandic/human.
 * Aturan kualitas dan pose sama dengan assets/js/face-quality.js + human-engine.js.
 * Backend hanya menerima embedding, skor liveness, dan skor anti-spoofing.
 */
import { Human } from '@vladmandic/human';

export const HUMAN_VERSION = '3.3.6';
export const EMBEDDING_DIMENSION = 1024;
export const FACE_MATCH_THRESHOLD = 0.6;
export const FACE_MATCH_METRIC = 'euclidean_distance' as const;

/** Profil deteksi standar aplikasi absensi (seimbang/praktis, tanpa gestur berlebihan). */
export const FACE_PROFILE = 'standard' as const;

export type FaceZone = 'pass' | 'review' | 'reject';

/** Ambang kualitas verifikasi standar. Nilai seimbang untuk HP, tidak ekstrem. */
export const FACE_STANDARD = {
  // Lolos normal
  minFaceConfidence: 0.5,
  minFaceSizeRatio: 0.15,
  minAntiSpoof: 0.2,
  minLiveness: 0.2,
  maxAbsYaw: 10,
  // Zona review: skor tipis di bawah target / cahaya kurang ideal
  reviewFaceConfidence: 0.35,
  reviewFaceSizeRatio: 0.1,
  reviewAntiSpoof: 0.1,
  reviewLiveness: 0.1,
  reviewMaxAbsYaw: 18,
  // Zona reject: gagal telak / wajah terlalu kecil atau terpotong parah
  severeFaceSizeRatio: 0.08,
  severeFaceConfidence: 0.3,
};

/** Alias kompatibel dengan kode lama. */
export const FACE_QUALITY = {
  minFaceConfidence: FACE_STANDARD.minFaceConfidence,
  minFaceSizeRatio: FACE_STANDARD.minFaceSizeRatio,
  minAntiSpoof: FACE_STANDARD.minAntiSpoof,
  minLiveness: FACE_STANDARD.minLiveness,
};

/** Pose verifikasi: frontal 0–10°. */
export const VERIFY_POSE = {
  id: 'frontal',
  label: 'Frontal',
  instruction: 'Hadapkan wajah lurus ke kamera.',
  minAbsYaw: 0,
  maxAbsYaw: FACE_STANDARD.maxAbsYaw,
};

/** Tiga pose pendaftaran sesuai PRD 6.7: frontal, sisi kiri 30–45°, sisi kanan 30–45°. */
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
] as const;

export interface FaceInfo {
  yaw: number | null;
  confidence: number;
  antiSpoof: number;
  liveness: number;
  sizeRatio: number;
  zone: FaceZone;
  rejectReason: string | null;
  faceDetected: boolean;
  faceCount: number;
}

export interface FaceResult {
  ok: boolean;
  zone: FaceZone;
  rejectReason: string | null;
  reasons: string[];
  embedding: number[] | null;
  info: FaceInfo;
}

/** Konfigurasi Human: hanya model yang dibutuhkan (deteksi, mesh, embedding, antispoof, liveness). */
const HUMAN_CONFIG = {
  async: true,
  cacheSensitivity: 0,
  debug: false,
  filter: { enabled: true, equalization: true },
  face: {
    enabled: true,
    detector: { rotation: true, return: true, mask: false, maxDetected: 2, minConfidence: 0.3 },
    mesh: { enabled: true },
    iris: { enabled: false },
    emotion: { enabled: false },
    // faceres = model embedding (1024 angka) -> face.embedding
    description: { enabled: true, skipFrames: 0, skipTime: 0 },
    // antispoof -> face.real, liveness -> face.live
    antispoof: { enabled: true, skipFrames: 0, skipTime: 0 },
    liveness: { enabled: true, skipFrames: 0, skipTime: 0 },
  },
  body: { enabled: false },
  hand: { enabled: false },
  object: { enabled: false },
  gesture: { enabled: true },
};

let humanInstance: Human | null = null;

/** Paksa model Human dimuat ulang setelah enroll ulang agar tidak memakai state/cache lama. */
export function resetHuman(): void {
  humanInstance = null;
}

/** Hash pendek non-rahasia untuk fingerprint embedding/referensi. */
export function shortFingerprint(values: number[]): string {
  let hash = 2166136261;
  for (const value of values) {
    hash ^= Math.round(value * 1e6);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Muat model Human sekali per halaman. Model diambil dari vendor/human/models/ (sama seperti halaman lama). */
export async function initHuman(): Promise<Human> {
  if (humanInstance) return humanInstance;

  const modelBasePath = new URL('vendor/human/models/', document.baseURI).href;
  const human = new Human({ ...HUMAN_CONFIG, modelBasePath } as unknown as ConstructorParameters<typeof Human>[0]);
  await human.load();
  humanInstance = human;

  return humanInstance;
}

interface FaceLike {
  faceScore?: number;
  boxScore?: number;
  real?: number;
  live?: number;
  box?: number[];
  rotation?: { angle?: { yaw?: number } };
  embedding?: number[];
}

/** Hitung sudut yaw wajah dalam derajat (nilai Human dalam radian). Orientasi dinormalisasi dengan abs() agar mirror depan/referensi tidak menolak salah. */
export function getYawDegrees(face: FaceLike): number | null {
  const yaw = face?.rotation?.angle?.yaw;
  if (typeof yaw !== 'number' || Number.isNaN(yaw)) return null;

  return (yaw * 180) / Math.PI;
}

/** Evaluasi hasil deteksi terakhir Human untuk pose frontal verifikasi. */
export function evaluateFace(
  human: Human,
  video: HTMLVideoElement,
  pose: { minAbsYaw: number; maxAbsYaw: number; instruction?: string } = VERIFY_POSE,
): FaceResult {
  const faces = ((human.result?.face ?? []) as unknown as FaceLike[]);
  const faceCount = faces.length;
  const faceDetected = faceCount === 1;

  const info: FaceInfo = {
    yaw: null,
    confidence: 0,
    antiSpoof: 0,
    liveness: 0,
    sizeRatio: 0,
    zone: 'reject',
    rejectReason: null,
    faceDetected,
    faceCount,
  };

  // Reject keras: tidak ada wajah atau lebih dari satu wajah.
  if (faceCount === 0) {
    const reason = 'Wajah tidak terdeteksi. Pastikan wajah berada di tengah kamera.';
    return { ok: false, zone: 'reject', rejectReason: reason, reasons: [reason], embedding: null, info: { ...info, rejectReason: reason } };
  }

  if (faceCount > 1) {
    const reason = 'Lebih dari satu wajah terdeteksi. Pastikan hanya Anda di depan kamera.';
    return { ok: false, zone: 'reject', rejectReason: reason, reasons: [reason], embedding: null, info: { ...info, rejectReason: reason } };
  }

  const face = faces[0];
  const rejectReasons: string[] = [];
  const reviewReasons: string[] = [];

  info.yaw = getYawDegrees(face);
  info.confidence = Number(face.faceScore ?? face.boxScore ?? 0);
  // Jika model tidak mengembalikan skor, jangan blokir (fallback lolos).
  info.antiSpoof = typeof face.real === 'number' ? Number(face.real) : 1;
  info.liveness = typeof face.live === 'number' ? Number(face.live) : 1;

  const box = face.box ?? [0, 0, 0, 0];
  const frameSize = Math.min(video.videoWidth || 0, video.videoHeight || 0);
  info.sizeRatio = frameSize > 0 ? Math.min(box[2], box[3]) / frameSize : 0;

  // Reject keras: wajah terlalu kecil/terpotong parah.
  if (info.sizeRatio < FACE_STANDARD.severeFaceSizeRatio) {
    rejectReasons.push('Wajah terlalu kecil atau terpotong parah. Dekatkan wajah ke kamera.');
  } else if (info.sizeRatio < FACE_STANDARD.minFaceSizeRatio) {
    if (info.sizeRatio < FACE_STANDARD.reviewFaceSizeRatio) {
      rejectReasons.push('Wajah terlalu kecil. Dekatkan wajah ke kamera.');
    } else {
      reviewReasons.push('Wajah agak kecil. Dekatkan sedikit ke kamera.');
    }
  }

  // Kualitas deteksi: reject jika sangat rendah, review jika tipis di bawah target.
  if (info.confidence < FACE_STANDARD.severeFaceConfidence) {
    rejectReasons.push('Wajah kurang jelas. Perbaiki pencahayaan dan posisikan wajah di tengah kamera.');
  } else if (info.confidence < FACE_STANDARD.minFaceConfidence) {
    if (info.confidence < FACE_STANDARD.reviewFaceConfidence) {
      rejectReasons.push('Wajah kurang jelas. Perbaiki pencahayaan dan posisikan wajah di tengah kamera.');
    } else {
      reviewReasons.push('Pencahayaan/kualitas wajah kurang ideal. Perbaiki cahaya lalu coba lagi.');
    }
  }

  // Anti-spoofing: reject jika gagal telak, review jika tipis.
  if (info.antiSpoof < FACE_STANDARD.reviewAntiSpoof) {
    rejectReasons.push('Anti-spoofing gagal. Pastikan yang terlihat adalah wajah Anda langsung, bukan foto/layar.');
  } else if (info.antiSpoof < FACE_STANDARD.minAntiSpoof) {
    reviewReasons.push('Skor anti-spoofing rendah. Pastikan wajah terlihat langsung.');
  }

  // Liveness praktis: cukup wajah aktif/stabil saat capture.
  if (info.liveness < FACE_STANDARD.reviewLiveness) {
    rejectReasons.push('Liveness belum lolos. Pastikan Anda menghadap kamera secara langsung.');
  } else if (info.liveness < FACE_STANDARD.minLiveness) {
    reviewReasons.push('Skor liveness rendah. Pastikan wajah aktif dan stabil.');
  }

  const yawAbs = info.yaw === null ? null : Math.abs(info.yaw);

  if (yawAbs === null) {
    reviewReasons.push('Sudut wajah belum dapat dihitung. Pastikan seluruh wajah terlihat.');
  } else if (yawAbs > FACE_STANDARD.reviewMaxAbsYaw) {
    rejectReasons.push('Posisi wajah terlalu miring. Hadapkan wajah lebih lurus ke kamera.');
  } else if (yawAbs > pose.maxAbsYaw) {
    if (yawAbs > FACE_STANDARD.reviewMaxAbsYaw) {
      rejectReasons.push('Posisi wajah terlalu miring. Hadapkan wajah lebih lurus ke kamera.');
    } else {
      reviewReasons.push('Sudut wajah sedikit miring. Luruskan wajah ke kamera.');
    }
  } else if (yawAbs < pose.minAbsYaw) {
    reviewReasons.push('Sudut wajah belum sesuai. Hadapkan wajah lurus ke kamera.');
  }

  const embedding = Array.isArray(face.embedding) ? face.embedding : null;

  if (!embedding || embedding.length !== EMBEDDING_DIMENSION) {
    rejectReasons.push('Embedding wajah tidak tersedia. Ulangi pemindaian.');
  } else if (embedding.some((value) => !Number.isFinite(value))) {
    rejectReasons.push('Embedding wajah tidak valid.');
  }

  const zone: FaceZone = rejectReasons.length > 0
    ? 'reject'
    : reviewReasons.length > 0
      ? 'review'
      : 'pass';

  const reasons = zone === 'reject' ? rejectReasons : zone === 'review' ? reviewReasons : [];
  const rejectReason = zone === 'reject' ? rejectReasons[0] ?? 'Verifikasi wajah gagal.' : null;
  const ok = zone !== 'reject';

  // Crop dinormalisasi lewat ukuran frame asli; mirror dinormalisasi lewat abs(yaw), sehingga depan/referensi konsisten.
  return {
    ok,
    zone,
    rejectReason,
    reasons,
    embedding: ok ? embedding : null,
    info: {
      ...info,
      zone,
      rejectReason,
      faceDetected: true,
      faceCount: 1,
    },
  };
}

/** Nilai `model_version` (dipakai bila perlu). */
export function getModelVersion(human: Human): string {
  const version = (human as unknown as { version?: string })?.version || HUMAN_VERSION;
  return `human-${version}/faceres`;
}