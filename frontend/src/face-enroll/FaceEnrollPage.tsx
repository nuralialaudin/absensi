/**
 * Halaman pendaftaran wajah (PRD 6.7).
 * Mengatur kamera, menjalankan Human, memvalidasi 3 pose, lalu mengirim
 * 3 embedding ke POST /api/face/enroll.
 * Port dari assets/js/face-enroll.js dan face-enroll.html.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, errorText, getEmployee, requireAuth, setEmployee } from '../lib/api';
import { AlertBox, BottomNav, useAlert } from '../lib/ui';
import { EMBEDDING_DIMENSION, ENROLL_POSES, evaluateFace, getModelVersion, initHuman, resetHuman, shortFingerprint } from '../attendance/face';
import type { Human } from '@vladmandic/human';

type PoseKey = 'embedding_1' | 'embedding_2' | 'embedding_3';
type Pose = (typeof ENROLL_POSES)[number];

interface CapturedPose {
  embedding: number[];
  image: string;
}

interface EnrollDebugLog {
  timestamp: string;
  refSource: string;
  refVectorLength: number;
  refUpdatedAt: string;
  refFingerprint: string;
  result: string;
}

function overlayTextForPose(pose: Pose): string {
  if (pose.key === 'embedding_1') return 'Menghadap kamera lurus';
  if (pose.key === 'embedding_2') return 'Tolehkan kepala ke kiri 30–45°';
  if (pose.key === 'embedding_3') return 'Tolehkan kepala ke kanan 30–45°';
  return 'Posisikan wajah di dalam oval';
}

export default function FaceEnrollPage() {
  const { alert, show } = useAlert();

  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [activePoseIndex, setActivePoseIndex] = useState(0);
  const [captured, setCaptured] = useState<Partial<Record<PoseKey, CapturedPose>>>({});
  const [status, setStatus] = useState<{ message: string; type: 'info' | 'ok' | 'warn' | 'error' }>({
    message: 'Tekan "Mulai Kamera" untuk memulai.',
    type: 'info',
  });
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resultText, setResultText] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [debugLogs, setDebugLogs] = useState<EnrollDebugLog[]>([]);
  const [debugOpen, setDebugOpen] = useState(false);
  const debugLogsRef = useRef<EnrollDebugLog[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const humanRef = useRef<Human | null>(null);
  const runningRef = useRef(false);
  const busyRef = useRef(false);
  const capturedRef = useRef(captured);
  const activePoseRef = useRef(activePoseIndex);
  const mountedRef = useRef(true);

  capturedRef.current = captured;
  activePoseRef.current = activePoseIndex;

  const pushDebugLog = useCallback((entry: Partial<EnrollDebugLog> & { result: string }) => {
    const next: EnrollDebugLog = {
      timestamp: new Date().toISOString(),
      refSource: entry.refSource ?? 'client_enroll',
      refVectorLength: entry.refVectorLength ?? EMBEDDING_DIMENSION,
      refUpdatedAt: entry.refUpdatedAt ?? new Date().toISOString(),
      refFingerprint: entry.refFingerprint ?? '',
      result: entry.result,
    };
    setDebugLogs((prev) => {
      const updated = [...prev, next].slice(-50);
      debugLogsRef.current = updated;
      return updated;
    });
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runningRef.current = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  const stopCamera = useCallback(() => {
    runningRef.current = false;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const liveHint = useCallback(() => {
    const human = humanRef.current;
    const video = videoRef.current;
    if (!human || !video || !mountedRef.current) return;

    const faces = human.result?.face ?? [];
    if (faces.length === 0) {
      setStatus({ message: 'Wajah belum terdeteksi. Posisikan wajah di tengah kamera.', type: 'warn' });
      return;
    }

    if (faces.length > 1) {
      setStatus({ message: 'Terdeteksi lebih dari satu wajah. Pastikan hanya Anda di depan kamera.', type: 'warn' });
      return;
    }

    const pose = ENROLL_POSES[activePoseRef.current];
    const evaluation = evaluateFace(human, video, pose);

    if (evaluation.ok) {
      setStatus({ message: `Pose "${pose.label}" siap. Tekan "Ambil Foto".`, type: 'ok' });
    } else {
      setStatus({ message: evaluation.reasons[0] || 'Posisikan wajah di dalam oval.', type: 'warn' });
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
          liveHint();
        } catch (error) {
          if (mountedRef.current) {
            setStatus({ message: `Gagal memproses gambar: ${(error as Error).message}`, type: 'error' });
          }
        } finally {
          busyRef.current = false;
        }
      }

      if (runningRef.current && mountedRef.current) {
        window.setTimeout(tick, 120);
      }
    };

    void tick();
  }, [liveHint]);

  async function startCamera() {
    setStatus({ message: 'Memuat model deteksi wajah (Human)...', type: 'info' });

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Akses kamera memerlukan HTTPS atau localhost.');
      }

      const human = humanRef.current ?? (await initHuman());
      humanRef.current = human;

      setStatus({ message: 'Membuka kamera...', type: 'info' });
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
      });

      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        await new Promise<void>((resolve) => {
          if (video.readyState >= 2) resolve();
          else video.onloadeddata = () => resolve();
        });
      }

      runningRef.current = true;
      setRunning(true);
      setStatus({ message: 'Kamera aktif. Ikuti panduan posisi wajah.', type: 'info' });
      detectLoop();
    } catch (error) {
      const name = (error as DOMException)?.name;
      const message = name === 'NotAllowedError'
        ? 'Akses kamera ditolak. Izinkan kamera di pengaturan browser.'
        : `Gagal memulai kamera: ${(error as Error).message}`;
      setStatus({ message, type: 'error' });
    }
  }

  async function captureActivePose() {
    const human = humanRef.current;
    const video = videoRef.current;
    if (!human || !runningRef.current || !video) {
      setStatus({ message: 'Kamera belum aktif. Tekan "Mulai Kamera" terlebih dahulu.', type: 'warn' });
      return;
    }

    if (busyRef.current) {
      setStatus({ message: 'Sedang memproses frame kamera, tunggu sebentar...', type: 'info' });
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

    const pose = ENROLL_POSES[activePoseRef.current];
    busyRef.current = true;
    setBusy(true);

    try {
      setStatus({ message: 'Mengambil foto...', type: 'info' });
      await human.detect(video);
      const evaluation = evaluateFace(human, video, pose);

      if (!evaluation.ok || !evaluation.embedding) {
        setStatus({ message: evaluation.reasons.join(' '), type: 'warn' });
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      canvas.getContext('2d')?.drawImage(video, 0, 0);
      const image = canvas.toDataURL('image/jpeg', 0.8);

      const updated: Partial<Record<PoseKey, CapturedPose>> = {
        ...capturedRef.current,
        [pose.key as PoseKey]: { embedding: evaluation.embedding, image },
      };
      setCaptured(updated);
      setCapturedPreview(image);

      const nextIndex = ENROLL_POSES.findIndex((item) => !updated[item.key as PoseKey]);
      if (nextIndex >= 0) {
        setActivePoseIndex(nextIndex);
        setStatus({
          message: `Pose "${pose.label}" berhasil. Lanjut ke pose "${ENROLL_POSES[nextIndex].label}".`,
          type: 'ok',
        });
      } else {
        setStatus({ message: 'Ketiga pose berhasil diambil. Tekan "Simpan Pendaftaran".', type: 'ok' });
      }
    } catch (error) {
      setStatus({ message: `Gagal mengambil foto: ${(error as Error).message}`, type: 'error' });
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }

  function retakeActivePose() {
    const pose = ENROLL_POSES[activePoseRef.current];
    const updated = { ...capturedRef.current };
    delete updated[pose.key as PoseKey];
    setCaptured(updated);
    setCapturedPreview(null);
    setStatus({ message: 'Pose diulang. Posisikan wajah lalu ambil foto lagi.', type: 'info' });
  }

  async function submitEnrollment(event: FormEvent) {
    event.preventDefault();
    const current = capturedRef.current;

    const complete = ENROLL_POSES.every((pose) => Boolean(current[pose.key as PoseKey]));
    if (!complete || submitting) return;

    setSubmitting(true);
    setStatus({ message: 'Mengirim data pendaftaran wajah...', type: 'info' });

    const payload = {
      model_version: humanRef.current ? getModelVersion(humanRef.current) : 'human-3.3.6/faceres',
      embedding_1: current.embedding_1?.embedding,
      embedding_2: current.embedding_2?.embedding,
      embedding_3: current.embedding_3?.embedding,
    };

    try {
      const { ok, body } = await api('/face/enroll', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (!ok) {
        setStatus({ message: errorText(body, 'Pendaftaran gagal.'), type: 'error' });
        return;
      }

      const employee = getEmployee() || {};
      const refEmbeddings = [
        ...(current.embedding_1?.embedding ?? []),
        ...(current.embedding_2?.embedding ?? []),
        ...(current.embedding_3?.embedding ?? []),
      ];
      const refUpdatedAt = body.data?.enrolled_at ?? new Date().toISOString();
      const refFingerprint = shortFingerprint(refEmbeddings);

      // Ganti referensi aktif dari respons backend, jangan pakai cache/state lama.
      try {
        const profileResult = await api('/profile');
        if (profileResult.ok && profileResult.body?.data) {
          setEmployee(profileResult.body.data);
        } else {
          setEmployee({ ...employee, face_registered: true, reenroll_required: false });
        }
      } catch {
        setEmployee({ ...employee, face_registered: true, reenroll_required: false });
      }
      localStorage.setItem('absensi_face_ref', JSON.stringify({
        source: 'client_enroll',
        vectorLength: EMBEDDING_DIMENSION,
        updatedAt: refUpdatedAt,
        fingerprint: refFingerprint,
      }));
      resetHuman();

      pushDebugLog({
        refSource: 'client_enroll',
        refVectorLength: EMBEDDING_DIMENSION,
        refUpdatedAt,
        refFingerprint,
        result: 'enroll-success',
      });

      setStatus({ message: body.message || 'Pendaftaran berhasil.', type: 'ok' });
      setResultText(`Pendaftaran berhasil. Waktu: ${refUpdatedAt} · Model: ${body.data?.model_version ?? '-'} · Ref: ${refFingerprint}`);
      setDone(true);
    } catch (error) {
      setStatus({ message: `Tidak dapat menghubungi server: ${(error as Error).message}`, type: 'error' });
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  }

  useEffect(() => {
    if (!requireAuth()) return;
    return () => stopCamera();
  }, [stopCamera]);

  const activePose = ENROLL_POSES[activePoseIndex];
  const activeCaptured = Boolean(captured[activePose.key as PoseKey]);
  const complete = ENROLL_POSES.every((pose) => Boolean(captured[pose.key as PoseKey]));

  return (
    <div className="face-enroll-page">
      <header className="topbar">
        <div>
          <h1>Pendaftaran Wajah</h1>
          <div className="subtitle">Ambil 3 foto wajah untuk verifikasi absensi</div>
        </div>
        <button id="helpBtn" type="button" className="link-btn" aria-label="Buka panduan pendaftaran wajah" onClick={() => setHelpOpen(true)}>?</button>
      </header>

      <main className="app">
        <AlertBox alert={alert} />

        {/* Stepper */}
        <section className="card stepper-card">
          <ol id="stepper" className="stepper" aria-label="Langkah pendaftaran wajah">
            {ENROLL_POSES.map((pose, index) => {
              const itemCaptured = captured[pose.key as PoseKey];
              const active = index === activePoseIndex;
              return (
                <li key={pose.key} className={`step-item${active ? ' is-active' : ''}${itemCaptured ? ' is-done' : ''}`}>
                  <div className="step-thumb">
                    {itemCaptured?.image ? <img src={itemCaptured.image} alt={`Foto ${pose.label}`} /> : index + 1}
                  </div>
                  <div className="step-label">{index + 1}. {pose.label}</div>
                  <div className="step-state">{itemCaptured ? 'Selesai' : active ? 'Aktif' : 'Menunggu'}</div>
                </li>
              );
            })}
          </ol>
        </section>

        <div className="face-layout">
          {/* Kamera */}
          <section className="card camera-card">
            <div className="video-wrap" id="videoWrap">
              <video ref={videoRef} id="video" playsInline muted />
              <svg className="face-oval" viewBox="0 0 200 260" aria-hidden="true" focusable="false">
                <ellipse cx="100" cy="130" rx="62" ry="86" />
              </svg>
              <div className="video-overlay-text" id="overlayText">{overlayTextForPose(activePose)}</div>
            </div>

            <div id="status" className="status-line" role="status" aria-live="polite" data-type={status.type}>
              {status.message}
            </div>

            <div className="camera-actions">
              {!running && (
                <button id="startCamera" type="button" className="btn btn-primary btn-block" onClick={() => void startCamera()}>
                  Mulai Kamera
                </button>
              )}
              {running && !activeCaptured && (
                <button id="captureBtn" type="button" className="btn btn-primary btn-block" disabled={busy} onClick={() => void captureActivePose()}>
                  {busy ? 'Mengambil foto...' : 'Ambil Foto'}
                </button>
              )}
              {running && activeCaptured && (
                <button id="retakeBtn" type="button" className="btn btn-outline btn-block" disabled={submitting} onClick={retakeActivePose}>
                  Ulangi Foto
                </button>
              )}
              {complete && (
                <button
                  id="submitEnroll"
                  type="button"
                  className="btn btn-primary btn-block"
                  disabled={complete && submitting}
                  onClick={(event) => void submitEnrollment(event as unknown as FormEvent)}
                >
                  {submitting ? 'Mengirim...' : 'Simpan Pendaftaran'}
                </button>
              )}
            </div>

            {capturedPreview && (
              <img id="capturedPreview" className="capture-preview" alt="Foto yang diambil" src={capturedPreview} />
            )}

            {resultText && (
              <div id="result" className="alert is-visible" role="status" aria-live="polite" data-type="ok">
                {resultText}
              </div>
            )}

            <button type="button" className="btn btn-outline btn-block mt-8" onClick={() => setDebugOpen(true)}>
              Log Diagnostik
            </button>

            {done && (
              <a id="continueLink" href="attendance.html" className="btn btn-primary btn-block mt-8">
                Lanjut ke Absensi
              </a>
            )}
          </section>

          {/* Panduan */}
          <aside className="card guide-card">
            <h2>Panduan</h2>
            <p className="card-desc">Ikuti langkah berikut agar foto wajah berkualitas.</p>
            <ul className="checklist">
              <li>Pencahayaan cukup, tidak gelap.</li>
              <li>Wajah tidak terhalang (tanpa masker/kacamata hitam).</li>
              <li>Menghadap kamera sesuai instruksi pose.</li>
              <li>Latar belakang polos.</li>
            </ul>
            <div className="pose-refs">
              <div className="pose-ref"><span className="pose-ref-icon">F</span><span>Frontal</span></div>
              <div className="pose-ref"><span className="pose-ref-icon">L</span><span>Sisi Kiri</span></div>
              <div className="pose-ref"><span className="pose-ref-icon">R</span><span>Sisi Kanan</span></div>
            </div>
          </aside>
        </div>
      </main>

      {debugOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[80vh] w-full max-w-[480px] overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold">Log Diagnostik</h2>
              <button type="button" onClick={() => setDebugOpen(false)} className="btn btn-ghost" aria-label="Tutup log">Tutup</button>
            </div>
            <div className="mb-3 flex gap-2">
              <button type="button" className="btn btn-outline" onClick={async () => {
                const text = debugLogsRef.current.map((e) => JSON.stringify(e)).join('\n');
                try { await navigator.clipboard.writeText(text); } catch { /* noop */ }
              }}>Salin Log</button>
              <button type="button" className="btn btn-outline" onClick={() => { setDebugLogs([]); debugLogsRef.current = []; }}>Bersihkan Log</button>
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

      <BottomNav active="profile.html" />

      {/* Modal Panduan */}
      {helpOpen && (
        <div id="helpModal" className="modal">
          <div className="modal-backdrop" data-close-modal onClick={() => setHelpOpen(false)} />
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="helpTitle">
            <h2 id="helpTitle">Panduan Pendaftaran Wajah</h2>
            <p className="card-desc">Ambil 3 foto wajah: frontal, sisi kiri, sisi kanan. Pastikan pencahayaan cukup dan wajah tidak terhalang.</p>
            <div className="pose-refs pose-refs-modal">
              <div className="pose-ref"><span className="pose-ref-icon">F</span><span>Frontal</span></div>
              <div className="pose-ref"><span className="pose-ref-icon">L</span><span>Sisi Kiri 30–45°</span></div>
              <div className="pose-ref"><span className="pose-ref-icon">R</span><span>Sisi Kanan 30–45°</span></div>
            </div>
            <button id="closeHelp" type="button" className="btn btn-primary btn-block mt-8" onClick={() => setHelpOpen(false)}>Mengerti</button>
          </div>
        </div>
      )}
    </div>
  );
}
