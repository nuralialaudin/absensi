/**
 * Halaman pendaftaran wajah (PRD 6.7).
 * Mengatur kamera, menjalankan Human, memvalidasi 3 pose, lalu mengirim
 * 3 embedding ke POST /api/face/enroll.
 */
import { ENROLL_POSES, evaluateFace, getModelVersion, initHuman } from './human-engine.js';
import {
  api,
  errorText,
  getEmployee,
  renderNav,
  requireAuth,
  setEmployee,
  showAlert,
} from './common.js';

const state = {
  human: null,
  stream: null,
  running: false,
  activePoseIndex: 0,
  captured: {},
  busy: false,
  submitting: false,
};

const els = {};
const $ = (id) => document.getElementById(id);

function setStatus(message, type = 'info') {
  if (!els.status) return;
  els.status.textContent = message;
  els.status.dataset.type = type;
}

function overlayTextForPose(pose) {
  if (!pose) return 'Posisikan wajah di dalam oval';
  if (pose.key === 'frontal') return 'Menghadap kamera lurus';
  if (pose.key === 'left') return 'Tolehkan kepala ke kiri 30–45°';
  if (pose.key === 'right') return 'Tolehkan kepala ke kanan 30–45°';
  return 'Posisikan wajah di dalam oval';
}

function renderStepper() {
  if (!els.stepper) return;
  els.stepper.innerHTML = '';

  ENROLL_POSES.forEach((pose, index) => {
    const captured = state.captured[pose.key];
    const active = index === state.activePoseIndex;

    const li = document.createElement('li');
    li.className = `step-item${active ? ' is-active' : ''}${captured ? ' is-done' : ''}`;

    const thumb = document.createElement('div');
    thumb.className = 'step-thumb';
    if (captured?.image) {
      const img = document.createElement('img');
      img.src = captured.image;
      img.alt = `Foto ${pose.label}`;
      thumb.appendChild(img);
    } else {
      thumb.textContent = index + 1;
    }

    const label = document.createElement('div');
    label.className = 'step-label';
    label.textContent = `${index + 1}. ${pose.label}`;

    const st = document.createElement('div');
    st.className = 'step-state';
    st.textContent = captured ? 'Selesai' : active ? 'Aktif' : 'Menunggu';

    li.appendChild(thumb);
    li.appendChild(label);
    li.appendChild(st);
    els.stepper.appendChild(li);
  });
}

function updateButtons() {
  const complete = ENROLL_POSES.every((pose) => Boolean(state.captured[pose.key]));
  const activeCaptured = Boolean(state.captured[ENROLL_POSES[state.activePoseIndex]?.key]);

  if (els.captureBtn) {
    els.captureBtn.hidden = !state.running;
    els.captureBtn.disabled = !state.running || state.busy || activeCaptured;
  }
  if (els.retakeBtn) {
    els.retakeBtn.hidden = !state.running || !activeCaptured;
    els.retakeBtn.disabled = state.submitting;
  }
  if (els.submitEnroll) {
    els.submitEnroll.hidden = !complete;
    els.submitEnroll.disabled = !complete || state.submitting;
    els.submitEnroll.textContent = state.submitting ? 'Mengirim...' : 'Simpan Pendaftaran';
  }
  if (els.startCamera) {
    els.startCamera.hidden = state.running;
  }
}

function updateOverlayText() {
  if (!els.overlayText) return;
  const pose = ENROLL_POSES[state.activePoseIndex];
  els.overlayText.textContent = overlayTextForPose(pose);
}

function liveHint(pose) {
  const human = state.human;
  const faces = human?.result?.face ?? [];

  if (faces.length === 0) {
    setStatus('Wajah belum terdeteksi. Posisikan wajah di tengah kamera.', 'warn');
    return;
  }

  if (faces.length > 1) {
    setStatus('Terdeteksi lebih dari satu wajah. Pastikan hanya Anda di depan kamera.', 'warn');
    return;
  }

  const result = evaluateFace(human, els.video, pose);

  if (result.ok) setStatus(`Pose "${pose.label}" siap. Tekan "Ambil Foto".`, 'ok');
  else setStatus(result.reasons[0], 'warn');
}

async function detectLoop() {
  if (!state.running || !state.human) return;

  if (!state.busy && els.video.readyState >= 2) {
    state.busy = true;
    try {
      await state.human.detect(els.video);
      liveHint(ENROLL_POSES[state.activePoseIndex]);
    } catch (error) {
      setStatus(`Gagal memproses gambar: ${error.message}`, 'error');
    } finally {
      state.busy = false;
    }
  }

  window.setTimeout(detectLoop, 120);
}

async function startCamera() {
  if (els.startCamera) els.startCamera.disabled = true;
  setStatus('Memuat model deteksi wajah (Human)...', 'info');

  try {
    state.human = await initHuman();

    setStatus('Membuka kamera...', 'info');
    state.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
    });

    els.video.srcObject = state.stream;
    await els.video.play();
    await new Promise((resolve) => {
      if (els.video.readyState >= 2) resolve();
      else els.video.onloadeddata = () => resolve();
    });

    state.running = true;
    if (els.cameraPanel) els.cameraPanel.hidden = false;
    renderStepper();
    updateOverlayText();
    updateButtons();
    setStatus('Kamera aktif. Ikuti panduan posisi wajah.', 'info');
    detectLoop();
  } catch (error) {
    if (els.startCamera) els.startCamera.disabled = false;
    const message = error?.name === 'NotAllowedError'
      ? 'Akses kamera ditolak. Izinkan kamera di pengaturan browser.'
      : `Gagal memulai kamera: ${error.message}`;
    setStatus(message, 'error');
  }
}

async function captureActivePose() {
  if (!state.human || !state.running || state.busy) return;

  const pose = ENROLL_POSES[state.activePoseIndex];
  state.busy = true;
  updateButtons();

  try {
    setStatus('Mengambil foto...', 'info');
    await state.human.detect(els.video);
    const result = evaluateFace(state.human, els.video, pose);

    if (!result.ok) {
      setStatus(result.reasons.join(' '), 'warn');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = els.video.videoWidth || 640;
    canvas.height = els.video.videoHeight || 480;
    canvas.getContext('2d').drawImage(els.video, 0, 0);
    const image = canvas.toDataURL('image/jpeg', 0.8);

    state.captured[pose.key] = { embedding: result.embedding, info: result.info, image };

    // Tampilkan foto hasil
    if (els.capturedPreview) {
      els.capturedPreview.src = image;
      els.capturedPreview.hidden = false;
    }

    const nextIndex = ENROLL_POSES.findIndex((p) => !state.captured[p.key]);
    if (nextIndex >= 0) {
      state.activePoseIndex = nextIndex;
      setStatus(`Pose "${pose.label}" berhasil. Lanjut ke pose "${ENROLL_POSES[nextIndex].label}".`, 'ok');
    } else {
      setStatus('Ketiga pose berhasil diambil. Tekan "Simpan Pendaftaran".', 'ok');
    }

    renderStepper();
    updateOverlayText();
    updateButtons();

    window.setTimeout(() => {
      els.stepper?.querySelector('.step-item.is-active')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      els.capturedPreview?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  } catch (error) {
    setStatus(`Gagal mengambil foto: ${error.message}`, 'error');
  } finally {
    state.busy = false;
    updateButtons();
  }
}

function retakeActivePose() {
  const pose = ENROLL_POSES[state.activePoseIndex];
  delete state.captured[pose.key];
  if (els.capturedPreview) els.capturedPreview.hidden = true;
  setStatus('Pose diulang. Posisikan wajah lalu ambil foto lagi.', 'info');
  renderStepper();
  updateOverlayText();
  updateButtons();
}

async function submitEnrollment() {
  if (!ENROLL_POSES.every((pose) => Boolean(state.captured[pose.key]))) return;

  state.submitting = true;
  updateButtons();
  setStatus('Mengirim data pendaftaran wajah...', 'info');

  const payload = {
    model_version: getModelVersion(state.human),
    embedding_1: state.captured.embedding_1.embedding,
    embedding_2: state.captured.embedding_2.embedding,
    embedding_3: state.captured.embedding_3.embedding,
  };

  try {
    const { ok, body } = await api('/face/enroll', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    if (!ok) {
      setStatus(errorText(body, 'Pendaftaran gagal.'), 'error');
      return;
    }

    const employee = getEmployee() || {};
    setEmployee({ ...employee, face_registered: true, reenroll_required: false });

    setStatus(body.message || 'Pendaftaran berhasil.', 'ok');
    if (els.result) {
      els.result.hidden = false;
      els.result.textContent = `Pendaftaran berhasil. Waktu: ${body.data?.enrolled_at ?? '-'} · Model: ${body.data?.model_version ?? '-'}`;
    }
    if (els.submitEnroll) els.submitEnroll.hidden = true;
    if (els.continueLink) els.continueLink.classList.remove('hidden');
  } catch (error) {
    setStatus(`Tidak dapat menghubungi server: ${error.message}`, 'error');
  } finally {
    state.submitting = false;
    updateButtons();
  }
}

function stopCamera() {
  state.running = false;

  if (state.stream) {
    state.stream.getTracks().forEach((track) => track.stop());
    state.stream = null;
  }
}

function openHelp() {
  if (els.helpModal) els.helpModal.hidden = false;
}

function closeHelp() {
  if (els.helpModal) els.helpModal.hidden = true;
}

document.addEventListener('DOMContentLoaded', () => {
  if (!requireAuth()) return;

  els.startCamera = $('startCamera');
  els.video = $('video');
  els.cameraPanel = $('cameraPanel');
  els.status = $('status');
  els.stepper = $('stepper');
  els.captureBtn = $('captureBtn');
  els.retakeBtn = $('retakeBtn');
  els.submitEnroll = $('submitEnroll');
  els.result = $('result');
  els.continueLink = $('continueLink');
  els.capturedPreview = $('capturedPreview');
  els.overlayText = $('overlayText');
  els.helpBtn = $('helpBtn');
  els.helpModal = $('helpModal');
  els.closeHelp = $('closeHelp');

  renderNav('profile.html');

  if (els.startCamera) els.startCamera.addEventListener('click', startCamera);
  if (els.captureBtn) els.captureBtn.addEventListener('click', captureActivePose);
  if (els.retakeBtn) els.retakeBtn.addEventListener('click', retakeActivePose);
  if (els.submitEnroll) els.submitEnroll.addEventListener('click', submitEnrollment);
  if (els.helpBtn) els.helpBtn.addEventListener('click', openHelp);
  if (els.closeHelp) els.closeHelp.addEventListener('click', closeHelp);
  document.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', closeHelp);
  });

  window.addEventListener('beforeunload', stopCamera);

  renderStepper();
  updateOverlayText();
  updateButtons();
});
