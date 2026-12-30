/**
 * Aktivasi akun via token undangan email (PRD 6.1).
 * Setelah berhasil, pengguna otomatis login lalu diarahkan ke pendaftaran wajah.
 */
import { api, errorText, setEmployee, setToken, showAlert } from './common.js';

const $ = (id) => document.getElementById(id);

document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') || '';
  const email = params.get('email') || '';

  if (!token) {
    $('activateForm').classList.add('hidden');
    $('expiredBox').classList.remove('hidden');
    return;
  }

  if (email) {
    $('emailInfo').textContent = `Email: ${email}`;
    $('emailInfo').classList.remove('hidden');
  }

  $('activateForm').addEventListener('submit', async (event) => {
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
    submit.textContent = 'Mengaktifkan...';

    try {
      const { ok, body } = await api('/auth/activate', {
        method: 'POST',
        body: JSON.stringify({
          token,
          password,
          password_confirmation: passwordConfirm,
        }),
        skipAuthRedirect: true,
      });

      if (!ok) {
        const message = errorText(body, 'Aktivasi gagal.');
        showAlert($('alert'), message, 'error');

        if (/tidak valid|kedaluwarsa/i.test(message)) {
          $('activateForm').classList.add('hidden');
          $('expiredBox').classList.remove('hidden');
        }
        return;
      }

      // Aktivasi sukses: coba login otomatis agar bisa langsung ke pendaftaran wajah
      if (email) {
        const login = await api('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
          skipAuthRedirect: true,
        });

        if (login.ok && login.body.token) {
          setToken(login.body.token);
          setEmployee(login.body.employee || null);
          showAlert($('alert'), 'Akun berhasil diaktifkan. Mengarahkan ke pendaftaran wajah...', 'ok');
          window.setTimeout(() => window.location.replace('face-enroll.html'), 700);
          return;
        }
      }

      showAlert($('alert'), body.message || 'Akun berhasil diaktifkan. Silakan masuk.', 'ok');
      window.setTimeout(() => {
        window.location.replace(`login.html${email ? `?email=${encodeURIComponent(email)}` : ''}`);
      }, 1200);
    } catch (error) {
      showAlert($('alert'), error.message, 'error');
    } finally {
      submit.disabled = false;
      submit.textContent = 'Aktifkan Akun';
    }
  });
});
