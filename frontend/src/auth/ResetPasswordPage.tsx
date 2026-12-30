/**
 * Halaman reset kata sandi lewat tautan email (PRD 6.3).
 * Port dari assets/js/password.js (initReset) dan reset-password.html.
 */
import { useMemo, useState, type FormEvent } from 'react';
import { api, errorText } from '../lib/api';
import { AlertBox, useAlert } from '../lib/ui';

export default function ResetPasswordPage() {
  const { alert, show } = useAlert();
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const token = params.get('token') || '';
  const email = params.get('email') || '';
  const invalidLink = !token || !email;

  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
        show(errorText(body, 'Reset kata sandi gagal.'), 'error');
        return;
      }

      show(body.message || 'Kata sandi berhasil direset. Silakan masuk.', 'ok');
      window.setTimeout(() => {
        window.location.replace(`login.html?email=${encodeURIComponent(email)}&reset=1`);
      }, 1000);
    } catch (error) {
      show((error as Error).message || 'Reset kata sandi gagal.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="brand">
          <span className="brand-logo" aria-hidden="true">A</span>
          <h1>Reset Kata Sandi</h1>
          <p>Masukkan kata sandi baru untuk akun Anda</p>
        </div>

        <section className="card">
          <AlertBox alert={alert} />

          <form id="resetForm" className={invalidLink ? 'hidden' : ''} noValidate onSubmit={handleSubmit}>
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
              {submitting ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
            </button>
          </form>

          <p id="invalidLink" className={invalidLink ? 'muted' : 'muted hidden'}>
            Tautan reset tidak valid. Minta tautan baru melalui halaman lupa kata sandi.
          </p>

          <p className="text-center mt-12"><a href="login.html">Kembali ke halaman masuk</a></p>
        </section>
      </div>
    </main>
  );
}
