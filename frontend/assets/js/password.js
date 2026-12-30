/**
 * Halaman lupa kata sandi (PRD 6.3) dan reset kata sandi lewat tautan email.
 */
import { api, errorText, showAlert } from './common.js';

const $ = (id) => document.getElementById(id);

function initForgot() {
  $('forgotForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    showAlert($('alert'), '');

    const email = $('email').value.trim();
    if (!email) {
      showAlert($('alert'), 'Email wajib diisi.', 'warn');
      return;
    }

    const submit = $('submitBtn');
    submit.disabled = true;
    submit.textContent = 'Mengirim...';

    try {
      const { ok, body } = await api('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
        skipAuthRedirect: true,
      });

      if (!ok) {
        showAlert($('alert'), errorText(body, 'Permintaan gagal.'), 'error');
        return;
      }

      showAlert($('alert'), body.message || 'Tautan reset telah dikirim. Periksa kotak masuk Anda.', 'ok');
      $('forgotForm').reset();
    } catch (error) {
      showAlert($('alert'), error.message, 'error');
    } finally {
      submit.disabled = false;
      submit.textContent = 'Kirim Tautan Reset';
    }
  });
}

function initReset() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') || '';
  const email = params.get('email') || '';

  if (!token || !email) {
    $('resetForm').classList.add('hidden');
    $('invalidLink').classList.remove('hidden');
    return;
  }

  $('emailInfo').textContent = `Email: ${email}`;
  $('emailInfo').classList.remove('hidden');

  $('resetForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    showAlert($('alert'), '');

    const password = $('password').value;
    const passwordConfirm = $('passwordConfirm').value;

    if (!password || !passwordConfirm) {
      showAlert($('alert'), 'Kata sandi dan konfirmasinya wajib diisi.', 'warn');
      return;
    }

    if (password !== passwordConfirm) {
      showAlert($('alert'), 'Konfirmasi kata sandi tidak cocok.', 'warn');
      return;
    }

    const submit = $('submitBtn');
    submit.disabled = true;
    submit.textContent = 'Menyimpan...';

    try {
      const { ok, body } = await api('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          token,
          email,
          password,
          password_confirmation: passwordConfirm,
        }),
        skipAuthRedirect: true,
      });

      if (!ok) {
        showAlert($('alert'), errorText(body, 'Reset kata sandi gagal.'), 'error');
        return;
      }

      showAlert($('alert'), body.message || 'Kata sandi berhasil direset. Silakan masuk.', 'ok');
      window.setTimeout(() => {
        window.location.replace(`login.html?email=${encodeURIComponent(email)}&reset=1`);
      }, 1000);
    } catch (error) {
      showAlert($('alert'), error.message, 'error');
    } finally {
      submit.disabled = false;
      submit.textContent = 'Simpan Kata Sandi Baru';
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  if (document.body.dataset.page === 'reset') initReset();
  else initForgot();
});
