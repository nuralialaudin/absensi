/**
 * Aktivasi akun via token undangan email (PRD 6.1).
 * Setelah berhasil, pengguna otomatis login lalu diarahkan ke pendaftaran wajah.
 * Port dari assets/js/activate.js dan activate.html.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, errorText, setEmployee, setToken } from '../lib/api';
import { AlertBox, useAlert } from '../lib/ui';

export default function ActivatePage() {
  const { alert, show } = useAlert();
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const token = params.get('token') || '';
  const email = params.get('email') || '';

  const [expired, setExpired] = useState(!token);
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) setExpired(true);
  }, [token]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    show('');

    if (!password || !passwordConfirm) {
      show('Kata sandi dan konfirmasinya wajib diisi.', 'warn');
      return;
    }

    if (password !== passwordConfirm) {
      show('Konfirmasi kata sandi tidak cocok.', 'warn');
      return;
    }

    setSubmitting(true);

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
        show(message, 'error');

        if (/tidak valid|kedaluwarsa/i.test(message)) {
          setExpired(true);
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
          show('Akun berhasil diaktifkan. Mengarahkan ke pendaftaran wajah...', 'ok');
          window.setTimeout(() => window.location.replace('face-enroll.html'), 700);
          return;
        }
      }

      show(body.message || 'Akun berhasil diaktifkan. Silakan masuk.', 'ok');
      window.setTimeout(() => {
        window.location.replace(`login.html${email ? `?email=${encodeURIComponent(email)}` : ''}`);
      }, 1200);
    } catch (error) {
      show((error as Error).message || 'Aktivasi gagal.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="brand">
          <span className="brand-logo" aria-hidden="true">A</span>
          <h1>Aktivasi Akun</h1>
          <p>Atur kata sandi untuk mengaktifkan akun Anda</p>
        </div>

        <section className="card">
          <AlertBox alert={alert} />

          <form id="activateForm" className={expired ? 'hidden' : ''} noValidate onSubmit={handleSubmit}>
            <p id="emailInfo" className={email ? 'muted' : 'muted hidden'} style={{ marginBottom: '10px' }}>
              {email ? `Email: ${email}` : ''}
            </p>
            <div className="field">
              <label htmlFor="password">Kata sandi baru</label>
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                required
                placeholder="Minimal 8 karakter, huruf + angka"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <p className="help">Minimal 8 karakter, kombinasi huruf dan angka.</p>
            </div>
            <div className="field">
              <label htmlFor="passwordConfirm">Konfirmasi kata sandi</label>
              <input
                id="passwordConfirm"
                type="password"
                autoComplete="new-password"
                required
                placeholder="Ulangi kata sandi"
                value={passwordConfirm}
                onChange={(event) => setPasswordConfirm(event.target.value)}
              />
            </div>
            <button id="submitBtn" type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? 'Mengaktifkan...' : 'Aktifkan Akun'}
            </button>
          </form>

          <p id="expiredBox" className={expired ? 'muted' : 'muted hidden'}>
            Tautan undangan tidak valid atau sudah kedaluwarsa. Minta admin mengirim ulang undangan.
          </p>

          <p className="text-center mt-12"><a href="login.html">Kembali ke halaman masuk</a></p>
        </section>
      </div>
    </main>
  );
}
