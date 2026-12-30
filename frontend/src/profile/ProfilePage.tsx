/**
 * Halaman profil karyawan: edit profil, pendaftaran wajah, ganti kata sandi,
 * 2FA, dan manajemen sesi aktif (PRD 4.1, 5.2-5.4, 6.4-6.6).
 * Port dari assets/js/profile.js dan profile.html.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  api,
  clearSession,
  errorText,
  formatDateTime,
  getEmployee,
  logout,
  requireAuth,
  setEmployee,
  type AnyRecord,
} from '../lib/api';
import { AlertBox, BottomNav, Icon, TopBar, useAlert } from '../lib/ui';

export default function ProfilePage() {
  const { alert, show } = useAlert();
  const [profile, setProfile] = useState<AnyRecord | null>(null);
  const [subtitle, setSubtitle] = useState('');

  // Form profil
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Form kata sandi
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // 2FA
  const [twoFactorSetup, setTwoFactorSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [confirming2fa, setConfirming2fa] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [showDisable, setShowDisable] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [disabling2fa, setDisabling2fa] = useState(false);

  // Sesi aktif
  const [sessions, setSessions] = useState<AnyRecord[]>([]);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Modal konfirmasi logout (tampilan)
  const [logoutOpen, setLogoutOpen] = useState(false);

  const renderProfile = useCallback((data: AnyRecord) => {
    setProfile(data);
    setEmployee(data);

    setSubtitle(data.employee_id ? `${data.name} · ${data.employee_id}` : data.name || '');
    setName(data.name || '');
    setEmail(data.email || '');
    setPhone(data.phone || '');

    if (data.two_factor_active) setTwoFactorSetup(null);
  }, []);

  const loadProfile = useCallback(async () => {
    try {
      const { ok, body } = await api('/profile');
      if (!ok) throw new Error(errorText(body, 'Gagal memuat profil.'));
      renderProfile(body.data);
    } catch (error) {
      show((error as Error).message || 'Gagal memuat profil.', 'error');
    }
  }, [renderProfile, show]);

  const loadSessions = useCallback(async () => {
    try {
      const { ok, body } = await api('/sessions');
      if (!ok) throw new Error(errorText(body, 'Gagal memuat sesi.'));

      setSessions(Array.isArray(body.data) ? (body.data as AnyRecord[]) : []);
      setSessionsLoaded(true);
    } catch (error) {
      show((error as Error).message || 'Gagal memuat sesi.', 'error');
    }
  }, [show]);

  useEffect(() => {
    if (!requireAuth()) return;

    const employee = getEmployee();
    if (employee?.name) {
      setSubtitle(employee.employee_id ? `${employee.name} · ${employee.employee_id}` : employee.name);
    }

    void loadProfile();
    void loadSessions();
  }, [loadProfile, loadSessions]);

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    show('');
    setSavingProfile(true);

    try {
      const formData = new FormData();
      formData.append('_method', 'PUT');
      formData.append('name', name.trim());
      formData.append('email', email.trim());
      formData.append('phone', phone.trim());

      const photo = photoInputRef.current?.files?.[0];
      if (photo) formData.append('photo', photo);

      const { ok, body } = await api('/profile', { method: 'POST', body: formData });

      if (!ok) {
        show(errorText(body, 'Gagal menyimpan profil.'), 'error');
        return;
      }

      if (photoInputRef.current) photoInputRef.current.value = '';
      renderProfile(body.data);
      show(body.message || 'Profil berhasil diperbarui.', 'ok');
    } catch (error) {
      show((error as Error).message || 'Gagal menyimpan profil.', 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    show('');

    if (!currentPassword || !newPassword || !newPasswordConfirm) {
      show('Semua kolom kata sandi wajib diisi.', 'warn');
      return;
    }

    if (newPassword !== newPasswordConfirm) {
      show('Konfirmasi kata sandi baru tidak cocok.', 'warn');
      return;
    }

    setSavingPassword(true);

    try {
      const { ok, body } = await api('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
          new_password_confirmation: newPasswordConfirm,
        }),
      });

      if (!ok) {
        show(errorText(body, 'Gagal mengubah kata sandi.'), 'error');
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setNewPasswordConfirm('');
      show(body.message || 'Kata sandi berhasil diubah.', 'ok');
    } catch (error) {
      show((error as Error).message || 'Gagal mengubah kata sandi.', 'error');
    } finally {
      setSavingPassword(false);
    }
  }

  async function enableTwoFactor() {
    show('');
    setBackupCodes([]);

    try {
      const { ok, body } = await api('/2fa/enable', { method: 'POST' });

      if (!ok) {
        show(errorText(body, 'Gagal memulai aktivasi 2FA.'), 'error');
        return;
      }

      setTwoFactorSetup({ qr: body.data?.qr_code || '', secret: body.data?.secret || '' });
    } catch (error) {
      show((error as Error).message || 'Gagal memulai aktivasi 2FA.', 'error');
    }
  }

  async function confirmTwoFactor(event: FormEvent) {
    event.preventDefault();
    show('');

    const trimmed = twoFactorCode.trim();
    if (!trimmed) {
      show('Kode 6 digit wajib diisi.', 'warn');
      return;
    }

    setConfirming2fa(true);

    try {
      // Tanpa challenge_token + ada Bearer token = konfirmasi aktivasi 2FA
      const { ok, body } = await api('/2fa/verify', {
        method: 'POST',
        body: JSON.stringify({ code: trimmed }),
      });

      if (!ok) {
        show(errorText(body, 'Kode 2FA salah.'), 'error');
        return;
      }

      const codes = Array.isArray(body.backup_codes) ? (body.backup_codes as string[]) : [];
      setBackupCodes(codes);
      setTwoFactorSetup(null);
      setTwoFactorCode('');
      show(body.message || '2FA berhasil diaktifkan.', 'ok');
      await loadProfile();
    } catch (error) {
      show((error as Error).message || 'Verifikasi 2FA gagal.', 'error');
    } finally {
      setConfirming2fa(false);
    }
  }

  async function disableTwoFactor(event: FormEvent) {
    event.preventDefault();
    show('');

    if (!disablePassword || !disableCode.trim()) {
      show('Kata sandi dan kode 2FA wajib diisi.', 'warn');
      return;
    }

    setDisabling2fa(true);

    try {
      const { ok, body } = await api('/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ password: disablePassword, code: disableCode.trim() }),
      });

      if (!ok) {
        show(errorText(body, 'Gagal menonaktifkan 2FA.'), 'error');
        return;
      }

      setDisablePassword('');
      setDisableCode('');
      setShowDisable(false);
      show(body.message || '2FA berhasil dinonaktifkan.', 'ok');
      await loadProfile();
    } catch (error) {
      show((error as Error).message || 'Gagal menonaktifkan 2FA.', 'error');
    } finally {
      setDisabling2fa(false);
    }
  }

  async function revokeSession(id: string) {
    show('');
    setRevokingId(id);

    try {
      const { ok, body } = await api(`/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });

      if (!ok) {
        show(errorText(body, 'Gagal mengakhiri sesi.'), 'error');
        return;
      }

      show(body.message || 'Sesi berhasil diakhiri.', 'ok');
      await loadSessions();
    } catch (error) {
      show((error as Error).message || 'Gagal mengakhiri sesi.', 'error');
    } finally {
      setRevokingId(null);
    }
  }

  async function logoutAll() {
    if (!window.confirm('Akhiri semua sesi aktif? Anda perlu login ulang di semua perangkat.')) return;

    try {
      const { ok, body } = await api('/sessions/all', { method: 'DELETE' });

      if (!ok) {
        show(errorText(body, 'Gagal mengakhiri semua sesi.'), 'error');
        return;
      }

      clearSession();
      window.location.replace('login.html');
    } catch (error) {
      show((error as Error).message || 'Gagal mengakhiri semua sesi.', 'error');
    }
  }

  function handleLogout() {
    setLogoutOpen(false);
    void logout();
  }

  /* ---------- Turunan status dari profil ---------- */
  const photoUrl = profile?.profile_photo_url
    ? `${profile.profile_photo_url}${String(profile.profile_photo_url).includes('?') ? '&' : '?'}t=${Date.now()}`
    : '';

  let faceStatusText = 'Memuat status wajah...';
  let faceLinkText = 'Daftarkan Wajah';
  if (profile) {
    if (profile.reenroll_required) {
      faceStatusText = 'Admin meminta Anda mendaftar ulang wajah. Silakan lakukan pendaftaran ulang.';
      faceLinkText = 'Daftar Ulang Wajah';
    } else if (profile.face_registered) {
      faceStatusText = 'Wajah Anda sudah terdaftar. Pendaftaran ulang hanya bila diminta admin.';
      faceLinkText = 'Daftarkan Ulang Wajah';
    } else {
      faceStatusText = 'Wajah Anda belum terdaftar. Daftarkan wajah sebelum melakukan absensi.';
      faceLinkText = 'Daftarkan Wajah';
    }
  }

  const twoFactorActive = Boolean(profile?.two_factor_active);
  const twoFactorStatusText = !profile
    ? 'Memuat status 2FA...'
    : twoFactorActive
      ? '2FA aktif. Kode 6 digit diminta setiap kali login.'
      : profile.two_factor_required
        ? '2FA wajib untuk akun Anda. Aktifkan sekarang.'
        : '2FA belum aktif. Anda dapat mengaktifkannya bila kebijakan mengizinkan.';

  return (
    <div className="profile-page">
      <TopBar title="Profil" subtitle={subtitle} right={<a href="attendance.html">Absensi</a>} />

      <main className="app">
        <AlertBox alert={alert} />

        {/* Kartu identitas + metrik ringkas (tampilan) */}
        <section className="identity-card" aria-label="Identitas karyawan">
          <div className="identity-avatar">
            {photoUrl ? (
              <img alt="Foto profil" src={photoUrl} />
            ) : (
              <span aria-hidden="true">{(profile?.name || subtitle || 'K').trim().charAt(0).toUpperCase()}</span>
            )}
          </div>
          <div className="identity-info">
            <div className="identity-name">{profile?.name || subtitle || 'Karyawan'}</div>
            <div className="identity-sub">
              {[profile?.employee_id, profile?.email].filter(Boolean).join(' · ') || 'Absensi Edge'}
            </div>
            <span className="identity-badge">{profile?.role === 'admin' ? 'Admin' : 'Karyawan'}</span>
          </div>
        </section>

        <div className="summary-grid">
          <div className="summary-box">
            <div className="num">{profile?.face_registered && !profile?.reenroll_required ? 'Aktif' : 'Belum'}</div>
            <div className="lbl">Wajah</div>
          </div>
          <div className="summary-box">
            <div className="num">{twoFactorActive ? 'Aktif' : 'Nonaktif'}</div>
            <div className="lbl">2FA</div>
          </div>
          <div className="summary-box">
            <div className="num">{sessions.length}</div>
            <div className="lbl">Sesi aktif</div>
          </div>
        </div>

        {/* Aksi cepat */}
        <nav className="quick-grid" aria-label="Aksi cepat">
          <a href="attendance.html" className="quick-item"><span className="quick-icon" aria-hidden="true"><Icon name="map-pin" size={22} /></span><span>Absen</span></a>
          <a href="history.html" className="quick-item"><span className="quick-icon" aria-hidden="true"><Icon name="history" size={22} /></span><span>Riwayat</span></a>
          {(profile?.face_registered !== true || profile?.reenroll_required === true) && (
            <a href="face-enroll.html" className="quick-item"><span className="quick-icon" aria-hidden="true"><Icon name="smile" size={22} /></span><span>Daftar Wajah</span></a>
          )}
          <a href="#profileForm" className="quick-item"><span className="quick-icon" aria-hidden="true"><Icon name="edit" size={22} /></span><span>Edit Profil</span></a>
          {profile?.role === 'admin' && (
            <a href="admin.html" className="quick-item"><span className="quick-icon" aria-hidden="true"><Icon name="tool" size={22} /></span><span>Panel Admin</span></a>
          )}
        </nav>

        {/* Edit profil (PRD 6.5) */}
        <section className="card">
          <h2>Data Profil</h2>
          <div className="text-center" style={{ marginBottom: '10px' }}>
            <img
              id="photoPreview"
              className={photoUrl ? '' : 'hidden'}
              alt="Foto profil"
              src={photoUrl || undefined}
              style={{ width: '84px', height: '84px', borderRadius: '50%', objectFit: 'cover', border: '1px solid #dce2ea' }}
            />
          </div>
          <form id="profileForm" noValidate onSubmit={saveProfile}>
            <div className="field">
              <label htmlFor="name">Nama</label>
              <input id="name" type="text" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="phone">Nomor ponsel</label>
              <input
                id="phone"
                type="tel"
                autoComplete="tel"
                placeholder="08xxxxxxxxxx"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
              <p className="help">Format: 9–15 digit angka, boleh diawali +.</p>
            </div>
            <div className="field">
              <label htmlFor="photo">Foto profil (JPG/PNG, maks 2 MB)</label>
              <input ref={photoInputRef} id="photo" type="file" accept="image/jpeg,image/png" />
            </div>
            <button id="saveProfile" type="submit" className="btn btn-primary btn-block" disabled={savingProfile}>
              {savingProfile ? 'Menyimpan...' : 'Simpan Profil'}
            </button>
          </form>
        </section>

        {/* Pendaftaran wajah (PRD 6.7, 4.2.5) */}
        <section className="card">
          <h2>Pendaftaran Wajah</h2>
          <p id="faceStatus" className="card-desc">{faceStatusText}</p>
          {(profile?.face_registered !== true || profile?.reenroll_required === true) ? (
            <a id="faceLink" href="face-enroll.html" className="btn btn-outline btn-block">{faceLinkText}</a>
          ) : (
            <span className="btn btn-outline btn-block" style={{ opacity: 0.6, pointerEvents: 'none' }}>Wajah sudah terdaftar</span>
          )}
        </section>

        {/* Ganti password (PRD 6.4) */}
        <section className="card">
          <h2>Ganti Kata Sandi</h2>
          <form id="passwordForm" noValidate onSubmit={savePassword}>
            <div className="field">
              <label htmlFor="currentPassword">Kata sandi lama</label>
              <input
                id="currentPassword"
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="newPassword">Kata sandi baru</label>
              <input
                id="newPassword"
                type="password"
                autoComplete="new-password"
                required
                placeholder="Minimal 8 karakter, huruf + angka"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="newPasswordConfirm">Konfirmasi kata sandi baru</label>
              <input
                id="newPasswordConfirm"
                type="password"
                autoComplete="new-password"
                required
                value={newPasswordConfirm}
                onChange={(event) => setNewPasswordConfirm(event.target.value)}
              />
            </div>
            <button id="savePassword" type="submit" className="btn btn-primary btn-block" disabled={savingPassword}>
              {savingPassword ? 'Menyimpan...' : 'Ubah Kata Sandi'}
            </button>
          </form>
        </section>

        {/* 2FA (PRD 5.2, 5.4) */}
        <section className="card">
          <h2>Keamanan (2FA)</h2>
          <p id="twoFactorStatus" className="card-desc">{twoFactorStatusText}</p>

          {!twoFactorActive && (
            <div id="twoFactorInactive">
              <button id="enable2fa" type="button" className="btn btn-outline btn-block" onClick={() => void enableTwoFactor()}>
                Aktifkan 2FA
              </button>
            </div>
          )}

          {twoFactorSetup && (
            <div id="twoFactorSetup">
              <p className="muted">Pindai QR code dengan aplikasi authenticator (Google Authenticator, Authy, dsb.), lalu masukkan kode 6 digit.</p>
              <div className="qr-box"><img id="qrImage" alt="QR code 2FA" src={twoFactorSetup.qr} /></div>
              <p className="muted">Atau masukkan secret manual:</p>
              <div id="secretBox" className="secret-box">{twoFactorSetup.secret}</div>
              <form id="confirm2faForm" className="mt-12" noValidate onSubmit={confirmTwoFactor}>
                <div className="field">
                  <label htmlFor="twoFactorCode">Kode 6 digit</label>
                  <input
                    id="twoFactorCode"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="one-time-code"
                    required
                    placeholder="123456"
                    value={twoFactorCode}
                    onChange={(event) => setTwoFactorCode(event.target.value)}
                  />
                </div>
                <button id="confirm2fa" type="submit" className="btn btn-primary btn-block" disabled={confirming2fa}>
                  {confirming2fa ? 'Memverifikasi...' : 'Verifikasi & Aktifkan'}
                </button>
              </form>
            </div>
          )}

          {backupCodes.length > 0 && (
            <div id="backupCodesBox">
              <p className="muted">Simpan 8 kode cadangan ini di tempat aman. Kode hanya ditampilkan sekali.</p>
              <div id="backupCodes" className="codes">
                {backupCodes.map((item) => <code key={item}>{item}</code>)}
              </div>
            </div>
          )}

          {twoFactorActive && (
            <div id="twoFactorActive">
              <button
                id="showDisable2fa"
                type="button"
                className="btn btn-danger btn-block"
                onClick={() => setShowDisable((value) => !value)}
              >
                Nonaktifkan 2FA
              </button>
              <form id="disable2faForm" className={showDisable ? 'mt-12' : 'hidden mt-12'} noValidate onSubmit={disableTwoFactor}>
                <div className="field">
                  <label htmlFor="disablePassword">Kata sandi</label>
                  <input
                    id="disablePassword"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={disablePassword}
                    onChange={(event) => setDisablePassword(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="disableCode">Kode 2FA saat ini</label>
                  <input
                    id="disableCode"
                    type="text"
                    maxLength={20}
                    autoComplete="one-time-code"
                    required
                    placeholder="123456 atau kode cadangan"
                    value={disableCode}
                    onChange={(event) => setDisableCode(event.target.value)}
                  />
                </div>
                <button id="disable2fa" type="submit" className="btn btn-danger btn-block" disabled={disabling2fa}>
                  {disabling2fa ? 'Memproses...' : 'Konfirmasi Nonaktifkan'}
                </button>
              </form>
            </div>
          )}
        </section>

        {/* Sesi aktif (PRD 6.6) */}
        <section className="card">
          <h2>Sesi Aktif</h2>
          <div id="sessionsList" className="list">
            {!sessionsLoaded && <div className="empty">Memuat sesi...</div>}
            {sessionsLoaded && sessions.length === 0 && <div className="empty">Tidak ada sesi aktif.</div>}
            {sessions.map((session) => {
              const id = String(session.id);
              return (
                <article key={id} className="list-item">
                  <div className="list-item-head">
                    <span className="list-item-title">{session.is_current ? 'Sesi ini' : 'Sesi lain'}</span>
                    {session.is_current ? <span className="badge" data-tone="ok">Aktif</span> : null}
                  </div>
                  <div className="meta">
                    {session.user_agent || 'Perangkat tidak dikenal'}<br />
                    IP: {session.ip_address || '-'}<br />
                    Aktivitas terakhir: {formatDateTime(session.last_activity)}
                  </div>
                  <div className="item-actions">
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={revokingId === id}
                      onClick={() => void revokeSession(id)}
                    >
                      Akhiri Sesi
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <button id="logoutAll" type="button" className="btn btn-danger btn-block mt-12" onClick={() => void logoutAll()}>
            Logout Semua Perangkat
          </button>
        </section>

        {profile?.role === 'admin' && (
          <section id="adminCard" className="card">
            <h2>Panel Admin</h2>
            <p className="card-desc">Kelola karyawan, lokasi, status wajah, rekap absensi, anomali, dan audit log.</p>
            <a href="admin.html" className="btn btn-outline btn-block">Buka Panel Admin</a>
          </section>
        )}

        <button id="logoutBtn" type="button" className="btn btn-danger btn-block btn-logout" onClick={() => setLogoutOpen(true)}>
          Keluar
        </button>
      </main>

      {logoutOpen && (
        <div className="modal" role="presentation">
          <div className="modal-backdrop" data-close-modal onClick={() => setLogoutOpen(false)} />
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="logoutTitle">
            <h2 id="logoutTitle">Keluar dari aplikasi?</h2>
            <p className="card-desc">Sesi dan token di perangkat ini akan dihapus. Anda perlu login lagi untuk melakukan absensi.</p>
            <div className="btn-row">
              <button type="button" className="btn btn-ghost" onClick={() => setLogoutOpen(false)}>Batal</button>
              <button type="button" className="btn btn-logout" onClick={handleLogout}>Ya, Keluar</button>
            </div>
          </div>
        </div>
      )}

      <BottomNav active="profile.html" />
    </div>
  );
}
