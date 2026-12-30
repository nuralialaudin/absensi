/**
 * Halaman profil karyawan: edit profil, pendaftaran wajah, ganti kata sandi,
 * 2FA, dan manajemen sesi aktif (PRD 4.1, 5.2-5.4, 6.4-6.6).
 */
import {
  api,
  clearSession,
  errorText,
  escapeHtml,
  formatDateTime,
  getEmployee,
  logout,
  renderNav,
  requireAuth,
  setEmployee,
  showAlert,
} from './common.js';

const $ = (id) => document.getElementById(id);

const state = { profile: null };

function alertPage(message, type = 'info') {
  showAlert($('pageAlert'), message, type);
}

function renderProfile(profile) {
  state.profile = profile;
  setEmployee(profile);

  $('userSubtitle').textContent = profile.employee_id ? `${profile.name} · ${profile.employee_id}` : profile.name;
  $('name').value = profile.name || '';
  $('email').value = profile.email || '';
  $('phone').value = profile.phone || '';

  if (profile.profile_photo_url) {
    $('photoPreview').src = `${profile.profile_photo_url}${profile.profile_photo_url.includes('?') ? '&' : '?'}t=${Date.now()}`;
    $('photoPreview').classList.remove('hidden');
  } else {
    $('photoPreview').classList.add('hidden');
  }

  // Status pendaftaran wajah
  if (profile.reenroll_required) {
    $('faceStatus').textContent = 'Admin meminta Anda mendaftar ulang wajah. Silakan lakukan pendaftaran ulang.';
    $('faceLink').textContent = 'Daftar Ulang Wajah';
  } else if (profile.face_registered) {
    $('faceStatus').textContent = 'Wajah Anda sudah terdaftar. Pendaftaran ulang hanya bila diminta admin.';
    $('faceLink').textContent = 'Daftarkan Ulang Wajah';
  } else {
    $('faceStatus').textContent = 'Wajah Anda belum terdaftar. Daftarkan wajah sebelum melakukan absensi.';
    $('faceLink').textContent = 'Daftarkan Wajah';
  }

  // Status 2FA
  const active = Boolean(profile.two_factor_active);
  $('twoFactorStatus').textContent = active
    ? '2FA aktif. Kode 6 digit diminta setiap kali login.'
    : profile.two_factor_required
      ? '2FA wajib untuk akun Anda. Aktifkan sekarang.'
      : '2FA belum aktif. Anda dapat mengaktifkannya bila kebijakan mengizinkan.';

  $('twoFactorActive').classList.toggle('hidden', !active);
  // Tombol aktivasi tampil saat 2FA belum aktif; server menolak bila kebijakan "disabled"
  $('twoFactorInactive').classList.toggle('hidden', active);
  if (active) $('twoFactorSetup').classList.add('hidden');

  $('adminCard').classList.toggle('hidden', profile.role !== 'admin');
}

async function loadProfile() {
  try {
    const { ok, body } = await api('/profile');
    if (!ok) throw new Error(errorText(body, 'Gagal memuat profil.'));
    renderProfile(body.data);
  } catch (error) {
    alertPage(error.message, 'error');
  }
}

async function saveProfile(event) {
  event.preventDefault();
  alertPage('');

  const submit = $('saveProfile');
  submit.disabled = true;
  submit.textContent = 'Menyimpan...';

  try {
    const formData = new FormData();
    formData.append('_method', 'PUT');
    formData.append('name', $('name').value.trim());
    formData.append('email', $('email').value.trim());
    formData.append('phone', $('phone').value.trim());

    const photo = $('photo').files?.[0];
    if (photo) formData.append('photo', photo);

    const { ok, body } = await api('/profile', { method: 'POST', body: formData });

    if (!ok) {
      alertPage(errorText(body, 'Gagal menyimpan profil.'), 'error');
      return;
    }

    $('photo').value = '';
    renderProfile(body.data);
    alertPage(body.message || 'Profil berhasil diperbarui.', 'ok');
  } catch (error) {
    alertPage(error.message, 'error');
  } finally {
    submit.disabled = false;
    submit.textContent = 'Simpan Profil';
  }
}

async function savePassword(event) {
  event.preventDefault();
  alertPage('');

  const currentPassword = $('currentPassword').value;
  const newPassword = $('newPassword').value;
  const confirmPassword = $('newPasswordConfirm').value;

  if (!currentPassword || !newPassword || !confirmPassword) {
    alertPage('Semua kolom kata sandi wajib diisi.', 'warn');
    return;
  }

  if (newPassword !== confirmPassword) {
    alertPage('Konfirmasi kata sandi baru tidak cocok.', 'warn');
    return;
  }

  const submit = $('savePassword');
  submit.disabled = true;
  submit.textContent = 'Menyimpan...';

  try {
    const { ok, body } = await api('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
        new_password_confirmation: confirmPassword,
      }),
    });

    if (!ok) {
      alertPage(errorText(body, 'Gagal mengubah kata sandi.'), 'error');
      return;
    }

    $('passwordForm').reset();
    alertPage(body.message || 'Kata sandi berhasil diubah.', 'ok');
  } catch (error) {
    alertPage(error.message, 'error');
  } finally {
    submit.disabled = false;
    submit.textContent = 'Ubah Kata Sandi';
  }
}

async function enableTwoFactor() {
  alertPage('');
  $('backupCodesBox').classList.add('hidden');

  try {
    const { ok, body } = await api('/2fa/enable', { method: 'POST' });

    if (!ok) {
      alertPage(errorText(body, 'Gagal memulai aktivasi 2FA.'), 'error');
      return;
    }

    $('qrImage').src = body.data?.qr_code || '';
    $('secretBox').textContent = body.data?.secret || '';
    $('twoFactorSetup').classList.remove('hidden');
    $('twoFactorCode').focus();
  } catch (error) {
    alertPage(error.message, 'error');
  }
}

async function confirmTwoFactor(event) {
  event.preventDefault();
  alertPage('');

  const code = $('twoFactorCode').value.trim();
  if (!code) {
    alertPage('Kode 6 digit wajib diisi.', 'warn');
    return;
  }

  const submit = $('confirm2fa');
  submit.disabled = true;
  submit.textContent = 'Memverifikasi...';

  try {
    // Tanpa challenge_token + ada Bearer token = konfirmasi aktivasi 2FA
    const { ok, body } = await api('/2fa/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });

    if (!ok) {
      alertPage(errorText(body, 'Kode 2FA salah.'), 'error');
      return;
    }

    const codes = Array.isArray(body.backup_codes) ? body.backup_codes : [];
    $('backupCodes').innerHTML = codes.map((item) => `<code>${escapeHtml(item)}</code>`).join('');
    $('backupCodesBox').classList.remove('hidden');

    $('twoFactorSetup').classList.add('hidden');
    $('twoFactorCode').value = '';
    alertPage(body.message || '2FA berhasil diaktifkan.', 'ok');
    await loadProfile();
  } catch (error) {
    alertPage(error.message, 'error');
  } finally {
    submit.disabled = false;
    submit.textContent = 'Verifikasi & Aktifkan';
  }
}

async function disableTwoFactor(event) {
  event.preventDefault();
  alertPage('');

  const password = $('disablePassword').value;
  const code = $('disableCode').value.trim();

  if (!password || !code) {
    alertPage('Kata sandi dan kode 2FA wajib diisi.', 'warn');
    return;
  }

  const submit = $('disable2fa');
  submit.disabled = true;
  submit.textContent = 'Memproses...';

  try {
    const { ok, body } = await api('/2fa/disable', {
      method: 'POST',
      body: JSON.stringify({ password, code }),
    });

    if (!ok) {
      alertPage(errorText(body, 'Gagal menonaktifkan 2FA.'), 'error');
      return;
    }

    $('disable2faForm').reset();
    $('disable2faForm').classList.add('hidden');
    alertPage(body.message || '2FA berhasil dinonaktifkan.', 'ok');
    await loadProfile();
  } catch (error) {
    alertPage(error.message, 'error');
  } finally {
    submit.disabled = false;
    submit.textContent = 'Konfirmasi Nonaktifkan';
  }
}

function sessionHtml(session) {
  const device = session.user_agent || 'Perangkat tidak dikenal';

  return `
    <article class="list-item">
      <div class="list-item-head">
        <span class="list-item-title">${session.is_current ? 'Sesi ini' : 'Sesi lain'}</span>
        ${session.is_current ? '<span class="badge" data-tone="ok">Aktif</span>' : ''}
      </div>
      <div class="meta">
        ${escapeHtml(device)}<br>
        IP: ${escapeHtml(session.ip_address || '-')}<br>
        Aktivitas terakhir: ${escapeHtml(formatDateTime(session.last_activity))}
      </div>
      <div class="item-actions">
        <button type="button" class="btn btn-danger btn-sm" data-revoke="${escapeHtml(session.id)}">Akhiri Sesi</button>
      </div>
    </article>
  `;
}

async function loadSessions() {
  try {
    const { ok, body } = await api('/sessions');
    if (!ok) throw new Error(errorText(body, 'Gagal memuat sesi.'));

    const sessions = Array.isArray(body.data) ? body.data : [];

    if (sessions.length === 0) {
      $('sessionsList').innerHTML = '<div class="empty">Tidak ada sesi aktif.</div>';
    } else {
      $('sessionsList').innerHTML = sessions.map(sessionHtml).join('');
    }

    $('sessionsList').querySelectorAll('[data-revoke]').forEach((button) => {
      button.addEventListener('click', () => revokeSession(button.dataset.revoke, button));
    });
  } catch (error) {
    alertPage(error.message, 'error');
  }
}

async function revokeSession(id, button) {
  alertPage('');
  button.disabled = true;

  try {
    const { ok, body } = await api(`/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });

    if (!ok) {
      alertPage(errorText(body, 'Gagal mengakhiri sesi.'), 'error');
      button.disabled = false;
      return;
    }

    alertPage(body.message || 'Sesi berhasil diakhiri.', 'ok');
    await loadSessions();
  } catch (error) {
    alertPage(error.message, 'error');
    button.disabled = false;
  }
}

async function logoutAll() {
  if (!window.confirm('Akhiri semua sesi aktif? Anda perlu login ulang di semua perangkat.')) return;

  try {
    const { ok, body } = await api('/sessions/all', { method: 'DELETE' });

    if (!ok) {
      alertPage(errorText(body, 'Gagal mengakhiri semua sesi.'), 'error');
      return;
    }

    clearSession();
    window.location.replace('login.html');
  } catch (error) {
    alertPage(error.message, 'error');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;

  renderNav('profile.html');

  const employee = getEmployee();
  if (employee?.name) {
    $('userSubtitle').textContent = employee.employee_id ? `${employee.name} · ${employee.employee_id}` : employee.name;
  }

  $('profileForm').addEventListener('submit', saveProfile);
  $('passwordForm').addEventListener('submit', savePassword);
  $('enable2fa').addEventListener('click', enableTwoFactor);
  $('confirm2faForm').addEventListener('submit', confirmTwoFactor);
  $('showDisable2fa').addEventListener('click', () => $('disable2faForm').classList.toggle('hidden'));
  $('disable2faForm').addEventListener('submit', disableTwoFactor);
  $('logoutAll').addEventListener('click', logoutAll);
  $('logoutBtn').addEventListener('click', () => {
    if (window.confirm('Yakin ingin keluar?')) logout();
  });

  await loadProfile();
  await loadSessions();
});
