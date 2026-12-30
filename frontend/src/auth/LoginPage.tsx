/**
 * Halaman login (PRD 6.2): email + kata sandi, lalu kode 2FA bila aktif.
 * Port dari assets/js/login.js dan login.html.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  api,
  apiBase,
  errorText,
  redirectAfterLogin,
  setApiBase,
  setEmployee,
  setToken,
  type AnyRecord,
} from '../lib/api';
import { AlertBox, Icon, useAlert } from '../lib/ui';

export default function LoginPage() {
  const { alert, show } = useAlert();
  const [step, setStep] = useState<'login' | 'twofa'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [apiBaseValue, setApiBaseValue] = useState(() => apiBase());
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const challengeToken = useRef<string | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const codeRef = useRef<HTMLInputElement | null>(null);

  // Prefill email dari tautan + pesan setelah reset password
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const emailParam = params.get('email');
    if (emailParam) setEmail(emailParam);

    if (params.get('reset') === '1') {
      show('Kata sandi berhasil direset. Silakan masuk dengan kata sandi baru.', 'ok');
    }
  }, [show]);

  // Fokus otomatis ke kolom aktif (sama seperti login.js)
  useEffect(() => {
    if (step === 'twofa') codeRef.current?.focus();
    else emailRef.current?.focus();
  }, [step]);

  function finishLogin(payload: AnyRecord) {
    if (!payload?.token) {
      show('Respons login tidak lengkap.', 'error');
      return;
    }

    setToken(payload.token);
    setEmployee(payload.employee || null);
    redirectAfterLogin(payload.employee);
  }

  async function submitLogin(event: FormEvent) {
    event.preventDefault();
    show('');

    const trimmedEmail = email.trim();

    if (!trimmedEmail || !password) {
      show('Email dan kata sandi wajib diisi.', 'warn');
      return;
    }

    setSubmitting(true);

    try {
      const { ok, body } = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: trimmedEmail, password }),
        skipAuthRedirect: true,
      });

      if (!ok) {
        show(errorText(body, 'Login gagal. Periksa email dan kata sandi.'), 'error');
        return;
      }

      if (body.two_factor_required) {
        challengeToken.current = body.challenge_token;
        show(body.message || 'Masukkan kode 6 digit dari aplikasi authenticator.', 'info');
        setPassword('');
        setStep('twofa');
        return;
      }

      finishLogin(body);
    } catch (error) {
      show((error as Error).message || 'Login gagal.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function submitTwoFactor(event: FormEvent) {
    event.preventDefault();
    show('');

    const trimmed = code.trim();
    if (!trimmed) {
      show('Kode 2FA wajib diisi.', 'warn');
      return;
    }

    setVerifying(true);

    try {
      const { ok, body } = await api('/2fa/verify', {
        method: 'POST',
        body: JSON.stringify({ challenge_token: challengeToken.current, code: trimmed }),
        skipAuthRedirect: true,
      });

      if (!ok) {
        show(errorText(body, 'Kode 2FA salah.'), 'error');
        return;
      }

      finishLogin(body);
    } catch (error) {
      show((error as Error).message || 'Verifikasi gagal.', 'error');
    } finally {
      setVerifying(false);
    }
  }

  function backToLogin() {
    challengeToken.current = null;
    show('');
    setStep('login');
  }

  function saveApiBaseValue() {
    setApiBase(apiBaseValue.trim());
    show('Alamat server disimpan. Memuat ulang...', 'ok');
    window.setTimeout(() => window.location.reload(), 500);
  }

  return (
    <main className="auth-page login-page">
      <div className="login-hero" aria-hidden="true">
        <span className="brand-logo">A</span>
      </div>

      <div className="auth-card">
        <div className="brand">
          <h1>Welcome to HC Management App</h1>
          <p>Masuk untuk melakukan absensi</p>
        </div>

        <section className="card">
          <AlertBox alert={alert} />

          {/* Langkah 1: email + kata sandi */}
          <form id="loginForm" className={step === 'login' ? '' : 'hidden'} noValidate onSubmit={submitLogin}>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                ref={emailRef}
                id="email"
                type="email"
                autoComplete="username"
                required
                className="num"
                placeholder="nama@perusahaan.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="password">Kata sandi</label>
              <div className="input-wrap">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  placeholder="Kata sandi"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button
                  type="button"
                  className="toggle-password"
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((value) => !value)}
                >
                  <Icon name={showPassword ? 'eye-off' : 'eye'} size={20} />
                </button>
              </div>
            </div>
            <button
              id="loginSubmit"
              type="submit"
              className={`btn btn-primary btn-block login-submit${submitting ? ' is-loading' : ''}`}
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting ? 'Memproses...' : 'Masuk'}
            </button>
          </form>

          {/* Langkah 2: kode 2FA (jika akun memakai 2FA) */}
          <form id="twoFactorForm" className={step === 'twofa' ? '' : 'hidden'} noValidate onSubmit={submitTwoFactor}>
            <p className="muted" style={{ marginBottom: '10px' }}>
              Masukkan kode 6 digit dari aplikasi authenticator, atau salah satu kode cadangan Anda.
            </p>
            <div className="field">
              <label htmlFor="code">Kode 2FA</label>
              <input
                ref={codeRef}
                id="code"
                type="text"
                inputMode="text"
                autoComplete="one-time-code"
                maxLength={20}
                required
                placeholder="123456 atau XXXX-XXXX"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </div>
            <button id="twoFactorSubmit" type="submit" className="btn btn-primary btn-block" disabled={verifying}>
              {verifying ? 'Memverifikasi...' : 'Verifikasi'}
            </button>
            <button id="backToLogin" type="button" className="btn btn-ghost btn-block mt-8" onClick={backToLogin}>
              Kembali
            </button>
          </form>

          <p className="text-center mt-12 auth-help">
            <a href="forgot-password.html">Lupa kata sandi?</a>
          </p>
        </section>

        <details className="text-center">
          <summary>Pengaturan server</summary>
          <div className="field" style={{ marginTop: '8px', textAlign: 'left' }}>
            <label htmlFor="apiBaseInput">Base URL API</label>
            <input
              id="apiBaseInput"
              type="url"
              placeholder="http://localhost:8000/api"
              value={apiBaseValue}
              onChange={(event) => setApiBaseValue(event.target.value)}
            />
            <p className="help">Dipakai bila backend berada di alamat lain. Simpan lalu muat ulang halaman.</p>
            <button id="saveApiBase" type="button" className="btn btn-ghost btn-sm mt-8" onClick={saveApiBaseValue}>
              Simpan
            </button>
          </div>
        </details>
      </div>
    </main>
  );
}
