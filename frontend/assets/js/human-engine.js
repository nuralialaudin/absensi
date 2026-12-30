/**
 * Inisialisasi @vladmandic/human di browser.
 * Semua deteksi, anti-spoofing, liveness, dan ekstraksi embedding berjalan
 * di browser. Backend hanya menerima embedding, bukan proses Human.
 *
 * Logika kualitas/pose ada di face-quality.js (tanpa dependensi browser).
 */
import { Human } from '../../vendor/human/human.esm.js';

export {
  EMBEDDING_DIMENSION,
  ENROLL_POSES,
  FACE_QUALITY,
  HUMAN_VERSION,
  evaluateFace,
  getFaceGestures,
  getModelVersion,
  getYawDegrees,
} from './face-quality.js';

const MODEL_BASE = new URL('../../vendor/human/models/', import.meta.url).href;

/** Konfigurasi Human: hanya model yang dibutuhkan (deteksi, mesh, embedding, antispoof, liveness). */
export const HUMAN_CONFIG = {
  modelBasePath: MODEL_BASE,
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

let humanInstance = null;

/**
 * Muat model Human sekali per halaman.
 * @param {(message: string) => void} [onProgress]
 */
export async function initHuman(onProgress = () => {}) {
  if (humanInstance) return humanInstance;

  onProgress('Memuat model deteksi wajah (Human)...');
  const human = new Human(HUMAN_CONFIG);
  await human.load();
  humanInstance = human;

  return humanInstance;
}

export function getHuman() {
  return humanInstance;
}

export function getModelBasePath() {
  return MODEL_BASE;
}
