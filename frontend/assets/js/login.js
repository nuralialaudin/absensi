/**
 * Halaman login (PRD 6.2): email + kata sandi, lalu kode 2FA bila aktif.
 */
import {
  api,
  apiBase,
  errorText,
  redirectAfterLogin,
  setApiBase,
  setEmployee,
  setToken,
  showAlert,
} from './common.js';

const $ = (id) => document.getElementById(id);

const state = { challengeToken: null };

function showStep(step) {
  $('loginForm').classList.toggle('hidden', step !== 'login');
  $('twoFactorForm').classList.toggle('hidden', step !== 'twofa');

  if (step === 'twofa') $('code').focus();
  else $('email').focus();
}

function finishLogin(payload) {
  if (!payload?.token) {
    showAlert($('alert'), 'Respons login tidak lengkap.', 'error');
    return;
  }

  setToken(payload.token);
  setEmployee(payload.employee || null);
  redirectAfterLogin(payload.employee);
}

async function submitLogin(event) {
  event.preventDefault();
  showAlert($('alert'), '');

  const email = $('email').value.trim();
  const password = $('password').value;

  if (!email || !password) {
    showAlert($('alert'), 'Email dan kata sandi wajib diisi.', 'warn');
    return;
  }

  const submit = $('loginSubmit');
  submit.disabled = true;
  submit.textContent = 'Memproses...';

  try {
    const { ok, body } = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
      skipAuthRedirect: true,
    });

    if (!ok) {
      showAlert($('alert'), errorText(body, 'Login gagal. Periksa email dan kata sandi.'), 'error');
      return;
    }

    if (body.two_factor_required) {
      state.challengeToken = body.challenge_token;
      showAlert($('alert'), body.message || 'Masukkan kode 6 digit dari aplikasi authenticator.', 'info');
      $('password').value = '';
      showStep('twofa');
      return;
    }

    finishLogin(body);
  } catch (error) {
    showAlert($('alert'), error.message, 'error');
  } finally {
    submit.disabled = false;
    submit.textContent = 'Masuk';
  }
}

async function submitTwoFactor(event) {
  event.preventDefault();
  showAlert($('alert'), '');

  const code = $('code').value.trim();
  if (!code) {
    showAlert($('alert'), 'Kode 2FA wajib diisi.', 'warn');
    return;
  }

  const submit = $('twoFactorSubmit');
  submit.disabled = true;
  submit.textContent = 'Memverifikasi...';

  try {
    const { ok, body } = await api('/2fa/verify', {
      method: 'POST',
      body: JSON.stringify({ challenge_token: state.challengeToken, code }),
      skipAuthRedirect: true,
    });

    if (!ok) {
      showAlert($('alert'), errorText(body, 'Kode 2FA salah.'), 'error');
      return;
    }

    finishLogin(body);
  } catch (error) {
    showAlert($('alert'), error.message, 'error');
  } finally {
    submit.disabled = false;
    submit.textContent = 'Verifikasi';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  $('apiBaseInput').value = apiBase();

  // Prefill email dari tautan (mis. setelah aktivasi atau reset password)
  const params = new URLSearchParams(window.location.search);
  const emailParam = params.get('email');
  if (emailParam) $('email').value = emailParam;

  if (params.get('reset') === '1') {
    showAlert($('alert'), 'Kata sandi berhasil direset. Silakan masuk dengan kata sandi baru.', 'ok');
  }

  $('loginForm').addEventListener('submit', submitLogin);
  $('twoFactorForm').addEventListener('submit', submitTwoFactor);
  $('backToLogin').addEventListener('click', () => {
    state.challengeToken = null;
    showAlert($('alert'), '');
    showStep('login');
  });
  $('saveApiBase').addEventListener('click', () => {
    setApiBase($('apiBaseInput').value.trim());
    showAlert($('alert'), 'Alamat server disimpan. Memuat ulang...', 'ok');
    window.setTimeout(() => window.location.reload(), 500);
  });

  showStep('login');
});
