/**
 * Panel admin (PRD 4.2): karyawan, lokasi, status wajah, rekap + ekspor CSV,
 * anomali, audit log, dan kebijakan 2FA.
 * Port dari assets/js/admin.js dan admin.html (tampilan & fungsi sama).
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  api,
  apiBase,
  errorText,
  formatDate,
  formatDateTime,
  formatTime,
  getEmployee,
  getToken,
  logout,
  requireAuth,
  setEmployee,
  type AnyRecord,
} from '../lib/api';
import { AlertBox, useAlert } from '../lib/ui';

const STATUS_LABEL: Record<string, string> = { normal: 'Normal', late: 'Terlambat', absent: 'Tidak Hadir', leave: 'Cuti' };
const STATUS_TONE: Record<string, string> = { normal: 'ok', late: 'warn', absent: 'danger', leave: 'info' };

type TabName = 'karyawan' | 'lokasi' | 'wajah' | 'rekap' | 'anomali' | 'audit' | 'pengaturan';

const TABS: Array<{ name: TabName; label: string }> = [
  { name: 'karyawan', label: 'Karyawan' },
  { name: 'lokasi', label: 'Lokasi' },
  { name: 'wajah', label: 'Status Wajah' },
  { name: 'rekap', label: 'Rekap' },
  { name: 'anomali', label: 'Anomali' },
  { name: 'audit', label: 'Audit Log' },
  { name: 'pengaturan', label: 'Pengaturan 2FA' },
];

interface PagerMeta {
  current_page?: number;
  last_page?: number;
  total?: number;
}

function Pager({
  meta,
  onPrev,
  onNext,
}: {
  meta: PagerMeta | null;
  onPrev: () => void;
  onNext: () => void;
}) {
  const page = meta?.current_page || 1;
  const last = meta?.last_page || 1;
  const total = meta?.total ?? 0;

  return (
    <div className="pager">
      <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={onPrev}>
        Sebelumnya
      </button>
      <span className="pager-info">{`Halaman ${page} dari ${last} · ${total} data`}</span>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page >= last} onClick={onNext}>
        Berikutnya
      </button>
    </div>
  );
}

export default function AdminPage() {
  const { alert, show } = useAlert();
  const [ready, setReady] = useState(false);
  const [subtitle, setSubtitle] = useState('');
  const [tab, setTab] = useState<TabName>('karyawan');
  const loadedRef = useRef<Set<TabName>>(new Set());

  // Karyawan
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [employees, setEmployees] = useState<AnyRecord[]>([]);
  const [empMeta, setEmpMeta] = useState<PagerMeta | null>(null);
  const [employeeFormOpen, setEmployeeFormOpen] = useState(false);
  const employeeFormRef = useRef<HTMLElement | null>(null);
  const [empForm, setEmpForm] = useState({
    id: '',
    employee_id: '',
    name: '',
    email: '',
    phone: '',
    role: 'employee',
    password: '',
    passwordConfirm: '',
    active: '0',
  });
  const [savingEmployee, setSavingEmployee] = useState(false);

  // Lokasi
  const [locations, setLocations] = useState<AnyRecord[]>([]);
  const [locMeta, setLocMeta] = useState<PagerMeta | null>(null);
  const [locationFormOpen, setLocationFormOpen] = useState(false);
  const locationFormRef = useRef<HTMLElement | null>(null);
  const [locForm, setLocForm] = useState({
    id: '',
    name: '',
    latitude: '',
    longitude: '',
    radius_m: '',
    status: 'active',
  });
  const [savingLocation, setSavingLocation] = useState(false);

  // Status wajah
  const [faceFilter, setFaceFilter] = useState('');
  const [faceItems, setFaceItems] = useState<AnyRecord[]>([]);
  const [faceMeta, setFaceMeta] = useState<PagerMeta | null>(null);
  const [reenrollBusyId, setReenrollBusyId] = useState<number | null>(null);

  // Rekap
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [reportStatus, setReportStatus] = useState('');
  const [reportEmployee, setReportEmployee] = useState('');
  const [reportSummary, setReportSummary] = useState<AnyRecord | null>(null);
  const [reportItems, setReportItems] = useState<AnyRecord[]>([]);
  const [reportMeta, setReportMeta] = useState<PagerMeta | null>(null);
  const [exporting, setExporting] = useState(false);

  // Audit log
  const [auditAction, setAuditAction] = useState('');
  const [auditEmployee, setAuditEmployee] = useState('');
  const [auditItems, setAuditItems] = useState<AnyRecord[]>([]);
  const [auditMeta, setAuditMeta] = useState<PagerMeta | null>(null);

  // Anomali
  const [anomalyId, setAnomalyId] = useState('');
  const [anomalyNote, setAnomalyNote] = useState('');
  const [resolvingAnomaly, setResolvingAnomaly] = useState(false);

  // Pengaturan 2FA
  const [twoFactorMode, setTwoFactorMode] = useState('disabled');
  const [twoFactorMethod, setTwoFactorMethod] = useState('totp');
  const [twoFactorExpiry, setTwoFactorExpiry] = useState('30');
  const [saving2fa, setSaving2fa] = useState(false);

  const call = useCallback(
    async (path: string, options?: RequestInit & { skipAuthRedirect?: boolean }) => {
      try {
        return await api(path, options);
      } catch (error) {
        show((error as Error).message || 'Terjadi kesalahan.', 'error');
        return { ok: false, status: 0, body: {} as AnyRecord };
      }
    },
    [show],
  );

  /* ------------------------------ KARYAWAN ------------------------------ */

  const loadEmployees = useCallback(async (page = 1, searchText?: string) => {
    const query = new URLSearchParams({ page: String(page), per_page: '10' });
    const search = (searchText ?? employeeSearch).trim();
    if (search) query.set('search', search);

    const res = await call(`/admin/employees?${query}`);
    if (!res.ok) {
      if (res.status !== 0) show(errorText(res.body, 'Gagal memuat karyawan.'), 'error');
      return;
    }

    setEmployees(Array.isArray(res.body.data) ? (res.body.data as AnyRecord[]) : []);
    setEmpMeta((res.body.meta as PagerMeta) || { current_page: page, last_page: 1, total: 0 });
  }, [call, employeeSearch, show]);

  function openEmployeeForm(employee: AnyRecord | null = null) {
    const editing = Boolean(employee);
    setEmpForm({
      id: editing ? String(employee!.id) : '',
      employee_id: editing ? String(employee!.employee_id ?? '') : '',
      name: editing ? String(employee!.name ?? '') : '',
      email: editing ? String(employee!.email ?? '') : '',
      phone: editing ? String(employee!.phone ?? '') : '',
      role: editing ? String(employee!.role ?? 'employee') : 'employee',
      password: '',
      passwordConfirm: '',
      active: editing && employee!.is_active ? '1' : '0',
    });
    setEmployeeFormOpen(true);
    window.setTimeout(() => {
      employeeFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  }

  async function submitEmployee(event: FormEvent) {
    event.preventDefault();
    show('');

    const id = empForm.id;
    const payload: AnyRecord = {
      name: empForm.name.trim(),
      email: empForm.email.trim(),
      phone: empForm.phone.trim() || null,
      role: empForm.role,
    };

    setSavingEmployee(true);

    try {
      let res;
      if (id) {
        payload.is_active = empForm.active === '1';
        res = await call(`/admin/employees/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        payload.employee_id = empForm.employee_id.trim();
        if (empForm.password) {
          payload.password = empForm.password;
          payload.password_confirmation = empForm.passwordConfirm;
        }
        res = await call('/admin/employees', { method: 'POST', body: JSON.stringify(payload) });
      }

      if (!res.ok) {
        if (res.status !== 0) show(errorText(res.body, 'Gagal menyimpan karyawan.'), 'error');
        return;
      }

      show(res.body.message || 'Data karyawan berhasil disimpan.', 'ok');
      setEmployeeFormOpen(false);
      await loadEmployees(id ? empMeta?.current_page || 1 : 1);
    } finally {
      setSavingEmployee(false);
    }
  }

  async function handleEmployeeAction(action: 'edit' | 'resend' | 'reset2fa' | 'deactivate', employee: AnyRecord) {
    if (action === 'edit') {
      openEmployeeForm(employee);
      return;
    }

    if (action === 'resend') {
      const res = await call(`/admin/employees/${employee.id}/resend-invitation`, { method: 'POST' });
      if (res.ok) show(res.body.message || 'Undangan aktivasi berhasil dikirim ulang.', 'ok');
      else if (res.status !== 0) show(errorText(res.body, 'Gagal mengirim ulang undangan.'), 'error');
      await loadEmployees(empMeta?.current_page || 1);
    }

    if (action === 'reset2fa') {
      if (!window.confirm(`Reset 2FA untuk ${employee.name}? Karyawan dapat mengaktifkannya lagi saat login berikutnya.`)) return;

      const res = await call(`/admin/2fa/reset/${encodeURIComponent(employee.employee_id)}`, { method: 'POST' });
      if (res.ok) show(res.body.message || '2FA karyawan berhasil direset.', 'ok');
      else if (res.status !== 0) show(errorText(res.body, 'Gagal mereset 2FA.'), 'error');
      await loadEmployees(empMeta?.current_page || 1);
    }

    if (action === 'deactivate') {
      if (!window.confirm(`Nonaktifkan akun ${employee.name}? Semua sesi aktif akan diakhiri.`)) return;

      const res = await call(`/admin/employees/${employee.id}`, { method: 'DELETE' });
      if (res.ok) show(res.body.message || 'Karyawan berhasil dinonaktifkan.', 'ok');
      else if (res.status !== 0) show(errorText(res.body, 'Gagal menonaktifkan karyawan.'), 'error');
      await loadEmployees(empMeta?.current_page || 1);
    }
  }

  /* ------------------------------ LOKASI ------------------------------ */

  const loadLocations = useCallback(async (page = 1) => {
    const res = await call(`/admin/locations?page=${page}&per_page=10`);
    if (!res.ok) {
      if (res.status !== 0) show(errorText(res.body, 'Gagal memuat lokasi.'), 'error');
      return;
    }

    setLocations(Array.isArray(res.body.data) ? (res.body.data as AnyRecord[]) : []);
    setLocMeta((res.body.meta as PagerMeta) || { current_page: page, last_page: 1, total: 0 });
  }, [call, show]);

  function openLocationForm(location: AnyRecord | null = null) {
    const editing = Boolean(location);
    setLocForm({
      id: editing ? String(location!.id) : '',
      name: editing ? String(location!.name ?? '') : '',
      latitude: editing ? String(location!.latitude ?? '') : '',
      longitude: editing ? String(location!.longitude ?? '') : '',
      radius_m: editing ? String(location!.radius_m ?? '') : '',
      status: editing ? String(location!.status ?? 'active') : 'active',
    });
    setLocationFormOpen(true);
    window.setTimeout(() => {
      locationFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  }

  async function submitLocation(event: FormEvent) {
    event.preventDefault();
    show('');

    const payload = {
      name: locForm.name.trim(),
      latitude: Number(locForm.latitude),
      longitude: Number(locForm.longitude),
      radius_m: Number(locForm.radius_m),
      status: locForm.status,
    };

    setSavingLocation(true);

    try {
      const res = locForm.id
        ? await call(`/admin/locations/${locForm.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : await call('/admin/locations', { method: 'POST', body: JSON.stringify(payload) });

      if (!res.ok) {
        if (res.status !== 0) show(errorText(res.body, 'Gagal menyimpan lokasi.'), 'error');
        return;
      }

      show(res.body.message || 'Lokasi berhasil disimpan.', 'ok');
      setLocationFormOpen(false);
      await loadLocations(locForm.id ? locMeta?.current_page || 1 : 1);
    } finally {
      setSavingLocation(false);
    }
  }

  async function deleteLocation(location: AnyRecord) {
    if (!window.confirm(`Hapus lokasi "${location.name}"?`)) return;

    const res = await call(`/admin/locations/${location.id}`, { method: 'DELETE' });
    if (res.ok) show(res.body.message || 'Lokasi berhasil dihapus.', 'ok');
    else if (res.status !== 0) show(errorText(res.body, 'Gagal menghapus lokasi.'), 'error');
    await loadLocations(locMeta?.current_page || 1);
  }

  /* ------------------------------ STATUS WAJAH ------------------------------ */

  const loadFace = useCallback(async (page = 1) => {
    const query = new URLSearchParams({ page: String(page), per_page: '10' });
    if (faceFilter) query.set('status', faceFilter);

    const res = await call(`/admin/face-status?${query}`);
    if (!res.ok) {
      if (res.status !== 0) show(errorText(res.body, 'Gagal memuat status wajah.'), 'error');
      return;
    }

    setFaceItems(Array.isArray(res.body.data) ? (res.body.data as AnyRecord[]) : []);
    setFaceMeta((res.body.meta as PagerMeta) || { current_page: page, last_page: 1, total: 0 });
  }, [call, faceFilter, show]);

  async function requestReenroll(employee: AnyRecord) {
    if (!window.confirm('Minta karyawan ini mendaftar ulang wajah?')) return;

    setReenrollBusyId(Number(employee.id));
    try {
      const res = await call(`/admin/face-status/${employee.id}/reenroll`, { method: 'POST' });
      if (res.ok) show(res.body.message || 'Permintaan pendaftaran ulang wajah berhasil dikirim.', 'ok');
      else if (res.status !== 0) show(errorText(res.body, 'Gagal meminta pendaftaran ulang.'), 'error');
      await loadFace(faceMeta?.current_page || 1);
    } finally {
      setReenrollBusyId(null);
    }
  }

  /* ------------------------------ REKAP ------------------------------ */

  function reportQuery(includePaging: boolean, page = 1): URLSearchParams {
    const query = new URLSearchParams();
    if (reportFrom) query.set('from', reportFrom);
    if (reportTo) query.set('to', reportTo);
    if (reportStatus) query.set('status', reportStatus);
    if (reportEmployee.trim()) query.set('employee_id', reportEmployee.trim());

    if (includePaging) {
      query.set('page', String(page));
      query.set('per_page', '10');
    }

    return query;
  }

  const loadReport = useCallback(async (page = 1) => {
    const query = new URLSearchParams();
    if (reportFrom) query.set('from', reportFrom);
    if (reportTo) query.set('to', reportTo);
    if (reportStatus) query.set('status', reportStatus);
    if (reportEmployee.trim()) query.set('employee_id', reportEmployee.trim());
    query.set('page', String(page));
    query.set('per_page', '10');

    const res = await call(`/admin/attendance/report?${query}`);
    if (!res.ok) {
      if (res.status !== 0) show(errorText(res.body, 'Gagal memuat rekap absensi.'), 'error');
      return;
    }

    setReportMeta((res.body.meta as PagerMeta) || { current_page: page, last_page: 1, total: 0 });
    setReportSummary((res.body.summary as AnyRecord) || {});
    setReportItems(Array.isArray(res.body.data) ? (res.body.data as AnyRecord[]) : []);
  }, [call, reportEmployee, reportFrom, reportStatus, reportTo, show]);

  async function exportCsv() {
    show('');
    setExporting(true);

    try {
      const response = await fetch(`${apiBase()}/admin/attendance/export?${reportQuery(false)}`, {
        headers: {
          Accept: 'text/csv, application/json',
          Authorization: `Bearer ${getToken()}`,
        },
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        show(errorText(body, `Gagal mengekspor data (HTTP ${response.status}).`), 'error');
        return;
      }

      const disposition = response.headers.get('content-disposition') || '';
      const match = /filename=([^;]+)/i.exec(disposition);
      const filename = match ? match[1].trim().replace(/^"|"$/g, '') : 'absensi.csv';

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      show('Ekspor CSV berhasil dibuat.', 'ok');
    } catch (error) {
      show(`Gagal mengekspor data: ${(error as Error).message}`, 'error');
    } finally {
      setExporting(false);
    }
  }

  /* ------------------------------ AUDIT LOG ------------------------------ */

  const loadAudit = useCallback(async (page = 1) => {
    const query = new URLSearchParams({ page: String(page), per_page: '10' });
    if (auditAction.trim()) query.set('action', auditAction.trim());
    if (auditEmployee.trim()) query.set('employee_id', auditEmployee.trim());

    const res = await call(`/admin/audit-logs?${query}`);
    if (!res.ok) {
      if (res.status !== 0) show(errorText(res.body, 'Gagal memuat audit log.'), 'error');
      return;
    }

    setAuditItems(Array.isArray(res.body.data) ? (res.body.data as AnyRecord[]) : []);
    setAuditMeta((res.body.meta as PagerMeta) || { current_page: page, last_page: 1, total: 0 });
  }, [auditAction, auditEmployee, call, show]);

  /* ------------------------------ ANOMALI ------------------------------ */

  async function submitAnomaly(event: FormEvent) {
    event.preventDefault();
    show('');

    const id = anomalyId.trim();
    const note = anomalyNote.trim();

    if (!id || !note) {
      show('ID anomali dan catatan penyelesaian wajib diisi.', 'warn');
      return;
    }

    setResolvingAnomaly(true);

    try {
      const res = await call(`/admin/anomalies/${encodeURIComponent(id)}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ resolution_note: note }),
      });

      if (!res.ok) {
        if (res.status !== 0) show(errorText(res.body, 'Gagal menyelesaikan anomali.'), 'error');
        return;
      }

      show(`${res.body.message || 'Anomali berhasil diselesaikan.'} Status: ${res.body.data?.status || 'resolved'}.`, 'ok');
      setAnomalyId('');
      setAnomalyNote('');
    } finally {
      setResolvingAnomaly(false);
    }
  }

  /* ------------------------------ PENGATURAN 2FA ------------------------------ */

  const load2faSettings = useCallback(async () => {
    const res = await call('/admin/2fa/settings');
    if (!res.ok) {
      if (res.status !== 0) show(errorText(res.body, 'Gagal memuat kebijakan 2FA.'), 'error');
      return;
    }

    const settings = (res.body.data as AnyRecord) || {};
    setTwoFactorMode(settings.mode || 'disabled');
    setTwoFactorMethod(settings.method || 'totp');
    setTwoFactorExpiry(String(settings.otp_expiry_seconds || 30));
  }, [call, show]);

  async function submit2faSettings(event: FormEvent) {
    event.preventDefault();
    show('');
    setSaving2fa(true);

    try {
      const res = await call('/admin/2fa/settings', {
        method: 'PUT',
        body: JSON.stringify({
          mode: twoFactorMode,
          method: twoFactorMethod,
          otp_expiry_seconds: Number(twoFactorExpiry),
        }),
      });

      if (!res.ok) {
        if (res.status !== 0) show(errorText(res.body, 'Gagal menyimpan kebijakan 2FA.'), 'error');
        return;
      }

      show(res.body.message || 'Kebijakan 2FA berhasil diperbarui.', 'ok');
      await load2faSettings();
    } finally {
      setSaving2fa(false);
    }
  }

  /* ------------------------------ TAB & INISIALISASI ------------------------------ */

  function switchTab(name: TabName) {
    setTab(name);

    if (loadedRef.current.has(name)) return;
    loadedRef.current.add(name);

    if (name === 'karyawan') void loadEmployees(1);
    else if (name === 'lokasi') void loadLocations(1);
    else if (name === 'wajah') void loadFace(1);
    else if (name === 'rekap') void loadReport(1);
    else if (name === 'audit') void loadAudit(1);
    else if (name === 'pengaturan') void load2faSettings();
  }

  useEffect(() => {
    if (!requireAuth()) return;

    (async () => {
      const cached = getEmployee();
      if (cached?.name) setSubtitle(`${cached.name} · Admin`);

      // Pastikan akun yang login benar-benar admin
      try {
        const { ok, body } = await api('/profile');
        if (!ok) return;

        if (body.data?.role !== 'admin') {
          window.location.replace('attendance.html');
          return;
        }

        setEmployee({ ...(cached || {}), ...body.data });
        setSubtitle(`${body.data.name} · Admin`);
      } catch {
        return;
      }

      setReady(true);
      // Panel awal (karyawan) sudah aktif, tidak perlu switchTab
      loadedRef.current.add('karyawan');
      void loadEmployees(1);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void loadEmployees(1);
    }
  }

  function handleLogout() {
    if (window.confirm('Yakin ingin keluar?')) void logout();
  }

  if (!ready) {
    return (
      <main className="app no-nav">
        <div className="empty">Memuat panel admin...</div>
      </main>
    );
  }

  return (
    <>
      <header className="topbar">
        <div>
          <h1>Panel Admin</h1>
          <div id="userSubtitle" className="subtitle">{subtitle}</div>
        </div>
        <div>
          <a href="attendance.html">Absensi</a>
          &nbsp;·&nbsp;
          <button id="logoutBtn" type="button" className="link-btn" onClick={handleLogout}>Keluar</button>
        </div>
      </header>

      <main className="app no-nav">
        <AlertBox alert={alert} />

        <nav className="tabs" aria-label="Menu admin">
          {TABS.map((item) => (
            <button
              key={item.name}
              type="button"
              className={`tab${tab === item.name ? ' is-active' : ''}`}
              data-tab={item.name}
              onClick={() => switchTab(item.name)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* ================= KARYAWAN ================= */}
        <section id="tab-karyawan" data-panel="karyawan" className={tab === 'karyawan' ? '' : 'hidden'}>
          <section className="card">
            <div className="field-row">
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="employeeSearch">Cari karyawan</label>
                <input
                  id="employeeSearch"
                  type="search"
                  placeholder="Nama, email, atau ID karyawan"
                  value={employeeSearch}
                  onChange={(event) => setEmployeeSearch(event.target.value)}
                  onKeyDown={onSearchKeyDown}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>&nbsp;</label>
                <div className="btn-row">
                  <button id="employeeSearchBtn" type="button" className="btn btn-outline" onClick={() => void loadEmployees(1)}>Cari</button>
                  <button id="showAddEmployee" type="button" className="btn btn-primary" onClick={() => openEmployeeForm()}>Tambah</button>
                </div>
              </div>
            </div>
          </section>

          <section id="employeeFormCard" ref={employeeFormRef} className={employeeFormOpen ? 'card' : 'card hidden'}>
            <h2 id="employeeFormTitle">{empForm.id ? 'Edit Karyawan' : 'Tambah Karyawan'}</h2>
            <form id="employeeForm" noValidate onSubmit={submitEmployee}>
              <div className="field">
                <label htmlFor="employeeId">ID karyawan</label>
                <input
                  id="employeeId"
                  type="text"
                  required
                  placeholder="mis. EMP001"
                  disabled={Boolean(empForm.id)}
                  value={empForm.employee_id}
                  onChange={(event) => setEmpForm({ ...empForm, employee_id: event.target.value })}
                />
                <p id="employeeIdHelp" className={empForm.id ? 'help hidden' : 'help'}>ID karyawan tidak dapat diubah setelah dibuat.</p>
              </div>
              <div className="field">
                <label htmlFor="employeeName">Nama</label>
                <input
                  id="employeeName"
                  type="text"
                  required
                  value={empForm.name}
                  onChange={(event) => setEmpForm({ ...empForm, name: event.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="employeeEmail">Email</label>
                <input
                  id="employeeEmail"
                  type="email"
                  required
                  value={empForm.email}
                  onChange={(event) => setEmpForm({ ...empForm, email: event.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="employeePhone">Nomor ponsel</label>
                <input
                  id="employeePhone"
                  type="tel"
                  placeholder="08xxxxxxxxxx"
                  value={empForm.phone}
                  onChange={(event) => setEmpForm({ ...empForm, phone: event.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="employeeRole">Role</label>
                <select
                  id="employeeRole"
                  value={empForm.role}
                  onChange={(event) => setEmpForm({ ...empForm, role: event.target.value })}
                >
                  <option value="employee">Karyawan</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              {!empForm.id && (
                <>
                  <div id="employeePasswordField" className="field">
                    <label htmlFor="employeePassword">Kata sandi (opsional)</label>
                    <input
                      id="employeePassword"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Kosongkan untuk kirim undangan email"
                      value={empForm.password}
                      onChange={(event) => setEmpForm({ ...empForm, password: event.target.value })}
                    />
                    <p className="help">Jika diisi, akun langsung aktif tanpa email undangan. Minimal 8 karakter, huruf + angka.</p>
                  </div>
                  <div id="employeePasswordConfirmField" className="field">
                    <label htmlFor="employeePasswordConfirm">Konfirmasi kata sandi</label>
                    <input
                      id="employeePasswordConfirm"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Ulangi kata sandi"
                      value={empForm.passwordConfirm}
                      onChange={(event) => setEmpForm({ ...empForm, passwordConfirm: event.target.value })}
                    />
                  </div>
                </>
              )}
              {empForm.id && (
                <div id="employeeActiveField" className="field">
                  <label htmlFor="employeeActive">Status akun</label>
                  <select
                    id="employeeActive"
                    value={empForm.active}
                    onChange={(event) => setEmpForm({ ...empForm, active: event.target.value })}
                  >
                    <option value="1">Aktif</option>
                    <option value="0">Nonaktif</option>
                  </select>
                </div>
              )}
              <div className="btn-row">
                <button id="employeeSubmit" type="submit" className="btn btn-primary" disabled={savingEmployee}>
                  {savingEmployee ? 'Menyimpan...' : 'Simpan'}
                </button>
                <button id="employeeCancel" type="button" className="btn btn-ghost" onClick={() => setEmployeeFormOpen(false)}>Batal</button>
              </div>
            </form>
          </section>

          <div id="employeeList" className="list">
            {employees.length === 0 && <div className="empty">Tidak ada karyawan.</div>}
            {employees.map((e) => (
              <article key={String(e.id)} className="list-item">
                <div className="list-item-head">
                  <span className="list-item-title">{e.name}</span>
                  <span className="badge" data-tone={e.is_active ? 'ok' : 'danger'}>{e.is_active ? 'Aktif' : 'Nonaktif'}</span>
                </div>
                <div className="meta">
                  {e.employee_id} · {e.email}{e.phone ? ` · ${e.phone}` : ''}<br />
                  Role: {e.role === 'admin' ? 'Admin' : 'Karyawan'}
                  {e.two_factor_active ? ' · 2FA aktif' : ''}
                  {e.invitation_pending ? ' · Undangan menunggu aktivasi' : ''}
                  {e.face_registered ? ' · Wajah terdaftar' : ' · Wajah belum terdaftar'}
                </div>
                <div className="item-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleEmployeeAction('edit', e)}>Edit</button>
                  {e.invitation_pending && (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleEmployeeAction('resend', e)}>Kirim Ulang Undangan</button>
                  )}
                  {e.two_factor_active && (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleEmployeeAction('reset2fa', e)}>Reset 2FA</button>
                  )}
                  {e.is_active && (
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleEmployeeAction('deactivate', e)}>Nonaktifkan</button>
                  )}
                </div>
              </article>
            ))}
          </div>
          <Pager
            meta={empMeta}
            onPrev={() => void loadEmployees((empMeta?.current_page || 1) - 1)}
            onNext={() => void loadEmployees((empMeta?.current_page || 1) + 1)}
          />
        </section>

        {/* ================= LOKASI ================= */}
        <section id="tab-lokasi" data-panel="lokasi" className={tab === 'lokasi' ? '' : 'hidden'}>
          <section className="card">
            <div className="btn-row">
              <button id="showAddLocation" type="button" className="btn btn-primary" onClick={() => openLocationForm()}>Tambah Lokasi</button>
            </div>
          </section>

          <section id="locationFormCard" ref={locationFormRef} className={locationFormOpen ? 'card' : 'card hidden'}>
            <h2 id="locationFormTitle">{locForm.id ? 'Edit Lokasi' : 'Tambah Lokasi'}</h2>
            <form id="locationForm" noValidate onSubmit={submitLocation}>
              <div className="field">
                <label htmlFor="locationName">Nama lokasi</label>
                <input
                  id="locationName"
                  type="text"
                  required
                  placeholder="mis. Kantor Pusat"
                  value={locForm.name}
                  onChange={(event) => setLocForm({ ...locForm, name: event.target.value })}
                />
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="locationLat">Latitude</label>
                  <input
                    id="locationLat"
                    type="number"
                    step="0.0000001"
                    required
                    placeholder="-6.2088"
                    value={locForm.latitude}
                    onChange={(event) => setLocForm({ ...locForm, latitude: event.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="locationLng">Longitude</label>
                  <input
                    id="locationLng"
                    type="number"
                    step="0.0000001"
                    required
                    placeholder="106.8456"
                    value={locForm.longitude}
                    onChange={(event) => setLocForm({ ...locForm, longitude: event.target.value })}
                  />
                </div>
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="locationRadius">Radius (meter)</label>
                  <input
                    id="locationRadius"
                    type="number"
                    min="1"
                    step="1"
                    required
                    placeholder="100"
                    value={locForm.radius_m}
                    onChange={(event) => setLocForm({ ...locForm, radius_m: event.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="locationStatus">Status</label>
                  <select
                    id="locationStatus"
                    value={locForm.status}
                    onChange={(event) => setLocForm({ ...locForm, status: event.target.value })}
                  >
                    <option value="active">Aktif</option>
                    <option value="inactive">Nonaktif</option>
                  </select>
                </div>
              </div>
              <div className="btn-row">
                <button id="locationSubmit" type="submit" className="btn btn-primary" disabled={savingLocation}>
                  {savingLocation ? 'Menyimpan...' : 'Simpan'}
                </button>
                <button id="locationCancel" type="button" className="btn btn-ghost" onClick={() => setLocationFormOpen(false)}>Batal</button>
              </div>
            </form>
          </section>

          <div id="locationList" className="list">
            {locations.length === 0 && <div className="empty">Belum ada lokasi.</div>}
            {locations.map((loc) => (
              <article key={String(loc.id)} className="list-item">
                <div className="list-item-head">
                  <span className="list-item-title">{loc.name}</span>
                  <span className="badge" data-tone={loc.status === 'active' ? 'ok' : 'danger'}>
                    {loc.status === 'active' ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>
                <div className="meta">
                  Latitude: {loc.latitude} · Longitude: {loc.longitude}<br />
                  Radius: {loc.radius_m} m
                </div>
                <div className="item-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => openLocationForm(loc)}>Edit</button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => void deleteLocation(loc)}>Hapus</button>
                </div>
              </article>
            ))}
          </div>
          <Pager
            meta={locMeta}
            onPrev={() => void loadLocations((locMeta?.current_page || 1) - 1)}
            onNext={() => void loadLocations((locMeta?.current_page || 1) + 1)}
          />
        </section>

        {/* ================= STATUS WAJAH ================= */}
        <section id="tab-wajah" data-panel="wajah" className={tab === 'wajah' ? '' : 'hidden'}>
          <section className="card">
            <div className="field-row">
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="faceStatusFilter">Filter status pendaftaran</label>
                <select id="faceStatusFilter" value={faceFilter} onChange={(event) => setFaceFilter(event.target.value)}>
                  <option value="">Semua</option>
                  <option value="registered">Sudah terdaftar</option>
                  <option value="not_registered">Belum terdaftar</option>
                </select>
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>&nbsp;</label>
                <button id="faceFilterBtn" type="button" className="btn btn-outline btn-block" onClick={() => void loadFace(1)}>Tampilkan</button>
              </div>
            </div>
          </section>

          <div id="faceList" className="list">
            {faceItems.length === 0 && <div className="empty">Tidak ada data karyawan.</div>}
            {faceItems.map((e) => (
              <article key={String(e.id)} className="list-item">
                <div className="list-item-head">
                  <span className="list-item-title">{e.name}</span>
                  <span className="badge" data-tone={e.face_registered ? 'ok' : 'danger'}>
                    {e.face_registered ? 'Terdaftar' : 'Belum terdaftar'}
                  </span>
                </div>
                <div className="meta">
                  {e.employee_id} · {e.email}<br />
                  {e.face_registered
                    ? `Terdaftar: ${formatDateTime(e.face_enrolled_at)} · Model: ${e.face_model_version || '-'}`
                    : 'Karyawan belum mendaftarkan wajah.'}
                  {e.reenroll_required && (
                    <><br /><span className="badge" data-tone="warn">Diminta daftar ulang</span></>
                  )}
                </div>
                {e.face_registered && (
                  <div className="item-actions">
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={reenrollBusyId === Number(e.id)}
                      onClick={() => void requestReenroll(e)}
                    >
                      Minta Daftar Ulang
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
          <Pager
            meta={faceMeta}
            onPrev={() => void loadFace((faceMeta?.current_page || 1) - 1)}
            onNext={() => void loadFace((faceMeta?.current_page || 1) + 1)}
          />
        </section>

        {/* ================= REKAP ================= */}
        <section id="tab-rekap" data-panel="rekap" className={tab === 'rekap' ? '' : 'hidden'}>
          <section className="card">
            <h2>Filter Rekap</h2>
            <form id="reportFilter" noValidate onSubmit={(event) => { event.preventDefault(); void loadReport(1); }}>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="reportFrom">Dari tanggal</label>
                  <input id="reportFrom" type="date" value={reportFrom} onChange={(event) => setReportFrom(event.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="reportTo">Sampai tanggal</label>
                  <input id="reportTo" type="date" value={reportTo} onChange={(event) => setReportTo(event.target.value)} />
                </div>
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="reportStatus">Status</label>
                  <select id="reportStatus" value={reportStatus} onChange={(event) => setReportStatus(event.target.value)}>
                    <option value="">Semua</option>
                    <option value="normal">Normal</option>
                    <option value="late">Terlambat</option>
                    <option value="absent">Tidak Hadir</option>
                    <option value="leave">Cuti</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="reportEmployee">ID karyawan (opsional)</label>
                  <input
                    id="reportEmployee"
                    type="text"
                    placeholder="mis. EMP001"
                    value={reportEmployee}
                    onChange={(event) => setReportEmployee(event.target.value)}
                  />
                </div>
              </div>
              <div className="btn-row">
                <button id="reportSubmit" type="submit" className="btn btn-primary">Tampilkan</button>
                <button id="exportCsv" type="button" className="btn btn-outline" disabled={exporting} onClick={() => void exportCsv()}>Ekspor CSV</button>
              </div>
              <p className="help">Tanpa tanggal: menampilkan awal bulan berjalan sampai hari ini.</p>
            </form>
          </section>

          <section className="card">
            <h2>Ringkasan</h2>
            <div id="reportSummary" className="summary-grid">
              {[
                ['Total', reportSummary?.total ?? 0],
                ['Normal', reportSummary?.normal ?? 0],
                ['Terlambat', reportSummary?.late ?? 0],
                ['Tidak Hadir', reportSummary?.absent ?? 0],
                ['Cuti', reportSummary?.leave ?? 0],
              ].map(([label, value]) => (
                <div key={String(label)} className="summary-box">
                  <div className="num">{String(value)}</div>
                  <div className="lbl">{String(label)}</div>
                </div>
              ))}
            </div>
            <div id="reportTable" className="table-wrap">
              {reportItems.length === 0 ? (
                <div className="empty">Tidak ada data absensi pada filter ini.</div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Tanggal</th><th>ID</th><th>Nama</th><th>Check-in</th><th>Check-out</th>
                      <th>Jarak (m)</th><th>Kemiripan</th><th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportItems.map((r, index) => (
                      <tr key={`${r.id ?? index}-${r.employee_id ?? index}-${r.date ?? index}`}>
                        <td>{formatDate(r.date)}</td>
                        <td>{r.employee_id}</td>
                        <td>{r.employee_name || '-'}</td>
                        <td>{formatTime(r.check_in_time)}</td>
                        <td>{formatTime(r.check_out_time)}</td>
                        <td>{r.check_in_distance_m ?? '-'}</td>
                        <td>{r.check_in_face_similarity ?? '-'}</td>
                        <td>
                          <span className="badge" data-tone={STATUS_TONE[r.status] || ''}>
                            {STATUS_LABEL[r.status] || r.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <Pager
              meta={reportMeta}
              onPrev={() => void loadReport((reportMeta?.current_page || 1) - 1)}
              onNext={() => void loadReport((reportMeta?.current_page || 1) + 1)}
            />
          </section>
        </section>

        {/* ================= ANOMALI ================= */}
        <section id="tab-anomali" data-panel="anomali" className={tab === 'anomali' ? '' : 'hidden'}>
          <section className="card">
            <h2>Tangani Anomali</h2>
            <p className="card-desc">
              Masukkan ID anomali dari tabel anomali absensi, lalu tulis catatan penyelesaian
              (mis. kompensasi atau pembatalan).
            </p>
            <form id="anomalyForm" noValidate onSubmit={submitAnomaly}>
              <div className="field">
                <label htmlFor="anomalyId">ID anomali</label>
                <input
                  id="anomalyId"
                  type="number"
                  min="1"
                  step="1"
                  required
                  placeholder="1"
                  value={anomalyId}
                  onChange={(event) => setAnomalyId(event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="anomalyNote">Catatan penyelesaian</label>
                <textarea
                  id="anomalyNote"
                  rows={3}
                  maxLength={1000}
                  required
                  placeholder="mis. Kompensasi: check-out diisi sesuai keterangan atasan."
                  value={anomalyNote}
                  onChange={(event) => setAnomalyNote(event.target.value)}
                />
              </div>
              <button id="resolveAnomalyBtn" type="submit" className="btn btn-primary btn-block" disabled={resolvingAnomaly}>
                {resolvingAnomaly ? 'Memproses...' : 'Selesaikan Anomali'}
              </button>
            </form>
          </section>
        </section>

        {/* ================= AUDIT LOG ================= */}
        <section id="tab-audit" data-panel="audit" className={tab === 'audit' ? '' : 'hidden'}>
          <section className="card">
            <div className="field-row">
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="auditAction">Aksi</label>
                <input
                  id="auditAction"
                  type="text"
                  placeholder="mis. attendance.clock_in"
                  value={auditAction}
                  onChange={(event) => setAuditAction(event.target.value)}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="auditEmployee">ID karyawan pelaku</label>
                <input
                  id="auditEmployee"
                  type="text"
                  placeholder="mis. EMP001"
                  value={auditEmployee}
                  onChange={(event) => setAuditEmployee(event.target.value)}
                />
              </div>
            </div>
            <button id="auditFilterBtn" type="button" className="btn btn-outline btn-block mt-12" onClick={() => void loadAudit(1)}>Tampilkan</button>
          </section>

          <div id="auditList" className="list">
            {auditItems.length === 0 && <div className="empty">Tidak ada audit log.</div>}
            {auditItems.map((log, index) => (
              <article key={`${log.id ?? index}`} className="list-item">
                <div className="list-item-head">
                  <span className="list-item-title">{log.action}</span>
                  <span className="muted">{formatDateTime(log.created_at)}</span>
                </div>
                <div className="meta">
                  Pelaku: {log.employee_id || '-'}<br />
                  Target: {log.target || '-'}<br />
                  IP: {log.ip_address || '-'}
                  {log.metadata && (
                    <><br />Detail: <code style={{ wordBreak: 'break-all' }}>{JSON.stringify(log.metadata)}</code></>
                  )}
                </div>
              </article>
            ))}
          </div>
          <Pager
            meta={auditMeta}
            onPrev={() => void loadAudit((auditMeta?.current_page || 1) - 1)}
            onNext={() => void loadAudit((auditMeta?.current_page || 1) + 1)}
          />
        </section>

        {/* ================= PENGATURAN 2FA ================= */}
        <section id="tab-pengaturan" data-panel="pengaturan" className={tab === 'pengaturan' ? '' : 'hidden'}>
          <section className="card">
            <h2>Kebijakan 2FA</h2>
            <p className="card-desc">
              Metode SMS belum didukung karena gateway SMS belum dikonfigurasi; gunakan TOTP.
            </p>
            <form id="twoFactorSettingsForm" noValidate onSubmit={submit2faSettings}>
              <div className="field">
                <label htmlFor="twoFactorMode">Mode 2FA</label>
                <select id="twoFactorMode" value={twoFactorMode} onChange={(event) => setTwoFactorMode(event.target.value)}>
                  <option value="disabled">Nonaktif</option>
                  <option value="optional">Opsional (pengguna dapat mengaktifkan sendiri)</option>
                  <option value="required_admin">Wajib untuk admin</option>
                  <option value="required_all">Wajib untuk semua</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="twoFactorMethod">Metode</label>
                <select id="twoFactorMethod" value={twoFactorMethod} onChange={(event) => setTwoFactorMethod(event.target.value)}>
                  <option value="totp">TOTP (authenticator app)</option>
                  <option value="sms">SMS OTP (belum tersedia)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="twoFactorExpiry">Masa berlaku OTP (detik)</label>
                <input
                  id="twoFactorExpiry"
                  type="number"
                  min="10"
                  max="900"
                  step="1"
                  required
                  value={twoFactorExpiry}
                  onChange={(event) => setTwoFactorExpiry(event.target.value)}
                />
              </div>
              <button id="save2faSettings" type="submit" className="btn btn-primary btn-block" disabled={saving2fa}>
                {saving2fa ? 'Menyimpan...' : 'Simpan Kebijakan'}
              </button>
            </form>
          </section>
        </section>
      </main>
    </>
  );
}
