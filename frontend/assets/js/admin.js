/**
 * Panel admin (PRD 4.2): karyawan, lokasi, status wajah, rekap + ekspor CSV,
 * anomali, audit log, dan kebijakan 2FA.
 */
import {
  api,
  apiBase,
  errorText,
  escapeHtml,
  formatDate,
  formatDateTime,
  formatTime,
  getEmployee,
  getToken,
  logout,
  requireAuth,
  setEmployee,
  showAlert,
} from './common.js';

const $ = (id) => document.getElementById(id);

const state = {
  employees: { page: 1, lastPage: 1, items: [] },
  locations: { page: 1, lastPage: 1, items: [] },
  face: { page: 1, lastPage: 1, items: [] },
  report: { page: 1, lastPage: 1 },
  audit: { page: 1, lastPage: 1 },
  loaded: new Set(),
};

const STATUS_LABEL = { normal: 'Normal', late: 'Terlambat', absent: 'Tidak Hadir', leave: 'Cuti' };
const STATUS_TONE = { normal: 'ok', late: 'warn', absent: 'danger', leave: 'info' };

function alertPage(message, type = 'info') {
  showAlert($('pageAlert'), message, type);
}

async function call(path, options) {
  try {
    return await api(path, options);
  } catch (error) {
    alertPage(error.message, 'error');
    return { ok: false, status: 0, body: {} };
  }
}

function updatePager(prevId, nextId, infoId, meta) {
  const page = meta?.current_page || 1;
  const last = meta?.last_page || 1;
  const total = meta?.total ?? 0;

  $(infoId).textContent = `Halaman ${page} dari ${last} · ${total} data`;
  $(prevId).disabled = page <= 1;
  $(nextId).disabled = page >= last;
}

/* ------------------------------ KARYAWAN ------------------------------ */

function renderEmployees() {
  const items = state.employees.items;

  if (items.length === 0) {
    $('employeeList').innerHTML = '<div class="empty">Tidak ada karyawan.</div>';
    return;
  }

  $('employeeList').innerHTML = items.map((e, index) => `
    <article class="list-item">
      <div class="list-item-head">
        <span class="list-item-title">${escapeHtml(e.name)}</span>
        <span class="badge" data-tone="${e.is_active ? 'ok' : 'danger'}">${e.is_active ? 'Aktif' : 'Nonaktif'}</span>
      </div>
      <div class="meta">
        ${escapeHtml(e.employee_id)} · ${escapeHtml(e.email)}${e.phone ? ` · ${escapeHtml(e.phone)}` : ''}<br>
        Role: ${e.role === 'admin' ? 'Admin' : 'Karyawan'}${e.two_factor_active ? ' · 2FA aktif' : ''}${e.invitation_pending ? ' · Undangan menunggu aktivasi' : ''}${e.face_registered ? ' · Wajah terdaftar' : ' · Wajah belum terdaftar'}
      </div>
      <div class="item-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-action="edit" data-index="${index}">Edit</button>
        ${e.invitation_pending ? `<button type="button" class="btn btn-outline btn-sm" data-action="resend" data-index="${index}">Kirim Ulang Undangan</button>` : ''}
        ${e.two_factor_active ? `<button type="button" class="btn btn-outline btn-sm" data-action="reset2fa" data-index="${index}">Reset 2FA</button>` : ''}
        ${e.is_active ? `<button type="button" class="btn btn-danger btn-sm" data-action="deactivate" data-index="${index}">Nonaktifkan</button>` : ''}
      </div>
    </article>
  `).join('');
}

async function loadEmployees(page = 1) {
  const query = new URLSearchParams({ page: String(page), per_page: '10' });
  const search = $('employeeSearch').value.trim();
  if (search) query.set('search', search);

  const res = await call(`/admin/employees?${query}`);
  if (!res.ok) {
    if (res.status !== 0) alertPage(errorText(res.body, 'Gagal memuat karyawan.'), 'error');
    return;
  }

  state.employees.page = res.body.meta?.current_page || page;
  state.employees.items = res.body.data || [];
  state.employees.lastPage = res.body.meta?.last_page || 1;

  renderEmployees();
  updatePager('empPrev', 'empNext', 'empPageInfo', res.body.meta);
}

function openEmployeeForm(employee = null) {
  $('employeeForm').reset();
  const editing = Boolean(employee);

  $('employeePk').value = editing ? employee.id : '';
  $('employeeId').value = editing ? employee.employee_id : '';
  $('employeeId').disabled = editing;
  $('employeeIdHelp').classList.toggle('hidden', editing);
  $('employeeName').value = editing ? employee.name || '' : '';
  $('employeeEmail').value = editing ? employee.email || '' : '';
  $('employeePhone').value = editing ? employee.phone || '' : '';
  $('employeeRole').value = editing ? employee.role : 'employee';
  $('employeePasswordField').classList.toggle('hidden', editing);
  $('employeePasswordConfirmField').classList.toggle('hidden', editing);
  $('employeePassword').value = '';
  $('employeePasswordConfirm').value = '';
  $('employeeActiveField').classList.toggle('hidden', !editing);
  $('employeeActive').value = editing && employee.is_active ? '1' : '0';
  $('employeeFormTitle').textContent = editing ? 'Edit Karyawan' : 'Tambah Karyawan';

  $('employeeFormCard').classList.remove('hidden');
  $('employeeFormCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function submitEmployee(event) {
  event.preventDefault();
  alertPage('');

  const id = $('employeePk').value;
  const payload = {
    name: $('employeeName').value.trim(),
    email: $('employeeEmail').value.trim(),
    phone: $('employeePhone').value.trim() || null,
    role: $('employeeRole').value,
  };

  const submit = $('employeeSubmit');
  submit.disabled = true;
  submit.textContent = 'Menyimpan...';

  try {
    let res;

    if (id) {
      payload.is_active = $('employeeActive').value === '1';
      res = await call(`/admin/employees/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      payload.employee_id = $('employeeId').value.trim();
      const password = $('employeePassword').value;
      if (password) {
        payload.password = password;
        payload.password_confirmation = $('employeePasswordConfirm').value;
      }
      res = await call('/admin/employees', { method: 'POST', body: JSON.stringify(payload) });
    }

    if (!res.ok) {
      if (res.status !== 0) alertPage(errorText(res.body, 'Gagal menyimpan karyawan.'), 'error');
      return;
    }

    alertPage(res.body.message || 'Data karyawan berhasil disimpan.', 'ok');
    $('employeeFormCard').classList.add('hidden');
    await loadEmployees(id ? state.employees.page : 1);
  } finally {
    submit.disabled = false;
    submit.textContent = 'Simpan';
  }
}

async function handleEmployeeAction(button) {
  const employee = state.employees.items[Number(button.dataset.index)];
  if (!employee) return;

  const action = button.dataset.action;

  if (action === 'edit') {
    openEmployeeForm(employee);
    return;
  }

  button.disabled = true;

  try {
    if (action === 'resend') {
      const res = await call(`/admin/employees/${employee.id}/resend-invitation`, { method: 'POST' });
      if (res.ok) alertPage(res.body.message || 'Undangan aktivasi berhasil dikirim ulang.', 'ok');
      else if (res.status !== 0) alertPage(errorText(res.body, 'Gagal mengirim ulang undangan.'), 'error');
      await loadEmployees(state.employees.page);
    }

    if (action === 'reset2fa') {
      if (!window.confirm(`Reset 2FA untuk ${employee.name}? Karyawan dapat mengaktifkannya lagi saat login berikutnya.`)) {
        button.disabled = false;
        return;
      }

      const res = await call(`/admin/2fa/reset/${encodeURIComponent(employee.employee_id)}`, { method: 'POST' });
      if (res.ok) alertPage(res.body.message || '2FA karyawan berhasil direset.', 'ok');
      else if (res.status !== 0) alertPage(errorText(res.body, 'Gagal mereset 2FA.'), 'error');
      await loadEmployees(state.employees.page);
    }

    if (action === 'deactivate') {
      if (!window.confirm(`Nonaktifkan akun ${employee.name}? Semua sesi aktif akan diakhiri.`)) {
        button.disabled = false;
        return;
      }

      const res = await call(`/admin/employees/${employee.id}`, { method: 'DELETE' });
      if (res.ok) alertPage(res.body.message || 'Karyawan berhasil dinonaktifkan.', 'ok');
      else if (res.status !== 0) alertPage(errorText(res.body, 'Gagal menonaktifkan karyawan.'), 'error');
      await loadEmployees(state.employees.page);
    }
  } finally {
    button.disabled = false;
  }
}

/* ------------------------------ LOKASI ------------------------------ */

function renderLocations() {
  const items = state.locations.items;

  if (items.length === 0) {
    $('locationList').innerHTML = '<div class="empty">Belum ada lokasi.</div>';
    return;
  }

  $('locationList').innerHTML = items.map((loc, index) => `
    <article class="list-item">
      <div class="list-item-head">
        <span class="list-item-title">${escapeHtml(loc.name)}</span>
        <span class="badge" data-tone="${loc.status === 'active' ? 'ok' : 'danger'}">${loc.status === 'active' ? 'Aktif' : 'Nonaktif'}</span>
      </div>
      <div class="meta">
        Latitude: ${escapeHtml(loc.latitude)} · Longitude: ${escapeHtml(loc.longitude)}<br>
        Radius: ${escapeHtml(loc.radius_m)} m
      </div>
      <div class="item-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-action="edit" data-index="${index}">Edit</button>
        <button type="button" class="btn btn-danger btn-sm" data-action="delete" data-index="${index}">Hapus</button>
      </div>
    </article>
  `).join('');
}

async function loadLocations(page = 1) {
  const res = await call(`/admin/locations?page=${page}&per_page=10`);
  if (!res.ok) {
    if (res.status !== 0) alertPage(errorText(res.body, 'Gagal memuat lokasi.'), 'error');
    return;
  }

  state.locations.page = res.body.meta?.current_page || page;
  state.locations.items = res.body.data || [];
  state.locations.lastPage = res.body.meta?.last_page || 1;

  renderLocations();
  updatePager('locPrev', 'locNext', 'locPageInfo', res.body.meta);
}

function openLocationForm(location = null) {
  $('locationForm').reset();
  const editing = Boolean(location);

  $('locationPk').value = editing ? location.id : '';
  $('locationName').value = editing ? location.name || '' : '';
  $('locationLat').value = editing ? location.latitude : '';
  $('locationLng').value = editing ? location.longitude : '';
  $('locationRadius').value = editing ? location.radius_m : '';
  $('locationStatus').value = editing ? location.status : 'active';
  $('locationFormTitle').textContent = editing ? 'Edit Lokasi' : 'Tambah Lokasi';

  $('locationFormCard').classList.remove('hidden');
  $('locationFormCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function submitLocation(event) {
  event.preventDefault();
  alertPage('');

  const id = $('locationPk').value;
  const payload = {
    name: $('locationName').value.trim(),
    latitude: Number($('locationLat').value),
    longitude: Number($('locationLng').value),
    radius_m: Number($('locationRadius').value),
    status: $('locationStatus').value,
  };

  const submit = $('locationSubmit');
  submit.disabled = true;
  submit.textContent = 'Menyimpan...';

  try {
    const res = id
      ? await call(`/admin/locations/${id}`, { method: 'PUT', body: JSON.stringify(payload) })
      : await call('/admin/locations', { method: 'POST', body: JSON.stringify(payload) });

    if (!res.ok) {
      if (res.status !== 0) alertPage(errorText(res.body, 'Gagal menyimpan lokasi.'), 'error');
      return;
    }

    alertPage(res.body.message || 'Lokasi berhasil disimpan.', 'ok');
    $('locationFormCard').classList.add('hidden');
    await loadLocations(id ? state.locations.page : 1);
  } finally {
    submit.disabled = false;
    submit.textContent = 'Simpan';
  }
}

async function handleLocationAction(button) {
  const location = state.locations.items[Number(button.dataset.index)];
  if (!location) return;

  if (button.dataset.action === 'edit') {
    openLocationForm(location);
    return;
  }

  if (!window.confirm(`Hapus lokasi "${location.name}"?`)) return;

  button.disabled = true;
  try {
    const res = await call(`/admin/locations/${location.id}`, { method: 'DELETE' });
    if (res.ok) alertPage(res.body.message || 'Lokasi berhasil dihapus.', 'ok');
    else if (res.status !== 0) alertPage(errorText(res.body, 'Gagal menghapus lokasi.'), 'error');
    await loadLocations(state.locations.page);
  } finally {
    button.disabled = false;
  }
}

/* ------------------------------ STATUS WAJAH ------------------------------ */

function renderFaceList() {
  const items = state.face.items;

  if (items.length === 0) {
    $('faceList').innerHTML = '<div class="empty">Tidak ada data karyawan.</div>';
    return;
  }

  $('faceList').innerHTML = items.map((e) => `
    <article class="list-item">
      <div class="list-item-head">
        <span class="list-item-title">${escapeHtml(e.name)}</span>
        <span class="badge" data-tone="${e.face_registered ? 'ok' : 'danger'}">${e.face_registered ? 'Terdaftar' : 'Belum terdaftar'}</span>
      </div>
      <div class="meta">
        ${escapeHtml(e.employee_id)} · ${escapeHtml(e.email)}<br>
        ${e.face_registered
          ? `Terdaftar: ${escapeHtml(formatDateTime(e.face_enrolled_at))} · Model: ${escapeHtml(e.face_model_version || '-')}`
          : 'Karyawan belum mendaftarkan wajah.'}
        ${e.reenroll_required ? '<br><span class="badge" data-tone="warn">Diminta daftar ulang</span>' : ''}
      </div>
      ${e.face_registered ? `
        <div class="item-actions">
          <button type="button" class="btn btn-outline btn-sm" data-reenroll="${e.id}">Minta Daftar Ulang</button>
        </div>` : ''}
    </article>
  `).join('');
}

async function loadFace(page = 1) {
  const query = new URLSearchParams({ page: String(page), per_page: '10' });
  const status = $('faceStatusFilter').value;
  if (status) query.set('status', status);

  const res = await call(`/admin/face-status?${query}`);
  if (!res.ok) {
    if (res.status !== 0) alertPage(errorText(res.body, 'Gagal memuat status wajah.'), 'error');
    return;
  }

  state.face.page = res.body.meta?.current_page || page;
  state.face.items = res.body.data || [];
  state.face.lastPage = res.body.meta?.last_page || 1;

  renderFaceList();
  updatePager('facePrev', 'faceNext', 'facePageInfo', res.body.meta);
}

async function requestReenroll(button) {
  if (!window.confirm('Minta karyawan ini mendaftar ulang wajah?')) return;

  button.disabled = true;
  try {
    const res = await call(`/admin/face-status/${button.dataset.reenroll}/reenroll`, { method: 'POST' });
    if (res.ok) alertPage(res.body.message || 'Permintaan pendaftaran ulang wajah berhasil dikirim.', 'ok');
    else if (res.status !== 0) alertPage(errorText(res.body, 'Gagal meminta pendaftaran ulang.'), 'error');
    await loadFace(state.face.page);
  } finally {
    button.disabled = false;
  }
}

/* ------------------------------ REKAP ------------------------------ */

function reportQuery(includePaging, page = 1) {
  const query = new URLSearchParams();
  const from = $('reportFrom').value;
  const to = $('reportTo').value;
  const status = $('reportStatus').value;
  const employeeId = $('reportEmployee').value.trim();

  if (from) query.set('from', from);
  if (to) query.set('to', to);
  if (status) query.set('status', status);
  if (employeeId) query.set('employee_id', employeeId);

  if (includePaging) {
    query.set('page', String(page));
    query.set('per_page', '10');
  }

  return query;
}

function renderReport(summary, items) {
  const boxes = [
    ['Total', summary?.total ?? 0],
    ['Normal', summary?.normal ?? 0],
    ['Terlambat', summary?.late ?? 0],
    ['Tidak Hadir', summary?.absent ?? 0],
    ['Cuti', summary?.leave ?? 0],
  ];

  $('reportSummary').innerHTML = boxes.map(([label, value]) => `
    <div class="summary-box">
      <div class="num">${escapeHtml(value)}</div>
      <div class="lbl">${escapeHtml(label)}</div>
    </div>
  `).join('');

  if (items.length === 0) {
    $('reportTable').innerHTML = '<div class="empty">Tidak ada data absensi pada filter ini.</div>';
    return;
  }

  $('reportTable').innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Tanggal</th><th>ID</th><th>Nama</th><th>Check-in</th><th>Check-out</th>
          <th>Jarak (m)</th><th>Kemiripan</th><th>Status</th>
        </tr>
      </thead>
      <tbody>
        ${items.map((r) => `
          <tr>
            <td>${escapeHtml(formatDate(r.date))}</td>
            <td>${escapeHtml(r.employee_id)}</td>
            <td>${escapeHtml(r.employee_name || '-')}</td>
            <td>${escapeHtml(formatTime(r.check_in_time))}</td>
            <td>${escapeHtml(formatTime(r.check_out_time))}</td>
            <td>${escapeHtml(r.check_in_distance_m ?? '-')}</td>
            <td>${escapeHtml(r.check_in_face_similarity ?? '-')}</td>
            <td><span class="badge" data-tone="${STATUS_TONE[r.status] || ''}">${escapeHtml(STATUS_LABEL[r.status] || r.status)}</span></td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

async function loadReport(page = 1) {
  const res = await call(`/admin/attendance/report?${reportQuery(true, page)}`);
  if (!res.ok) {
    if (res.status !== 0) alertPage(errorText(res.body, 'Gagal memuat rekap absensi.'), 'error');
    return;
  }

  state.report.page = res.body.meta?.current_page || page;
  state.report.lastPage = res.body.meta?.last_page || 1;

  renderReport(res.body.summary, res.body.data || []);
  updatePager('repPrev', 'repNext', 'repPageInfo', res.body.meta);
}

async function exportCsv() {
  alertPage('');
  const button = $('exportCsv');
  button.disabled = true;

  try {
    const response = await fetch(`${apiBase()}/admin/attendance/export?${reportQuery(false)}`, {
      headers: {
        Accept: 'text/csv, application/json',
        Authorization: `Bearer ${getToken()}`,
      },
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      alertPage(errorText(body, `Gagal mengekspor data (HTTP ${response.status}).`), 'error');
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

    alertPage('Ekspor CSV berhasil dibuat.', 'ok');
  } catch (error) {
    alertPage(`Gagal mengekspor data: ${error.message}`, 'error');
  } finally {
    button.disabled = false;
  }
}

/* ------------------------------ AUDIT LOG ------------------------------ */

function renderAuditItems() {
  const items = state.audit.items || [];

  if (items.length === 0) {
    $('auditList').innerHTML = '<div class="empty">Tidak ada audit log.</div>';
    return;
  }

  $('auditList').innerHTML = items.map((log) => `
    <article class="list-item">
      <div class="list-item-head">
        <span class="list-item-title">${escapeHtml(log.action)}</span>
        <span class="muted">${escapeHtml(formatDateTime(log.created_at))}</span>
      </div>
      <div class="meta">
        Pelaku: ${escapeHtml(log.employee_id || '-')}<br>
        Target: ${escapeHtml(log.target || '-')}<br>
        IP: ${escapeHtml(log.ip_address || '-')}
        ${log.metadata ? `<br>Detail: <code style="word-break: break-all;">${escapeHtml(JSON.stringify(log.metadata))}</code>` : ''}
      </div>
    </article>
  `).join('');
}

async function loadAudit(page = 1) {
  const query = new URLSearchParams({ page: String(page), per_page: '10' });
  const action = $('auditAction').value.trim();
  const employeeId = $('auditEmployee').value.trim();

  if (action) query.set('action', action);
  if (employeeId) query.set('employee_id', employeeId);

  const res = await call(`/admin/audit-logs?${query}`);
  if (!res.ok) {
    if (res.status !== 0) alertPage(errorText(res.body, 'Gagal memuat audit log.'), 'error');
    return;
  }

  state.audit.page = res.body.meta?.current_page || page;
  state.audit.items = res.body.data || [];
  state.audit.lastPage = res.body.meta?.last_page || 1;

  renderAuditItems();
  updatePager('auditPrev', 'auditNext', 'auditPageInfo', res.body.meta);
}

/* ------------------------------ ANOMALI ------------------------------ */

async function submitAnomaly(event) {
  event.preventDefault();
  alertPage('');

  const id = $('anomalyId').value.trim();
  const note = $('anomalyNote').value.trim();

  if (!id || !note) {
    alertPage('ID anomali dan catatan penyelesaian wajib diisi.', 'warn');
    return;
  }

  const submit = $('resolveAnomalyBtn');
  submit.disabled = true;
  submit.textContent = 'Memproses...';

  try {
    const res = await call(`/admin/anomalies/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ resolution_note: note }),
    });

    if (!res.ok) {
      if (res.status !== 0) alertPage(errorText(res.body, 'Gagal menyelesaikan anomali.'), 'error');
      return;
    }

    alertPage(
      `${res.body.message || 'Anomali berhasil diselesaikan.'} Status: ${res.body.data?.status || 'resolved'}.`,
      'ok',
    );
    $('anomalyForm').reset();
  } finally {
    submit.disabled = false;
    submit.textContent = 'Selesaikan Anomali';
  }
}

/* ------------------------------ PENGATURAN 2FA ------------------------------ */

async function load2faSettings() {
  const res = await call('/admin/2fa/settings');
  if (!res.ok) {
    if (res.status !== 0) alertPage(errorText(res.body, 'Gagal memuat kebijakan 2FA.'), 'error');
    return;
  }

  const settings = res.body.data || {};
  $('twoFactorMode').value = settings.mode || 'disabled';
  $('twoFactorMethod').value = settings.method || 'totp';
  $('twoFactorExpiry').value = settings.otp_expiry_seconds || 30;
}

async function submit2faSettings(event) {
  event.preventDefault();
  alertPage('');

  const submit = $('save2faSettings');
  submit.disabled = true;
  submit.textContent = 'Menyimpan...';

  try {
    const res = await call('/admin/2fa/settings', {
      method: 'PUT',
      body: JSON.stringify({
        mode: $('twoFactorMode').value,
        method: $('twoFactorMethod').value,
        otp_expiry_seconds: Number($('twoFactorExpiry').value),
      }),
    });

    if (!res.ok) {
      if (res.status !== 0) alertPage(errorText(res.body, 'Gagal menyimpan kebijakan 2FA.'), 'error');
      return;
    }

    alertPage(res.body.message || 'Kebijakan 2FA berhasil diperbarui.', 'ok');
    await load2faSettings();
  } finally {
    submit.disabled = false;
    submit.textContent = 'Simpan Kebijakan';
  }
}

/* ------------------------------ INISIALISASI ------------------------------ */

function switchTab(name) {
  document.querySelectorAll('.tab').forEach((tab) => tab.classList.toggle('is-active', tab.dataset.tab === name));
  document.querySelectorAll('[data-panel]').forEach((panel) => panel.classList.toggle('hidden', panel.dataset.panel !== name));

  if (state.loaded.has(name)) return;
  state.loaded.add(name);

  const loaders = {
    karyawan: () => loadEmployees(1),
    lokasi: () => loadLocations(1),
    wajah: () => loadFace(1),
    rekap: () => loadReport(1),
    anomali: () => {},
    audit: () => loadAudit(1),
    pengaturan: () => load2faSettings(),
  };

  loaders[name]?.();
}

function bindEvents() {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  // Karyawan
  $('employeeSearchBtn').addEventListener('click', () => loadEmployees(1));
  $('employeeSearch').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      loadEmployees(1);
    }
  });
  $('showAddEmployee').addEventListener('click', () => openEmployeeForm());
  $('employeeCancel').addEventListener('click', () => $('employeeFormCard').classList.add('hidden'));
  $('employeeForm').addEventListener('submit', submitEmployee);
  $('employeeList').addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (button) handleEmployeeAction(button);
  });
  $('empPrev').addEventListener('click', () => loadEmployees(state.employees.page - 1));
  $('empNext').addEventListener('click', () => loadEmployees(state.employees.page + 1));

  // Lokasi
  $('showAddLocation').addEventListener('click', () => openLocationForm());
  $('locationCancel').addEventListener('click', () => $('locationFormCard').classList.add('hidden'));
  $('locationForm').addEventListener('submit', submitLocation);
  $('locationList').addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (button) handleLocationAction(button);
  });
  $('locPrev').addEventListener('click', () => loadLocations(state.locations.page - 1));
  $('locNext').addEventListener('click', () => loadLocations(state.locations.page + 1));

  // Status wajah
  $('faceFilterBtn').addEventListener('click', () => loadFace(1));
  $('faceList').addEventListener('click', (event) => {
    const button = event.target.closest('[data-reenroll]');
    if (button) requestReenroll(button);
  });
  $('facePrev').addEventListener('click', () => loadFace(state.face.page - 1));
  $('faceNext').addEventListener('click', () => loadFace(state.face.page + 1));

  // Rekap
  $('reportFilter').addEventListener('submit', (event) => {
    event.preventDefault();
    loadReport(1);
  });
  $('exportCsv').addEventListener('click', exportCsv);
  $('repPrev').addEventListener('click', () => loadReport(state.report.page - 1));
  $('repNext').addEventListener('click', () => loadReport(state.report.page + 1));

  // Audit log
  $('auditFilterBtn').addEventListener('click', () => loadAudit(1));
  $('auditPrev').addEventListener('click', () => loadAudit(state.audit.page - 1));
  $('auditNext').addEventListener('click', () => loadAudit(state.audit.page + 1));

  // Anomali & 2FA settings
  $('anomalyForm').addEventListener('submit', submitAnomaly);
  $('twoFactorSettingsForm').addEventListener('submit', submit2faSettings);

  $('logoutBtn').addEventListener('click', () => {
    if (window.confirm('Yakin ingin keluar?')) logout();
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;

  const cached = getEmployee();
  if (cached?.name) $('userSubtitle').textContent = `${cached.name} · Admin`;

  // Pastikan akun yang login benar-benar admin
  try {
    const { ok, body } = await api('/profile');
    if (!ok) return;

    if (body.data?.role !== 'admin') {
      window.location.replace('attendance.html');
      return;
    }

    setEmployee({ ...(cached || {}), ...body.data });
    $('userSubtitle').textContent = `${body.data.name} · Admin`;
  } catch {
    return;
  }

  bindEvents();

  // Panel awal (karyawan) sudah aktif, tidak perlu switchTab
  state.loaded.add('karyawan');
  loadEmployees(1);
});
