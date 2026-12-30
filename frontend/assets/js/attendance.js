/**
 * Halaman absensi (PRD 4.1.9-4.1.10): ringkasan absensi hari ini dan tautan ke
 * layar verifikasi (attendance-verify.html) yang menjalankan alur PRD 6.8.
 */
import {
  api,
  errorText,
  formatTime,
  getEmployee,
  renderNav,
  requireAuth,
  showAlert,
} from './common.js';

const $ = (id) => document.getElementById(id);

function renderToday(record) {
  if (!record) {
    $('today').textContent = 'Belum ada absensi hari ini. Tekan Check-in untuk memulai.';
    return;
  }

  $('today').textContent = [
    `Check-in: ${record.check_in_time ? formatTime(record.check_in_time) : '-'}`,
    `Check-out: ${record.check_out_time ? formatTime(record.check_out_time) : '-'}`,
    `Status: ${record.status}`,
    record.check_in_distance_m !== null ? `Jarak: ${record.check_in_distance_m} m` : null,
  ].filter(Boolean).join(' · ');
}

async function loadToday() {
  try {
    const { ok, body } = await api('/attendance/today');
    if (!ok) throw new Error(errorText(body, 'Gagal memuat absensi hari ini.'));
    renderToday(body.data);
  } catch (error) {
    showAlert($('pageAlert'), error.message, 'warn');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (!requireAuth()) return;

  renderNav('attendance.html');

  const employee = getEmployee();
  if (employee?.name) {
    $('userSubtitle').textContent = employee.employee_id ? `${employee.name} · ${employee.employee_id}` : employee.name;
  }

  loadToday();
});
