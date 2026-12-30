/**
 * Halaman lupa kata sandi (PRD 6.3).
 * Port dari assets/js/password.js (initForgot) dan forgot-password.html.
 */
import { useState, type FormEvent } from 'react';
import { api, errorText } from '../lib/api';
import { AlertBox, useAlert } from '../lib/ui';

export default function ForgotPasswordPage() {
  const { alert, show } = useAlert();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    show('');

    const trimmed = email.trim();
    if (!trimmed) {
      show('Email wajib diisi.', 'warn');
      return;
    }

    setSubmitting(true);

    try {
      const { ok, body } = await api('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: trimmed }),
        skipAuthRedirect: true,
      });

      if (!ok) {
        show(errorText(body, 'Permintaan gagal.'), 'error');
        return;
      }

      show(body.message || 'Tautan reset telah dikirim. Periksa kotak masuk Anda.', 'ok');
      setEmail('');
    } catch (error) {
      show((error as Error).message || 'Permintaan gagal.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="brand">
          <span className="brand-logo" aria-hidden="true">A</span>
          <h1>Lupa Kata Sandi</h1>
          <p>Kami akan mengirim tautan reset ke email Anda</p>
        </div>

        <section className="card">
          <AlertBox alert={alert} />

          <form id="forgotForm" noValidate onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                autoComplete="username"
                required
                placeholder="nama@perusahaan.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <p className="help">Tautan reset berlaku 60 menit dan hanya bisa dipakai sekali.</p>
            </div>
            <button id="submitBtn" type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? 'Mengirim...' : 'Kirim Tautan Reset'}
            </button>
          </form>

          <p className="text-center mt-12"><a href="login.html">Kembali ke halaman masuk</a></p>
        </section>
      </div>
    </main>
  );
}
