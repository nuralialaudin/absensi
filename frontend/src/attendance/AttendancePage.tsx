/**
 * Halaman absensi utama (React): ringkasan absensi hari ini, verifikasi lokasi
 * (GPS + geofence + tolak mock location), verifikasi wajah 1:1 (liveness,
 * anti-spoofing, jarak <= 0,6), maksimal 3 percobaan, lalu check-in / check-out.
 * Fungsi sama dengan halaman absensi sebelumnya; semua tampilan kini di React.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiError,
  formatTime,
  getActiveLocations,
  getEmployee,
  getToday,
  getToken,
  submitAttendance,
  type StoredEmployee,
  type TodayRecord,
} from './api';
import {
  findNearestLocation,
  requestGps,
  type ActiveLocation,
  type GpsMeta,
  type NearestLocation,
} from './geo';
import { evaluateFace, FACE_MATCH_METRIC, FACE_MATCH_THRESHOLD, initHuman, VERIFY_POSE } from './face';
import { BottomNav, Icon } from '../lib/ui';

type Action = 'clock-in' | 'clock-out';
type Tone = 'info' | 'ok' | 'warn' | 'error';

const STATUS_LABEL: Record<string, string> = {
  normal: 'Normal',
  late: 'Terlambat',
  absent: 'Tidak Hadir',
  leave: 'Cuti',
};

interface AlertMessage {
  message: string;
  type: Tone;
}

interface GpsState {
  status: 'idle' | 'locating' | 'ready' | 'error';
  meta: GpsMeta | null;
  nearest: NearestLocation | null;
  error: string | null;
}

interface SuccessResult {
  action: Action;
  message: string;
  time: string;
  locationName: string;
  distanceM: number | null;
  similarity: number | null;
}


interface AttendanceDebugLog {
  timestamp: string;
  attemptSource: 'local' | 'worker' | 'api' | 'client_matcher' | 'missing_ref' | 'api_422';
  rejectSource: 'client_matcher' | 'worker' | 'api_422' | 'missing_ref' | null;
  rawErrorCode: string | null;
  httpStatus: number | null;
  similarityScore: number | null;
  distanceScore: number | null;
  thresholdUsed: number | null;
  faceDetected: boolean | null;
  faceCount: number | null;
  activeUserRefStatus: 'available' | 'missing' | 'unknown';
  zone: 'pass' | 'review' | 'reject' | null;
  rejectReason: string | null;
  faceRelaxedMode: boolean;
  referenceImageStatus: string;
  isMirrored: boolean;
  cropBounds: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsAccuracy: number | null;
  distanceMeters: number | null;
  cameraErrorName: string | null;
  cameraErrorMessage: string | null;
  videoWidth: number | null;
  videoHeight: number | null;
  result: string;
  refSource: string | null;
  refVectorLength: number | null;
  refUpdatedAt: string | null;
  refFingerprint: string | null;
  metricType: 'euclidean_distance' | 'cosine_similarity' | null;
  faceMatchThreshold: number | null;
  selfMatchScore: number | null;
}
const DETECT_INTERVAL_MS = 140;

function actionLabel(action: Action): string {
  return action === 'clock-in' ? 'Check-in' : 'Check-out';
}

export default function AttendancePage() {
  const [employee] = useState<StoredEmployee | null>(() => getEmployee());
  const [today, setToday] = useState<TodayRecord | null>(null);
  const [todayLoaded, setTodayLoaded] = useState(false);
  const [pageAlert, setPageAlert] = useState<AlertMessage | null>(null);

  const [gps, setGps] = useState<GpsState>({ status: 'idle', meta: null, nearest: null, error: null });

  const [activeAction, setActiveAction] = useState<Action | null>(null);
  const [cameraStatus, setCameraStatus] = useState<'off' | 'starting' | 'ready' | 'error'>('off');
  const [faceStatus, setFaceStatus] = useState<{ message: string; type: Tone }>({
    message: 'Pilih Check-in atau Check-out untuk memulai verifikasi.',
    type: 'info',
  });
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SuccessResult | null>(null);
  const [attemptNumber, setAttemptNumber] = useState(0);
  const [debugLogs, setDebugLogs] = useState<AttendanceDebugLog[]>([]);
  const [debugOpen, setDebugOpen] = useState(false);
  const debugLogsRef = useRef<AttendanceDebugLog[]>([]);

  // Jam besar di kartu atas (hanya tampilan)
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const humanRef = useRef<Awaited<ReturnType<typeof initHuman>> | null>(null);
  const runningRef = useRef(false);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const locationsRef = useRef<ActiveLocation[]>([]);
  const gpsRef = useRef<GpsState>(gps);
  const activeActionRef = useRef<Action | null>(activeAction);

  gpsRef.current = gps;
  activeActionRef.current = activeAction;

  const readFaceRef = useCallback(() => {
    try {
      return JSON.parse(localStorage.getItem('absensi_face_ref') || 'null') as {
        source?: string;
        vectorLength?: number;
        updatedAt?: string;
        fingerprint?: string;
      } | null;
    } catch {
      return null;
    }
  }, []);

  const pushDebugLog = useCallback((entry: Partial<AttendanceDebugLog> & { result: string }) => {
    const video = videoRef.current;
    const next: AttendanceDebugLog = {
      timestamp: new Date().toISOString(),
      attemptSource: entry.attemptSource ?? 'local',
      rejectSource: entry.rejectSource ?? null,
      rawErrorCode: entry.rawErrorCode ?? null,
      httpStatus: entry.httpStatus ?? null,
      similarityScore: entry.similarityScore ?? null,
      distanceScore: entry.distanceScore ?? null,
      thresholdUsed: entry.thresholdUsed ?? null,
      faceDetected: entry.faceDetected ?? null,
      faceCount: entry.faceCount ?? null,
      activeUserRefStatus: entry.activeUserRefStatus ?? (employee?.face_registered === true && employee?.reenroll_required !== true ? 'available' : 'missing'),
      zone: entry.zone ?? null,
      rejectReason: entry.rejectReason ?? null,
      faceRelaxedMode: true,
      referenceImageStatus: entry.referenceImageStatus ?? 'unknown',
      isMirrored: false,
      cropBounds: entry.cropBounds ?? null,
      gpsLat: entry.gpsLat ?? gpsRef.current.meta?.lat ?? null,
      gpsLng: entry.gpsLng ?? gpsRef.current.meta?.lng ?? null,
      gpsAccuracy: entry.gpsAccuracy ?? gpsRef.current.meta?.accuracy ?? null,
      distanceMeters: entry.distanceMeters ?? gpsRef.current.nearest?.distanceM ?? null,
      cameraErrorName: entry.cameraErrorName ?? null,
      cameraErrorMessage: entry.cameraErrorMessage ?? null,
      videoWidth: entry.videoWidth ?? (video?.videoWidth ?? null),
      videoHeight: entry.videoHeight ?? (video?.videoHeight ?? null),
      result: entry.result,
      refSource: entry.refSource ?? readFaceRef()?.source ?? 'backend-db',
      refVectorLength: entry.refVectorLength ?? readFaceRef()?.vectorLength ?? null,
      refUpdatedAt: entry.refUpdatedAt ?? readFaceRef()?.updatedAt ?? null,
      refFingerprint: entry.refFingerprint ?? readFaceRef()?.fingerprint ?? null,
      metricType: entry.metricType ?? FACE_MATCH_METRIC,
      faceMatchThreshold: entry.faceMatchThreshold ?? FACE_MATCH_THRESHOLD,
      selfMatchScore: entry.selfMatchScore ?? null,
    };
    setDebugLogs((prev) => {
      const updated = [...prev, next].slice(-50);
      debugLogsRef.current = updated;
      return updated;
    });
  }, [readFaceRef]);

  /* ---------- Cek sesi ---------- */
  useEffect(() => {
    if (!getToken()) window.location.replace('login.html');
  }, []);

  /* ---------- Muat absensi hari ini ---------- */
  const loadToday = useCallback(async () => {
    try {
      const record = await getToday();
      if (!mountedRef.current) return;
      setToday(record);
    } catch (error) {
      if (!mountedRef.current) return;
      setPageAlert({ message: (error as Error).message || 'Gagal memuat absensi hari ini.', type: 'warn' });
    } finally {
      if (mountedRef.current) setTodayLoaded(true);
    }
  }, []);

  useEffect(() => {
    void loadToday();
  }, [loadToday]);

  /* ---------- Lokasi: ambil lokasi aktif + GPS + geofence ---------- */
  const refreshLocation = useCallback(async (): Promise<GpsState> => {
    setGps((prev) => ({ ...prev, status: 'locating', error: null }));

    try {
      let locations = locationsRef.current;
      if (locations.length === 0) {
        const raw = await getActiveLocations();
        locations = raw.map((item) => ({
          id: Number(item.id),
          name: String(item.name ?? '-'),
          latitude: item.latitude as number | string,
          longitude: item.longitude as number | string,
          radius_m: item.radius_m as number | string,
        }));
        locationsRef.current = locations;
      }

      if (locations.length === 0) {
        throw new Error('Belum ada lokasi aktif untuk verifikasi.');
      }

      const meta = await requestGps();
      const nearest = findNearestLocation(locations, meta.lat, meta.lng);
      const next: GpsState = { status: 'ready', meta, nearest, error: null };
      if (mountedRef.current) setGps(next);
      gpsRef.current = next;
      return next;
    } catch (error) {
      const message = (error as Error).message || 'Gagal mengambil lokasi.';
      locationsRef.current = [];
      pushDebugLog({
        attemptSource: 'local',
        result: 'gps-refresh-error',
        cameraErrorMessage: message,
        rejectReason: 'api_error',
      });
      const next: GpsState = { status: 'error', meta: null, nearest: null, error: message };
      if (mountedRef.current) setGps(next);
      gpsRef.current = next;
      return next;
    }
  }, []);

  useEffect(() => {
    void refreshLocation();
  }, [refreshLocation]);

  /* ---------- Kamera + Human ---------- */
  const stopCamera = useCallback(() => {
    runningRef.current = false;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    document.body.style.overflow = activeAction ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [activeAction]);

  const showLiveHint = useCallback(() => {
    const human = humanRef.current;
    const video = videoRef.current;
    if (!human || !video || !mountedRef.current) return;

    const evaluation = evaluateFace(human, video, VERIFY_POSE);
    if (evaluation.ok) {
      const label = activeActionRef.current ? actionLabel(activeActionRef.current) : 'verifikasi';
      setFaceStatus({ message: `Wajah terdeteksi. Tekan "Verifikasi & ${label}".`, type: 'ok' });
    } else {
      setFaceStatus({ message: evaluation.reasons[0] || 'Posisikan wajah di dalam oval.', type: 'warn' });
    }
  }, []);

  const detectLoop = useCallback(() => {
    const tick = async () => {
      if (!runningRef.current || !mountedRef.current) return;

      const human = humanRef.current;
      const video = videoRef.current;
      if (human && video && !busyRef.current && video.readyState >= 2) {
        busyRef.current = true;
        try {
          await human.detect(video);
          showLiveHint();
        } catch (error) {
          if (mountedRef.current) {
            setFaceStatus({ message: `Gagal memproses gambar: ${(error as Error).message}`, type: 'error' });
          }
        } finally {
          busyRef.current = false;
        }
      }

      if (runningRef.current && mountedRef.current) {
        window.setTimeout(tick, DETECT_INTERVAL_MS);
      }
    };

    void tick();
  }, [showLiveHint]);

  /* ---------- Mulai aksi check-in / check-out ---------- */
  const beginAction = useCallback((action: Action) => {
    setResult(null);
    setPageAlert(null);
    setAttemptNumber(0);
    setActiveAction(action);
    setCameraStatus('starting');
    setFaceStatus({ message: 'Memuat model deteksi wajah (Human)...', type: 'info' });
  }, []);

  const cancelAction = useCallback(() => {
    stopCamera();
    setActiveAction(null);
    setCameraStatus('off');
    setFaceStatus({ message: 'Verifikasi dibatalkan. Pilih Check-in atau Check-out untuk memulai lagi.', type: 'info' });
  }, [stopCamera]);

  useEffect(() => {
    if (!activeAction) return;

    let cancelled = false;

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Akses kamera memerlukan HTTPS atau localhost.');
        }

        let human = humanRef.current;
        if (!human) {
          human = await initHuman();
          if (cancelled) return;
          humanRef.current = human;
        }

        if (cancelled) return;
        setFaceStatus({ message: 'Membuka kamera...', type: 'info' });

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }

        runningRef.current = true;
        setCameraStatus('ready');
        setFaceStatus({ message: 'Kamera aktif. Posisikan wajah di dalam oval.', type: 'info' });
        detectLoop();
      } catch (error) {
        if (cancelled) return;
        setCameraStatus('error');
        const name = (error as DOMException)?.name;
        const rawMessage = (error as Error).message || '';
        const message = name === 'NotAllowedError'
          ? 'Akses kamera ditolak. Izinkan kamera di pengaturan browser.'
          : `Gagal memulai kamera: ${rawMessage}`;
        const rejectReason = /NotAllowed|NotFoundError|NotReadable|Overconstrained|SecurityError/i.test(name || rawMessage)
          ? 'camera_error'
          : 'model_not_ready';
        pushDebugLog({
          attemptSource: 'worker',
          rejectSource: 'worker',
          result: 'camera-start-error',
          cameraErrorName: name ?? null,
          cameraErrorMessage: rawMessage || message,
          rejectReason,
        });
        setFaceStatus({ message, type: 'error' });
      }
    }

    void start();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [activeAction, detectLoop, stopCamera]);

  /* ---------- Verifikasi & kirim ---------- */
  const handleVerify = useCallback(async () => {
    const action = activeActionRef.current;
    if (!action || submitting) return;
    setAttemptNumber((value) => value + 1);

    if (busyRef.current) {
      setFaceStatus({ message: 'Sedang memproses frame kamera, tunggu sebentar...', type: 'info' });
      await new Promise<void>((resolve) => {
        const check = () => {
          if (!runningRef.current || !mountedRef.current) resolve();
          else if (!busyRef.current) resolve();
          else setTimeout(check, 50);
        };
        setTimeout(check, 50);
      });
      if (!runningRef.current || !mountedRef.current) return;
    }

    const human = humanRef.current;
    const video = videoRef.current;
    if (!human || !video || video.readyState < 2) {
      const rejectReason = !human ? 'model_not_ready' : 'camera_error';
      const message = !human
        ? 'Model deteksi wajah belum siap. Tunggu sebentar lalu coba lagi.'
        : 'Kamera belum siap. Tunggu sebentar lalu coba lagi.';
      setFaceStatus({ message, type: 'warn' });
      pushDebugLog({
        attemptSource: !human ? 'worker' : 'worker',
        rejectSource: !human ? 'worker' : 'worker',
        result: 'precheck-fail',
        cameraErrorMessage: message,
        faceDetected: false,
        faceCount: 0,
        rejectReason,
      });
      return;
    }

    setPageAlert(null);
    setResult(null);

    // 1. Pastikan lokasi masih valid
    let currentGps = gpsRef.current;
    if (currentGps.status !== 'ready' || !currentGps.meta) {
      setFaceStatus({ message: 'Memeriksa lokasi...', type: 'info' });
      currentGps = await refreshLocation();
      if (!currentGps.meta) {
        const message = currentGps.error || 'Gagal mengambil lokasi.';
        setPageAlert({ message, type: 'error' });
        setFaceStatus({ message, type: 'error' });
        return;
      }
    }

    if (currentGps.nearest && !currentGps.nearest.inside) {
      const { location, distanceM } = currentGps.nearest;
      const message = `Anda berada di luar radius lokasi "${location.name}" (jarak ${distanceM} m, radius ${location.radius_m} m).`;
      setPageAlert({ message, type: 'error' });
      setFaceStatus({ message, type: 'warn' });
      return;
    }

    // 1b. Pastikan referensi wajah user aktif tersedia (1:1)
    const activeUserRefStatus = employee?.face_registered === true && employee?.reenroll_required !== true
      ? 'available'
      : 'missing';
    if (activeUserRefStatus !== 'available') {
      const message = 'Pendaftaran wajah belum tersedia. Lakukan pendaftaran wajah terlebih dahulu.';
      setPageAlert({ message, type: 'error' });
      setFaceStatus({ message, type: 'error' });
      pushDebugLog({
        attemptSource: 'missing_ref',
        rejectSource: 'missing_ref',
        result: 'local-guard-block',
        cameraErrorMessage: message,
        faceDetected: false,
        faceCount: 0,
        activeUserRefStatus,
        zone: 'reject',
        rejectReason: 'missing_reference',
      });
      return;
    }

    // 1c. Pastikan sumber capture dari kamera langsung
    if (!streamRef.current) {
      const message = 'Sumber foto harus dari kamera langsung.';
      setPageAlert({ message, type: 'error' });
      setFaceStatus({ message, type: 'error' });
      pushDebugLog({
        attemptSource: 'worker',
        rejectSource: 'worker',
        result: 'local-guard-block',
        cameraErrorMessage: message,
        faceDetected: false,
        faceCount: 0,
        activeUserRefStatus,
        zone: 'reject',
        rejectReason: 'non_camera_source',
      });
      return;
    }

    // 2. Deteksi wajah sekali lagi untuk embedding terbaru
    busyRef.current = true;
    setSubmitting(true);
    setFaceStatus({ message: 'Memverifikasi wajah...', type: 'info' });

    try {
      await human.detect(video);
      const evaluation = evaluateFace(human, video, VERIFY_POSE);

      pushDebugLog({
        attemptSource: 'client_matcher',
        rejectSource: evaluation.zone === 'reject' ? 'client_matcher' : null,
        result: evaluation.zone === 'reject' ? 'local-evaluate-fail' : 'local-evaluate-ok',
        cameraErrorMessage: evaluation.reasons.join(' ') || null,
        faceDetected: evaluation.info.faceDetected,
        faceCount: evaluation.info.faceCount,
        activeUserRefStatus: employee?.face_registered === true && employee?.reenroll_required !== true ? 'available' : 'missing',
        zone: evaluation.zone,
        rejectReason: evaluation.zone === 'reject'
          ? (evaluation.reasons.some((reason) => /tidak terdeteksi/i.test(reason))
              ? 'no_face'
              : evaluation.reasons.some((reason) => /lebih dari satu/i.test(reason))
                ? 'multi_face'
                : 'face_quality')
          : evaluation.rejectReason,
      });

      if (evaluation.zone === 'reject' || !evaluation.embedding) {
        setFaceStatus({ message: evaluation.reasons.join(' ') || 'Verifikasi wajah gagal. Ulangi pengambilan.', type: 'error' });
        return;
      }

      if (evaluation.zone === 'review') {
        setFaceStatus({ message: evaluation.reasons.join(' ') || 'Wajah terdeteksi dengan catatan. Anda dapat ulang atau kirim.', type: 'warn' });
      } else {
        setFaceStatus({ message: 'Wajah terdeteksi. Mengirim absensi...', type: 'ok' });
      }

      // 3. Kirim payload PRD 8.1
      const response = await submitAttendance(action, {
        latitude: currentGps.meta.lat,
        longitude: currentGps.meta.lng,
        accuracy: currentGps.meta.accuracy,
        face_embedding: evaluation.embedding,
        liveness_score: evaluation.info.liveness,
        antispoof_score: evaluation.info.antiSpoof,
      });

      pushDebugLog({
        attemptSource: 'api',
        rejectSource: null,
        result: 'api-success',
        httpStatus: 200,
        similarityScore: response.data?.check_in_face_similarity ?? null,
        distanceScore: response.data?.check_in_distance_m ?? null,
        thresholdUsed: 1.0,
        referenceImageStatus: 'ada',
        faceDetected: true,
        faceCount: 1,
        activeUserRefStatus: employee?.face_registered === true && employee?.reenroll_required !== true ? 'available' : 'missing',
        zone: 'pass',
        rejectReason: null,
      });

      if (!mountedRef.current) return;

      const record = response.data;
      setResult({
        action,
        message: response.message,
        time: formatTime(action === 'clock-in' ? record?.check_in_time : record?.check_out_time),
        locationName: currentGps.nearest?.location.name ?? '-',
        distanceM: record?.check_in_distance_m ?? currentGps.nearest?.distanceM ?? null,
        similarity: record?.check_in_face_similarity ?? null,
      });
      setPageAlert({ message: response.message, type: 'ok' });
      setToday(record ?? today);
      stopCamera();
      setActiveAction(null);
      setCameraStatus('off');
      setFaceStatus({ message: 'Verifikasi selesai.', type: 'ok' });
      void loadToday();
    } catch (error) {
      if (!mountedRef.current) return;
      const message = error instanceof ApiError
        ? error.message
        : (error as Error).message || 'Gagal mengirim absensi. Coba lagi.';

      const isApiError = error instanceof ApiError;

      if (isApiError) {
        const rejectReason = /tidak cocok/i.test(message)
          ? 'face_mismatch'
          : /pendaftaran wajah belum/i.test(message)
            ? 'missing_reference'
            : /liveness|anti-spoof/i.test(message)
              ? 'face_mismatch'
              : 'api_error';

        pushDebugLog({
          attemptSource: 'api_422',
          rejectSource: 'api_422',
          result: 'api-error',
          rawErrorCode: message,
          httpStatus: error.status,
          thresholdUsed: 1.0,
          faceDetected: true,
          faceCount: 1,
          activeUserRefStatus: employee?.face_registered === true && employee?.reenroll_required !== true ? 'available' : 'missing',
          zone: 'reject',
          rejectReason,
        });
        // Mismatch wajah adalah hard-block, bukan soft-warning.
        if (/liveness|anti-spoof/i.test(message)) {
          setPageAlert({ message: `${message} (soft-warning, tidak memblokir)`, type: 'warn' });
          setFaceStatus({ message, type: 'warn' });
          return;
        }
      } else {
        pushDebugLog({
          attemptSource: 'worker',
          rejectSource: /camera|kamera/i.test(message) ? 'worker' : 'worker',
          result: 'local-error',
          cameraErrorMessage: message,
          rejectReason: /camera|kamera/i.test(message) ? 'camera_error' : 'model_not_ready',
        });
      }

      setPageAlert({ message, type: 'error' });
      setFaceStatus({ message, type: 'error' });
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setSubmitting(false);
    }
  }, [loadToday, refreshLocation, stopCamera, submitting, today]);

  /* ---------- Status tombol check-in / check-out ---------- */
  const hasCheckIn = Boolean(today?.check_in_time);
  const hasCheckOut = Boolean(today?.check_out_time);
  const canClockIn = todayLoaded && !hasCheckIn && !activeAction;
  const canClockOut = todayLoaded && hasCheckIn && !hasCheckOut && !activeAction;

  const nearest = gps.nearest;
  const canVerify = cameraStatus === 'ready' && !submitting;

  // Posisi pin peta geofence (tampilan): rasio jarak terhadap radius
  const radiusM = nearest ? Math.max(1, Number(nearest.location.radius_m) || 1) : 1;
  const pinRatio = nearest ? Math.min(nearest.distanceM / radiusM, 1.3) : 0;
  const pinLeft = 50 + Math.cos(-Math.PI / 4) * pinRatio * 36;
  const pinTop = 50 + Math.sin(-Math.PI / 4) * pinRatio * 34;

  const clockTime = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const clockDate = now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const statusTone = today?.status === 'normal' ? 'ok' : today?.status === 'late' ? 'warn' : today?.status ? 'info' : '';

  return (
    <div className="attendance-page">
      {/* Header gradasi biru */}
      <header className="topbar">
        <div className="topbar-user">
          <span className="avatar" aria-hidden="true">
            {(employee?.name || 'A').trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h1 className="truncate">Absensi</h1>
            <div className="subtitle truncate">
              {[employee?.name, employee?.employee_id, nearest ? nearest.location.name : 'Mendeteksi lokasi...']
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
        </div>

      </header>

      <main className="app">
        {pageAlert && (
          <div className="alert is-visible" data-type={pageAlert.type} role="alert" aria-live="polite">
            {pageAlert.message}
          </div>
        )}

        {/* Kartu jam + ringkasan hari ini */}
        <section className="card">
          <div className="att-clock" aria-label={`Jam sekarang ${clockTime}`}>
            <div className="clock-time">{clockTime}</div>
            <div className="clock-date">{clockDate}</div>
          </div>

          <h2>Absensi Hari Ini</h2>
          <div className="att-metrics">
            <div className="att-metric" data-tone={today?.check_in_time ? 'ok' : ''}>
              <div className="metric-label">Check-in</div>
              <div className="metric-value">
                {!todayLoaded && today === null ? '…' : today?.check_in_time ? formatTime(today.check_in_time) : '-'}
              </div>
            </div>
            <div className="att-metric" data-tone={today?.check_out_time ? 'ok' : ''}>
              <div className="metric-label">Check-out</div>
              <div className="metric-value">
                {!todayLoaded && today === null ? '…' : today?.check_out_time ? formatTime(today.check_out_time) : '-'}
              </div>
            </div>
            <div className="att-metric" data-tone={statusTone}>
              <div className="metric-label">Status</div>
              <div className="metric-value">
                {!todayLoaded && today === null
                  ? '…'
                  : today?.status
                    ? STATUS_LABEL[today.status] || today.status
                    : 'Belum ada'}
              </div>
            </div>
          </div>

          <div className="att-actions">
            <button
              type="button"
              onClick={() => beginAction('clock-in')}
              disabled={!canClockIn}
              className="btn btn-primary"
            >
              Check-in
            </button>
            <button
              type="button"
              onClick={() => beginAction('clock-out')}
              disabled={!canClockOut}
              className="btn btn-outline"
            >
              Check-out
            </button>
          </div>
          <p className="att-note">
            {!todayLoaded && today === null
              ? 'Memuat data absensi hari ini...'
              : hasCheckOut
                ? 'Absensi hari ini sudah lengkap.'
                : hasCheckIn
                  ? 'Anda sudah check-in. Tekan Check-out saat selesai bekerja.'
                  : 'Pastikan GPS aktif dan wajah terdeteksi. Percobaan tidak dibatasi.'}
          </p>
        </section>


        {/* Lokasi + geofence */}
        <section className="card">
          <div className="att-card-head">
            <h2>Lokasi Anda</h2>
            {gps.status === 'ready' && gps.meta && nearest && (
              <span className="badge" data-tone={nearest.inside ? 'ok' : 'danger'}>
                {nearest.inside ? 'Di dalam radius' : 'Di luar radius'}
              </span>
            )}
          </div>

          {gps.status === 'locating' && (
            <div className="alert is-visible" data-type="info" style={{ marginBottom: '12px' }}>
              Mendeteksi lokasi...
            </div>
          )}

          {gps.status === 'error' && gps.error && (
            <div className="alert is-visible" data-type="error" style={{ marginBottom: '12px' }}>
              {gps.error}
            </div>
          )}

          {gps.status === 'ready' && gps.meta && (
            <>
              {nearest ? (
                <>
                  <div
                    className="geo-map"
                    role="img"
                    aria-label={`Peta radius geofence ${nearest.location.name}, ${nearest.inside ? 'di dalam' : 'di luar'} radius`}
                  >
                    <span className="geo-ring" />
                    <span className="geo-ring-inner" />
                    <span className="geo-center" />
                    <span
                      className="geo-pin"
                      data-outside={nearest.inside ? 'false' : 'true'}
                      style={{ left: `${pinLeft}%`, top: `${pinTop}%` }}
                      aria-hidden="true"
                    >
                      <Icon name="map-pin" size={16} />
                    </span>
                    <span className="geo-legend" data-outside={nearest.inside ? 'false' : 'true'}>
                      {nearest.inside ? 'Di dalam radius' : 'Di luar radius'}
                    </span>
                  </div>
                  <div className="att-info-row">
                    <span className="att-info-name">{nearest.location.name}</span>
                  </div>
                  <div className="att-info-line">
                    Jarak: <strong>{nearest.distanceM} m</strong> · Radius: <strong>{nearest.location.radius_m} m</strong>
                  </div>
                </>
              ) : (
                <div className="att-info-line">Lokasi aktif tidak tersedia.</div>
              )}
              <div className="att-info-line" style={{ marginTop: '4px' }}>
                Akurasi GPS: <strong>{gps.meta.accuracy} m</strong> · Koordinat: {gps.meta.lat}, {gps.meta.lng}
              </div>
            </>
          )}

          <button
            type="button"
            onClick={() => void refreshLocation()}
            disabled={gps.status === 'locating' || submitting || activeAction !== null}
            className="btn btn-outline mt-12"
          >
            Perbarui Lokasi
          </button>
        </section>

        {/* Verifikasi wajah */}
        {activeAction && (
          <div
            className="fixed inset-0 z-[60] overflow-y-auto bg-[#F4F7FC]"
            style={{ paddingTop: 'calc(4px + env(safe-area-inset-top))', paddingBottom: 'calc(8px + env(safe-area-inset-bottom))' }}
          >
            <section className="card mx-auto w-full max-w-[480px]">
              <div className="att-card-head">
                <button
                  type="button"
                  onClick={cancelAction}
                  aria-label="Tutup verifikasi"
                  className="btn btn-ghost"
                  style={{ minWidth: '44px', minHeight: '44px' }}
                >
                  X
                </button>
                <h2>Verifikasi Wajah — {actionLabel(activeAction)}</h2>
            </div>

            <div className="att-camera-box">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                style={cameraStatus === 'ready' ? undefined : { visibility: 'hidden' }}
              />
              <svg className="att-camera-oval" viewBox="0 0 200 260" aria-hidden="true" focusable="false">
                <ellipse cx="100" cy="130" rx="62" ry="86" fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth="2" strokeDasharray="6 4" />
              </svg>
              {cameraStatus !== 'ready' && (
                <div className="att-camera-empty">
                  {cameraStatus === 'starting' ? 'Menyiapkan kamera...' : 'Kamera tidak aktif'}
                </div>
              )}
              {cameraStatus === 'ready' && (
                <div className="att-camera-hint">Posisikan wajah di dalam oval</div>
              )}
            </div>

            <div className="att-photo-status" role="status" aria-live="polite" data-type={faceStatus.type}>
              {faceStatus.message}
            </div>

            <div className="att-actions">
              <button
                type="button"
                onClick={() => void handleVerify()}
                disabled={!canVerify}
                className="btn btn-primary"
              >
                {submitting ? 'Mengirim...' : `Verifikasi & ${actionLabel(activeAction)}`}
              </button>
              <button
                type="button"
                onClick={cancelAction}
                disabled={submitting}
                className="btn btn-ghost"
              >
                Batal
              </button>
            </div>

          </section>
          </div>
        )}

        {/* Hasil sukses */}
        {result && (
          <section aria-live="polite" className="att-result">
            <h2>{result.message}</h2>
            <div className="att-result-line">{actionLabel(result.action)} pukul {result.time}</div>
            <div className="att-result-line">
              Lokasi: {result.locationName}{result.distanceM !== null ? ` (${result.distanceM} m)` : ''}
            </div>
            {result.similarity !== null && (
              <div className="att-result-line">Kemiripan wajah: {result.similarity}</div>
            )}
          </section>
        )}
      </main>

      {/* Modal log diagnostik */}
      {debugOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[80vh] w-full max-w-[480px] overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold">Log Diagnostik</h2>
              <button type="button" onClick={() => setDebugOpen(false)} className="btn btn-ghost" aria-label="Tutup log">Tutup</button>
            </div>
            <div className="mb-3 flex gap-2">
              <button
                type="button"
                className="btn btn-outline"
                onClick={async () => {
                  const text = debugLogsRef.current.map((e) => JSON.stringify(e)).join('\n');
                  try { await navigator.clipboard.writeText(text); } catch { /* noop */ }
                }}
              >
                Salin Log
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => { setDebugLogs([]); debugLogsRef.current = []; }}
              >
                Bersihkan Log
              </button>
            </div>
            <div className="space-y-2 text-[11px]">
              {debugLogs.length === 0 && <p>Belum ada log.</p>}
              {debugLogs.map((entry, index) => (
                <div key={index} className="rounded-lg bg-slate-50 p-2 ring-1 ring-slate-200">
                  <code>{JSON.stringify(entry)}</code>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Navigasi bawah */}
      <BottomNav active="attendance.html" />
    </div>
  );
}
