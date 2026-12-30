import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from 'react';
import { getAuthToken, submitAttendance } from './api';

/* ============================ Tipe & konstanta ============================ */

export type StepNumber = 1 | 2 | 3;
export type FlowState = 'idle' | 'capturing' | 'reviewing' | 'submitting' | 'error';
export type CameraStatus = 'starting' | 'ready' | 'denied' | 'unavailable';
export type FacingMode = 'user' | 'environment';
export type AttendanceMode = 'clock-in' | 'clock-out';

export interface StepConfig {
  step: StepNumber;
  label: string;
  shortLabel: string;
  prompt: string;
}

export interface GpsMeta {
  lat: number;
  lng: number;
  accuracy: number;
}

export interface PhotoCapture {
  step: StepNumber;
  label: string;
  blob: Blob;
  previewUrl: string;
  mimeType: string;
  capturedAt: string;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
}

interface AttendanceVerificationProps {
  mode?: AttendanceMode;
  /** Izinkan memilih foto dari galeri. Bila false, tombol sekunder membuka kamera langsung. */
  allowGallery?: boolean;
}

const STEPS: StepConfig[] = [
  {
    step: 1,
    label: 'Foto Wajah / Selfie',
    shortLabel: 'Selfie',
    prompt: 'Posisikan wajah Anda di dalam bingkai',
  },
  {
    step: 2,
    label: 'Area Kerja',
    shortLabel: 'Area Kerja',
    prompt: 'Posisikan area kerja Anda dalam bingkai',
  },
  {
    step: 3,
    label: 'Bukti Aktivitas',
    shortLabel: 'Bukti Aktivitas',
    prompt: 'Posisikan bukti aktivitas atau pekerjaan Anda dalam bingkai',
  },
];

const MAX_IMAGE_WIDTH = 1280;
const JPEG_QUALITY = 0.8;
const GPS_TIMEOUT_MS = 12000;
const DIAGNOSTIC_MODE = true;
const GPS_SOFT_WARNING_THRESHOLD = 50;
const MAX_DEBUG_LOGS = 50;

interface DebugLogEntry {
  timestamp: string;
  action: string;
  attemptNumber: number;
  cameraErrorName: string | null;
  cameraErrorMessage: string | null;
  videoWidth: number | null;
  videoHeight: number | null;
  facingMode: FacingMode;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsAccuracy: number | null;
  distanceMeters: number | null;
  dexieStatus: string;
  syncStatus: string;
  result: string;
  rejectReason: string | null;
  diagnosticMode: boolean;
}

/* ============================ Utilitas gambar ============================ */

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Gagal mengompresi foto.'))),
      'image/jpeg',
      JPEG_QUALITY,
    );
  });
}

async function compressSource(source: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const scale = Math.min(1, MAX_IMAGE_WIDTH / width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));

  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas tidak tersedia di browser ini.');

  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvasToBlob(canvas);
}

async function compressFile(file: File): Promise<Blob> {
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (file.type && !allowed.includes(file.type)) {
    throw new Error('Format foto harus JPG, PNG, atau WEBP.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Foto dari galeri tidak dapat dibaca.'));
      img.src = objectUrl;
    });
    return await compressSource(image, image.naturalWidth || image.width, image.naturalHeight || image.height);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Mock capture: gambar contoh ketika kamera ditolak atau tidak tersedia. */
async function createMockPhoto(step: StepConfig): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia di browser ini.');

  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, '#0f172a');
  gradient.addColorStop(0.55, '#1e3a8a');
  gradient.addColorStop(1, '#334155');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.arc(canvas.width * 0.82, canvas.height * 0.2, 260, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 64px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Mode Pratinjau', canvas.width / 2, canvas.height / 2 - 40);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 42px Inter, system-ui, sans-serif';
  ctx.fillText(`Foto ${step.step}: ${step.label}`, canvas.width / 2, canvas.height / 2 + 36);

  ctx.fillStyle = '#93c5fd';
  ctx.font = '500 30px Inter, system-ui, sans-serif';
  ctx.fillText('Kamera tidak tersedia saat foto dibuat', canvas.width / 2, canvas.height / 2 + 100);

  return canvasToBlob(canvas);
}

/* ============================ GPS ============================ */

function requestGps(): Promise<GpsMeta> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Browser tidak mendukung geolokasi.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: Number(position.coords.accuracy.toFixed(2)),
        });
      },
      (error) => {
        const messages: Record<number, string> = {
          1: 'Akses lokasi ditolak. Izinkan lokasi untuk metadata absensi.',
          2: 'Lokasi tidak tersedia. Aktifkan GPS lalu coba lagi.',
          3: 'Waktu pengambilan lokasi habis. Coba lagi di area terbuka.',
        };
        reject(new Error(messages[error.code] || 'Gagal mengambil lokasi.'));
      },
      { enableHighAccuracy: true, timeout: GPS_TIMEOUT_MS, maximumAge: 30000 },
    );
  });
}

/* ============================ Ikon SVG ============================ */

type IconProps = { className?: string };

function BackIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function InfoIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <path d="M12 8h.01" />
    </svg>
  );
}

function CameraIcon({ className = 'h-6 w-6' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M4 8h2.5l1.5-2h8l1.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z" />
      <circle cx="12" cy="14" r="3.2" />
    </svg>
  );
}

function FlipIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M4 7h11a4 4 0 0 1 0 8H8" />
      <path d="M7 4 4 7l3 3" />
      <path d="M11 17h7a4 4 0 0 0 0-8" />
      <path d="m17 14 3 3-3 3" />
    </svg>
  );
}

function FlashIcon({ className = 'h-5 w-5', off = false }: IconProps & { off?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  );
}

function CheckIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="m5 12 4.5 4.5L19 7" />
    </svg>
  );
}

function GalleryIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="m21 15-4.5-4.5L7 20" />
    </svg>
  );
}

function CloseIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function Spinner({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={`${className} animate-spin`} aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function ShieldIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 3 5 6v5c0 5 3.5 8.5 7 10 3.5-1.5 7-5 7-10V6l-7-3Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function MapPinIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

/* ============================ Komponen kecil ============================ */

function ModalShell({
  children,
  onClose,
  labelledBy,
}: {
  children: ReactNode;
  onClose: () => void;
  labelledBy: string;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center sm:p-4" role="presentation">
      <button
        type="button"
        aria-label="Tutup dialog"
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className="relative z-10 w-full max-w-[390px] rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl shadow-slate-900/20"
      >
        {children}
      </div>
    </div>
  );
}

/* ============================ Komponen utama ============================ */

export default function AttendanceVerification({
  mode = 'clock-in',
  allowGallery = true,
}: AttendanceVerificationProps) {
  /* --- State mesin alur --- */
  const [flowState, setFlowState] = useState<FlowState>('idle');
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('starting');
  const [facingMode, setFacingMode] = useState<FacingMode>('user');
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [flashOn, setFlashOn] = useState(false);
  const [flashFx, setFlashFx] = useState(false);
  const [photos, setPhotos] = useState<Partial<Record<StepNumber, PhotoCapture>>>({});
  const [activeStep, setActiveStep] = useState<StepNumber>(1);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string | null>(null);
  const [gps, setGps] = useState<GpsMeta | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [retakeTarget, setRetakeTarget] = useState<StepNumber | null>(null);
  const [success, setSuccess] = useState<{ message: string } | null>(null);
  const [pulseStep, setPulseStep] = useState<StepNumber | null>(null);
  const [attemptNumber, setAttemptNumber] = useState(0);
  const [debugLogs, setDebugLogs] = useState<DebugLogEntry[]>([]);
  const [debugOpen, setDebugOpen] = useState(false);
  const debugLogsRef = useRef<DebugLogEntry[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const photosRef = useRef(photos);
  const advanceTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  photosRef.current = photos;

  const pushLog = useCallback(
    (entry: Partial<DebugLogEntry> & { action: string; result: string }) => {
      const video = videoRef.current;
      const next: DebugLogEntry = {
        timestamp: new Date().toISOString(),
        action: entry.action,
        attemptNumber: entry.attemptNumber ?? attemptNumber,
        cameraErrorName: entry.cameraErrorName ?? null,
        cameraErrorMessage: entry.cameraErrorMessage ?? null,
        videoWidth: entry.videoWidth ?? (video?.videoWidth ?? null),
        videoHeight: entry.videoHeight ?? (video?.videoHeight ?? null),
        facingMode: entry.facingMode ?? facingMode,
        gpsLat: entry.gpsLat ?? (gps?.lat ?? null),
        gpsLng: entry.gpsLng ?? (gps?.lng ?? null),
        gpsAccuracy: entry.gpsAccuracy ?? (gps?.accuracy ?? null),
        distanceMeters: entry.distanceMeters ?? null,
        dexieStatus: entry.dexieStatus ?? 'n/a',
        syncStatus: entry.syncStatus ?? 'direct-submit',
        result: entry.result,
        rejectReason: entry.rejectReason ?? rejectReason,
        diagnosticMode: DIAGNOSTIC_MODE,
      };
      setDebugLogs((prev) => {
        const updated = [...prev, next].slice(-MAX_DEBUG_LOGS);
        debugLogsRef.current = updated;
        return updated;
      });
    },
    [attemptNumber, facingMode, gps],
  );

  const clearDebugLogs = useCallback(() => {
    setDebugLogs([]);
    debugLogsRef.current = [];
  }, []);

  const copyDebugLogs = useCallback(async () => {
    const text = debugLogsRef.current
      .map((entry) => JSON.stringify(entry))
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback: noop
    }
  }, []);

  const completedCount = useMemo(
    () => STEPS.filter((step) => Boolean(photos[step.step])).length,
    [photos],
  );
  const allDone = completedCount === STEPS.length;
  const activeConfig = STEPS.find((step) => step.step === activeStep) ?? STEPS[0];
  const nextMissingStep = STEPS.find((step) => !photos[step.step])?.step ?? null;
  const canCapture = flowState !== 'submitting' && flowState !== 'capturing' && !photos[activeStep];

  const title = mode === 'clock-out' ? 'Absen Keluar - Verifikasi' : 'Absen Masuk - Verifikasi';

  /* --- Hentikan kamera --- */
  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  /* --- Nyalakan kamera (dengan fallback) --- */
  useEffect(() => {
    let cancelled = false;

    async function start() {
      stopStream();
      setCameraStatus('starting');
      setCameraError(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStatus('unavailable');
        setCameraError('Browser atau koneksi ini tidak mengizinkan akses kamera. Gunakan HTTPS atau localhost.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode,
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }

        if (!cancelled) {
          setCameraStatus('ready');
          setFlowState((prev) => (prev === 'reviewing' || prev === 'submitting' ? prev : 'capturing'));
          pushLog({ action: 'camera-start', result: 'success' });
        }
      } catch (error) {
        if (cancelled) return;
        const name = (error as DOMException)?.name;
        setCameraStatus(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable');
        pushLog({ action: 'camera-start', result: 'error', cameraErrorName: name ?? null, cameraErrorMessage: (error as Error).message });
        const message = name === 'NotAllowedError'
          ? 'Izin kamera ditolak. Izinkan kamera di pengaturan browser, atau lanjutkan dengan mode pratinjau.'
          : name === 'NotFoundError' || name === 'DevicesNotFoundError'
            ? 'Kamera tidak ditemukan. Anda tetap dapat mengambil foto dalam mode pratinjau.'
            : `Kamera tidak dapat dibuka: ${(error as Error).message}`;
        setCameraError(message);
        setRejectReason('camera_error');
        setFlowState('idle');
      }
    }

    start();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [facingMode, cameraAttempt, stopStream]);

  /* --- Jaga autentikasi: arahkan ke login bila token tidak ada --- */
  useEffect(() => {
    if (!getAuthToken()) window.location.replace('login.html');
  }, []);

  /* --- Ambil GPS saat halaman dibuka --- */
  useEffect(() => {
    let cancelled = false;
    requestGps()
      .then((meta) => {
        if (!cancelled) {
          setGps(meta);
          setGpsError(null);
          pushLog({ action: 'gps', result: 'success', gpsLat: meta.lat, gpsLng: meta.lng, gpsAccuracy: meta.accuracy });
        }
      })
      .catch((error: Error) => {
        if (!cancelled) setGpsError(error.message);
        pushLog({ action: 'gps', result: 'error', cameraErrorMessage: error.message });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* --- Bersihkan URL objek dan timer --- */
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopStream();
      Object.values(photosRef.current).forEach((photo) => {
        if (photo?.previewUrl) URL.revokeObjectURL(photo.previewUrl);
      });
      if (advanceTimerRef.current) window.clearTimeout(advanceTimerRef.current);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, [stopStream]);

  /* --- Efek kilat visual --- */
  const triggerFlashFx = useCallback(() => {
    if (!flashOn) return;
    setFlashFx(true);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlashFx(false), 140);
  }, [flashOn]);

  /* --- Ambil foto dari kamera / file / mock --- */
  const savePhoto = useCallback(
    async (stepConfig: StepConfig, getBlob: () => Promise<Blob>) => {
      setErrorMessage(null);
      setRejectReason(null);
      setFlowState('capturing');
      setAttemptNumber((value) => value + 1);

      try {
        triggerFlashFx();
        const blob = await getBlob();
        const gpsSnapshot = gps;

        const photo: PhotoCapture = {
          step: stepConfig.step,
          label: stepConfig.label,
          blob,
          previewUrl: URL.createObjectURL(blob),
          mimeType: blob.type || 'image/jpeg',
          capturedAt: new Date().toISOString(),
          lat: gpsSnapshot?.lat ?? null,
          lng: gpsSnapshot?.lng ?? null,
          accuracy: gpsSnapshot?.accuracy ?? null,
        };

        const old = photos[stepConfig.step];
        if (old?.previewUrl) URL.revokeObjectURL(old.previewUrl);

        const updated = { ...photos, [stepConfig.step]: photo };
        const nextStep = STEPS.find((item) => !updated[item.step])?.step ?? stepConfig.step;

        setPhotos(updated);
        setPulseStep(stepConfig.step);
        setFlowState('reviewing');
        pushLog({ action: 'capture', attemptNumber: attemptNumber + 1, result: 'success', gpsLat: gpsSnapshot?.lat ?? null, gpsLng: gpsSnapshot?.lng ?? null, gpsAccuracy: gpsSnapshot?.accuracy ?? null });

        if (advanceTimerRef.current) window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = window.setTimeout(() => {
          if (!mountedRef.current) return;
          setActiveStep(nextStep);
          setPulseStep(null);
          setFlowState('capturing');
        }, 900);
      } catch (error) {
        setFlowState('error');
        setErrorMessage((error as Error).message || 'Gagal mengambil foto. Coba lagi.');
        pushLog({ action: 'capture', attemptNumber: attemptNumber + 1, result: 'error', cameraErrorMessage: (error as Error).message });
      }
    },
    [gps, photos, triggerFlashFx],
  );

  const handleShutter = useCallback(() => {
    if (!canCapture) return;
    const stepConfig = activeConfig;
    void savePhoto(stepConfig, async () => {
      const video = videoRef.current;
      if (cameraStatus === 'ready' && video && video.videoWidth > 0) {
        return compressSource(video, video.videoWidth, video.videoHeight);
      }
      return createMockPhoto(stepConfig);
    });
  }, [activeConfig, cameraStatus, canCapture, savePhoto]);

  const handleGalleryChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      const stepConfig = activeConfig;
      void savePhoto(stepConfig, () => compressFile(file));
    },
    [activeConfig, savePhoto],
  );

  const handleSecondaryAction = useCallback(() => {
    if (allowGallery) {
      galleryInputRef.current?.click();
      return;
    }
    // Kebijakan: kamera langsung saja
    setCameraStatus('starting');
    setCameraAttempt((value) => value + 1);
  }, [allowGallery]);

  const handleFlip = useCallback(() => {
    setFacingMode((current) => (current === 'user' ? 'environment' : 'user'));
  }, []);

  const handleRetryCamera = useCallback(() => {
    setCameraAttempt((value) => value + 1);
  }, []);

  const handleConfirmRetake = useCallback(() => {
    if (!retakeTarget) return;
    const old = photos[retakeTarget];
    if (old?.previewUrl) URL.revokeObjectURL(old.previewUrl);
    const updated = { ...photos };
    delete updated[retakeTarget];
    setPhotos(updated);
    setActiveStep(retakeTarget);
    setRetakeTarget(null);
    setFlowState('capturing');
    setErrorMessage(null);
    pushLog({ action: 'retake', result: 'success' });
  }, [photos, retakeTarget]);

  const handleCancel = useCallback(() => {
    if (advanceTimerRef.current) window.clearTimeout(advanceTimerRef.current);
    Object.values(photos).forEach((photo) => {
      if (photo?.previewUrl) URL.revokeObjectURL(photo.previewUrl);
    });
    setPhotos({});
    setActiveStep(1);
    setErrorMessage(null);
    setRejectReason(null);
    setFlowState(cameraStatus === 'ready' ? 'capturing' : 'idle');
    setSuccess(null);
  }, [cameraStatus, photos]);

  /* --- Kirim absensi --- */
  const handleSubmit = useCallback(async () => {
    if (!allDone || flowState === 'submitting') return;

    setFlowState('submitting');
    setErrorMessage(null);
    pushLog({ action: 'submit', result: 'start' });

    try {
      let gpsMeta = gps;
      if (!gpsMeta) {
        gpsMeta = await requestGps();
        setGps(gpsMeta);
        setGpsError(null);
      }

      const formData = new FormData();
      formData.append('mode', mode);
      formData.append('latitude', String(gpsMeta.lat));
      formData.append('longitude', String(gpsMeta.lng));
      formData.append('accuracy', String(gpsMeta.accuracy));

      const metadata = STEPS.map((step) => {
        const photo = photos[step.step]!;
        return {
          step: photo.step,
          label: photo.label,
          mimeType: photo.mimeType,
          capturedAt: photo.capturedAt,
          lat: photo.lat,
          lng: photo.lng,
          accuracy: photo.accuracy,
        };
      });
      formData.append('metadata', JSON.stringify(metadata));

      STEPS.forEach((step) => {
        const photo = photos[step.step]!;
        formData.append(`photo_${step.step}`, photo.blob, `step-${step.step}.jpg`);
      });

      const result = await submitAttendance(formData);
      if (!mountedRef.current) return;
      stopStream();
      setSuccess({ message: result.message });
      pushLog({ action: 'submit', result: 'success' });
      setFlowState('idle');
    } catch (error) {
      if (!mountedRef.current) return;
      setFlowState('error');
      setErrorMessage((error as Error).message || 'Gagal mengirim absensi. Coba lagi.');
      setRejectReason('api_error');
      pushLog({ action: 'submit', result: 'error', cameraErrorMessage: (error as Error).message });
    }
  }, [allDone, flowState, gps, mode, photos, stopStream]);

  /* --- Teks status untuk live region --- */
  const statusText = useMemo(() => {
    if (flowState === 'submitting') return 'Mengirim absensi...';
    if (flowState === 'error' && errorMessage) return errorMessage;
    if (flowState === 'reviewing') return 'Foto berhasil disimpan.';
    if (cameraStatus === 'denied') return 'Izin kamera ditolak. Mode pratinjau aktif.';
    if (cameraStatus === 'unavailable') return 'Kamera tidak tersedia. Mode pratinjau aktif.';
    if (cameraStatus === 'starting') return 'Menyalakan kamera...';
    if (allDone) return 'Ketiga foto sudah lengkap. Siap dikirim.';
    return activeConfig.prompt;
  }, [activeConfig.prompt, allDone, cameraStatus, errorMessage, flowState]);

  /* --- Layar sukses --- */
  if (success) {
    return (
      <div className="flex min-h-screen w-full justify-center overflow-x-hidden bg-[#F4F7FC]">
        <div className="flex min-h-screen w-full max-w-[430px] flex-col items-center justify-center bg-[#F4F7FC] px-6 text-center sm:my-6 sm:min-h-[760px] sm:rounded-[28px] sm:border sm:border-slate-200 sm:shadow-2xl sm:shadow-slate-900/10">
          <div className="flex h-24 w-24 animate-pop-in items-center justify-center rounded-full bg-emerald-50 ring-8 ring-emerald-50/70">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/30">
              <CheckIcon className="h-9 w-9" />
            </div>
          </div>
          <h1 className="mt-6 text-xl font-semibold tracking-tight text-slate-900">Absensi berhasil dikirim</h1>
          <p className="mt-2 max-w-[300px] text-sm leading-relaxed text-slate-500">{success.message}</p>
          <button
            type="button"
            onClick={() => { window.location.href = 'attendance.html'; }}
            className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-700/20 transition hover:bg-[#1D4ED8] active:scale-[0.99]"
          >
            Lanjut ke Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full justify-center overflow-x-hidden bg-[#F4F7FC]">
      <div className="relative flex min-h-screen w-full max-w-[430px] flex-col bg-[#F4F7FC] sm:my-6 sm:min-h-[820px] sm:rounded-[28px] sm:border sm:border-slate-200 sm:shadow-2xl sm:shadow-slate-900/10">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 bg-[linear-gradient(160deg,#0B2D72_0%,#1D4ED8_55%,#2563EB_100%)] px-3 py-2 pt-[calc(8px+env(safe-area-inset-top))] text-white shadow-[0_8px_24px_rgba(29,78,216,0.22)] sm:rounded-t-[28px]">
          <button
            type="button"
            aria-label="Kembali"
            onClick={() => window.history.back()}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-white transition hover:bg-white/15 active:scale-95"
          >
            <BackIcon />
          </button>
          <h1 className="flex-1 text-center text-[15px] font-semibold tracking-tight text-white">{title}</h1>
          <button
            type="button"
            aria-label="Buka informasi verifikasi"
            onClick={() => setHelpOpen(true)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-white transition hover:bg-white/15 active:scale-95"
          >
            <InfoIcon />
          </button>
        </header>

        <main className="flex-1 space-y-4 px-4 pb-4 pt-4">
          {/* Stepper card */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-900/5" aria-label="Progres pengambilan foto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight text-slate-900">Ambil 3 Foto Kehadiran</h2>
                <p className="mt-1 text-xs text-slate-500" aria-live="polite">
                  Langkah {allDone ? 3 : activeStep} dari 3: {allDone ? 'Selesai' : activeConfig.label}
                </p>
              </div>
              <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${allDone ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'}`}>
                {allDone ? <CheckIcon className="h-3 w-3" /> : null}
                {completedCount}/3
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {DIAGNOSTIC_MODE && (
                <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-200">
                  Mode longgar aktif
                </span>
              )}
              {gps && gps.accuracy > GPS_SOFT_WARNING_THRESHOLD && (
                <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-200">
                  Akurasi GPS kurang ideal ({gps.accuracy} m)
                </span>
              )}
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2" role="progressbar" aria-valuemin={0} aria-valuemax={3} aria-valuenow={completedCount} aria-label={`${completedCount} dari 3 foto selesai`}>
              {STEPS.map((step) => {
                const done = Boolean(photos[step.step]);
                const active = !done && step.step === activeStep && !allDone;
                return (
                  <div
                    key={step.step}
                    className={`h-2 rounded-full transition-colors duration-300 ${
                      done ? 'bg-emerald-500' : active ? 'bg-blue-600' : 'bg-slate-200'
                    }`}
                  />
                );
              })}
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              Silakan ambil 3 foto wajib untuk verifikasi kehadiran: 1. Selfie, 2. Area Kerja, 3. Bukti Aktivitas.
            </p>
          </section>

          {/* Kamera */}
          <section aria-label="Pratinjau kamera">
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-slate-900 shadow-md shadow-slate-900/15">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''} ${cameraStatus === 'ready' ? '' : 'hidden'}`}
              />
              {cameraStatus !== 'ready' && (
                <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-slate-800 px-6 text-center">
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-white/10 text-white/80">
                    {cameraStatus === 'starting' ? <Spinner className="h-7 w-7" /> : <CameraIcon className="h-7 w-7" />}
                  </div>
                  <p className="text-sm font-semibold text-white">
                    {cameraStatus === 'starting' ? 'Menyalakan kamera...' : cameraStatus === 'denied' ? 'Izin kamera ditolak' : 'Kamera tidak tersedia'}
                  </p>
                  <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-slate-400">
                    {cameraError || 'Anda tetap dapat mengambil foto dalam mode pratinjau.'}
                  </p>
                  {cameraStatus !== 'starting' && (
                    <button
                      type="button"
                      onClick={handleRetryCamera}
                      className="mt-3 rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
                    >
                      Coba Nyalakan Kamera
                    </button>
                  )}
                </div>
              )}

              {/* Grid rule-of-thirds */}
              <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/20" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/20" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/20" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/20" />
              </div>

              {/* Sudut bingkai */}
              <div className="pointer-events-none absolute inset-4" aria-hidden="true">
                <span className="absolute left-0 top-0 h-7 w-7 rounded-tl-lg border-l-[3px] border-t-[3px] border-white/90" />
                <span className="absolute right-0 top-0 h-7 w-7 rounded-tr-lg border-r-[3px] border-t-[3px] border-white/90" />
                <span className="absolute bottom-0 left-0 h-7 w-7 rounded-bl-lg border-b-[3px] border-l-[3px] border-white/90" />
                <span className="absolute bottom-0 right-0 h-7 w-7 rounded-br-lg border-b-[3px] border-r-[3px] border-white/90" />
              </div>

              {/* Kilat */}
              {flashFx && <div className="pointer-events-none absolute inset-0 bg-white/85" aria-hidden="true" />}

              {/* Tombol kilat */}
              <button
                type="button"
                aria-label={flashOn ? 'Matikan kilat' : 'Nyalakan kilat'}
                aria-pressed={flashOn}
                onClick={() => setFlashOn((value) => !value)}
                className={`absolute left-3 top-3 inline-flex h-10 w-10 items-center justify-center rounded-full border backdrop-blur transition active:scale-95 ${
                  flashOn ? 'border-amber-300/60 bg-amber-400/90 text-slate-900' : 'border-white/20 bg-black/35 text-white hover:bg-black/50'
                }`}
              >
                <FlashIcon className="h-[18px] w-[18px]" off={!flashOn} />
              </button>

              {/* Tombol ganti kamera */}
              <button
                type="button"
                aria-label="Ganti kamera depan atau belakang"
                onClick={handleFlip}
                className="absolute right-3 top-3 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/35 text-white backdrop-blur transition hover:bg-black/50 active:scale-95"
              >
                <FlipIcon className="h-[18px] w-[18px]" />
              </button>

              {/* Status kecil di tengah atas */}
              <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2" aria-hidden="true">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold backdrop-blur ${
                  flowState === 'reviewing'
                    ? 'bg-emerald-500/90 text-white'
                    : cameraStatus === 'ready'
                      ? 'bg-black/35 text-white'
                      : 'bg-amber-500/90 text-white'
                }`}>
                  {flowState === 'reviewing' ? <CheckIcon className="h-3 w-3" /> : <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                  {flowState === 'reviewing' ? 'Foto tersimpan' : cameraStatus === 'ready' ? 'Kamera aktif' : 'Mode pratinjau'}
                </span>
              </div>

              {/* Prompt bawah */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent px-4 pb-3 pt-10">
                <p className="text-center text-xs font-medium text-white drop-shadow-sm">{activeConfig.prompt}</p>
              </div>
            </div>
          </section>

          {/* Strip thumbnail */}
          <section aria-label="Daftar foto">
            <div className="grid grid-cols-3 gap-3">
              {STEPS.map((step) => {
                const photo = photos[step.step];
                const active = !photo && step.step === activeStep && !allDone;
                const pulsing = pulseStep === step.step;

                return (
                  <button
                    key={step.step}
                    type="button"
                    aria-label={photo ? `Ulangi ${step.label}` : `Pilih langkah ${step.step}: ${step.label}`}
                    onClick={() => {
                      if (photo) setRetakeTarget(step.step);
                      else setActiveStep(step.step);
                    }}
                    className={`relative flex aspect-[4/3] flex-col items-center justify-center overflow-hidden rounded-xl border-2 text-center transition-all duration-200 ${
                      photo
                        ? 'border-emerald-500 bg-emerald-50 shadow-sm shadow-emerald-500/10'
                        : active
                          ? 'animate-pulse-ring border-dashed border-blue-600 bg-blue-50/60'
                          : 'border-dashed border-slate-300 bg-slate-50 hover:border-slate-400'
                    }`}
                  >
                    {photo ? (
                      <>
                        <img src={photo.previewUrl} alt={step.label} className="absolute inset-0 h-full w-full object-cover" />
                        <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1.5 py-1 text-[10px] font-semibold text-white">
                          {step.step}. {step.shortLabel}
                        </span>
                        <span className={`absolute right-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold text-white shadow ${pulsing ? 'animate-pop-in' : ''}`}>
                          <CheckIcon className="h-2.5 w-2.5" /> Berhasil
                        </span>
                      </>
                    ) : (
                      <div className="px-1.5">
                        <span className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                          active ? 'bg-blue-600 text-white shadow-md shadow-blue-600/25' : 'bg-slate-200 text-slate-500'
                        }`}>
                          {active ? <CameraIcon className="h-4 w-4" /> : step.step}
                        </span>
                        <span className="mt-1.5 block text-[10px] font-semibold leading-tight text-slate-600">
                          {step.step}. {step.label}
                        </span>
                        <span className={`mt-1 block text-[9px] font-medium ${active ? 'text-blue-600' : 'text-slate-400'}`}>
                          {active ? 'Sedang Diambil' : 'Menunggu'}
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Pesan error */}
          {errorMessage && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-700">
              <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex-1">
                <p className="font-semibold">Terjadi kesalahan</p>
                <p className="mt-0.5 text-red-600">{errorMessage}</p>
              </div>
              <button
                type="button"
                onClick={() => { setErrorMessage(null); setFlowState(cameraStatus === 'ready' ? 'capturing' : 'idle'); }}
                className="shrink-0 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-red-700 shadow-sm ring-1 ring-red-200 transition hover:bg-red-100"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {/* Info GPS */}
          {gpsError && !gps && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-800">
              <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{gpsError} Metadata lokasi akan dicoba ulang saat mengirim.</span>
            </div>
          )}

          {/* Kontrol kamera */}
          <section aria-label="Kontrol kamera" className="flex items-center justify-between gap-4 px-2 pb-1">
            <button
              type="button"
              aria-label={allowGallery ? 'Pilih foto dari galeri' : 'Buka kamera langsung'}
              onClick={handleSecondaryAction}
              disabled={flowState === 'submitting' || allDone}
              className="flex w-[74px] flex-col items-center gap-1.5 rounded-xl px-1 py-1 text-[11px] font-semibold text-slate-600 transition hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white shadow-sm">
                {allowGallery ? <GalleryIcon className="h-[18px] w-[18px]" /> : <CameraIcon className="h-[18px] w-[18px]" />}
              </span>
              {allowGallery ? 'Galeri' : 'Kamera Langsung'}
            </button>

            <button
              type="button"
              aria-label="Ambil foto"
              onClick={handleShutter}
              disabled={!canCapture || allDone}
              className="group relative inline-flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[#2563EB] text-white shadow-xl shadow-blue-700/30 transition active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none"
            >
              <span className="absolute inset-[5px] rounded-full border-2 border-white/70" aria-hidden="true" />
              {flowState === 'capturing' ? <Spinner className="h-7 w-7" /> : <CameraIcon className="h-8 w-8" />}
            </button>

            <button
              type="button"
              aria-label="Batalkan dan reset foto"
              onClick={handleCancel}
              disabled={flowState === 'submitting'}
              className="flex w-[74px] flex-col items-center gap-1.5 rounded-xl px-1 py-1 text-[11px] font-semibold text-slate-600 transition hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white shadow-sm">
                <CloseIcon className="h-[18px] w-[18px]" />
              </span>
              Batal
            </button>
          </section>
        </main>

        {/* CTA lengket di bawah */}
        <div className="sticky bottom-0 z-30 border-t border-slate-100 bg-white/95 px-4 pb-4 pt-3 backdrop-blur safe-bottom sm:rounded-b-[28px]">
          {allDone ? (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={flowState === 'submitting'}
              aria-label="Kirim absensi"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-700/20 transition hover:bg-[#1D4ED8] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {flowState === 'submitting' ? (
                <>
                  <Spinner className="h-4 w-4" /> Mengirim Absensi...
                </>
              ) : (
                <>
                  <ShieldIcon className="h-4 w-4" /> Kirim Absensi (3/3)
                </>
              )}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled
                aria-label={`Kirim absensi, ${completedCount} dari 3 foto`}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-200 px-4 py-3.5 text-sm font-semibold text-slate-500"
              >
                Kirim Absensi ({completedCount}/3)
              </button>
              <p className="mt-2 text-center text-[11px] font-medium text-slate-500">
                Ambil foto ke-{nextMissingStep ?? activeStep} untuk mengirim
              </p>
            </>
          )}
        </div>
      </div>

      {/* Input galeri tersembunyi */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture={allowGallery ? undefined : 'environment'}
        onChange={handleGalleryChange}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      {/* Modal bantuan */}
      {helpOpen && (
        <ModalShell onClose={() => setHelpOpen(false)} labelledBy="help-title">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <ShieldIcon className="h-5 w-5" />
              </span>
              <div>
                <h2 id="help-title" className="text-base font-semibold tracking-tight text-slate-900">Panduan Verifikasi Kehadiran</h2>
                <p className="text-xs text-slate-500">3 foto wajib sebelum absensi dikirim.</p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Tutup panduan"
              onClick={() => setHelpOpen(false)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>

          <ol className="mt-4 space-y-3">
            {STEPS.map((step) => (
              <li key={step.step} className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#2563EB] text-xs font-bold text-white">{step.step}</span>
                <div>
                  <p className="text-sm font-semibold text-slate-800">{step.label}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{step.prompt}.</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs leading-relaxed text-blue-800">
            <p className="font-semibold">Tips agar foto cepat diterima</p>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              <li>Pastikan pencahayaan cukup dan wajah tidak terhalang.</li>
              <li>Pegang kamera stabil dan ikuti bingkai di layar.</li>
              <li>Izinkan akses lokasi agar metadata GPS tersimpan.</li>
            </ul>
          </div>

          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-[#2563EB] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#1D4ED8] active:scale-[0.99]"
          >
            Mengerti
          </button>
        </ModalShell>
      )}

      {/* Konfirmasi ulangi foto */}
      {retakeTarget !== null && (
        <ModalShell onClose={() => setRetakeTarget(null)} labelledBy="retake-title">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600">
              <CameraIcon className="h-5 w-5" />
            </span>
            <div>
              <h2 id="retake-title" className="text-base font-semibold tracking-tight text-slate-900">Ulangi foto ini?</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Foto langkah {retakeTarget} ({STEPS[retakeTarget - 1].label}) akan dihapus dan diganti dengan foto baru.
              </p>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setRetakeTarget(null)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleConfirmRetake}
              className="rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
            >
              Ulangi Foto
            </button>
          </div>
        </ModalShell>
      )}

      {/* Modal log diagnostik */}
      {debugOpen && (
        <ModalShell onClose={() => setDebugOpen(false)} labelledBy="debug-title">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="debug-title" className="text-base font-semibold tracking-tight text-slate-900">Log Diagnostik</h2>
              <p className="text-xs text-slate-500">{debugLogs.length} entri tersimpan.</p>
            </div>
            <button
              type="button"
              aria-label="Tutup log"
              onClick={() => setDebugOpen(false)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 max-h-[320px] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2 font-mono text-[10px] leading-relaxed text-slate-700">
            {debugLogs.length === 0 ? (
              <p className="p-2 text-slate-500">Belum ada log.</p>
            ) : (
              debugLogs.map((entry, index) => (
                <div key={index} className="mb-2 rounded-lg bg-white p-2 shadow-sm ring-1 ring-slate-100">
                  {JSON.stringify(entry)}
                </div>
              ))
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => void copyDebugLogs()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Salin Log
            </button>
            <button
              type="button"
              onClick={clearDebugLogs}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Bersihkan Log
            </button>
          </div>
        </ModalShell>
      )}

      {/* Live region tersembunyi untuk pembaca layar */}
      <p className="sr-only" aria-live="polite">{statusText}</p>
    </div>
  );
}
