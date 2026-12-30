/**
 * Halaman riwayat absensi pribadi (PRD 4.1.10): GET /api/attendance/history.
 */
import {
  api,
  errorText,
  escapeHtml,
  formatDate,
  formatTime,
  renderNav,
  requireAuth,
  showAlert,
} from './common.js';

const PER_PAGE = 15;

const state = { page: 0, lastPage: 1, total: 0, loading: false };

const $ = (id) => document.getElementById(id);

const STATUS_LABEL = {
  normal: 'Normal',
  late: 'Terlambat',
  absent: 'Tidak Hadir',
  leave: 'Cuti',
};

const STATUS_TONE = {
  normal: 'ok',
  late: 'warn',
  absent: 'danger',
  leave: 'info',
};

function recordHtml(record) {
  const status = record.status || 'normal';
  const meta = [
    `Check-in: ${record.check_in_time ? formatTime(record.check_in_time) : '-'}`,
    `Check-out: ${record.check_out_time ? formatTime(record.check_out_time) : '-'}`,
    record.check_in_distance_m !== null ? `Jarak check-in: ${record.check_in_distance_m} m` : null,
  ].filter(Boolean);

  return `
    <article class="list-item">
      <div class="list-item-head">
        <span class="list-item-title">${escapeHtml(formatDate(record.date))}</span>
        <span class="badge" data-tone="${STATUS_TONE[status] || ''}">${escapeHtml(STATUS_LABEL[status] || status)}</span>
      </div>
      <div class="meta">${meta.map(escapeHtml).join('<br>')}</div>
    </article>
  `;
}

async function loadPage(page, replace = false) {
  if (state.loading) return;

  state.loading = true;
  $('loadMore').disabled = true;

  try {
    const { ok, body } = await api(`/attendance/history?page=${page}&per_page=${PER_PAGE}`);
    if (!ok) throw new Error(errorText(body, 'Gagal memuat riwayat absensi.'));

    const items = Array.isArray(body.data) ? body.data : [];
    const meta = body.meta || {};

    state.page = meta.current_page || page;
    state.lastPage = meta.last_page || 1;
    state.total = meta.total || items.length;

    if (replace) $('historyList').innerHTML = '';

    if (state.page === 1 && items.length === 0) {
      $('historyList').innerHTML = '<div class="empty">Belum ada riwayat absensi.</div>';
    } else {
      $('historyList').insertAdjacentHTML('beforeend', items.map(recordHtml).join(''));
    }

    const hasMore = state.page < state.lastPage;
    $('pager').classList.toggle('hidden', state.total === 0);
    $('loadMore').classList.toggle('hidden', !hasMore);
    $('pageInfo').textContent = `Halaman ${state.page} dari ${state.lastPage} · ${state.total} catatan`;
  } catch (error) {
    showAlert($('pageAlert'), error.message, 'error');
  } finally {
    state.loading = false;
    $('loadMore').disabled = false;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (!requireAuth()) return;

  renderNav('history.html');
  $('loadMore').addEventListener('click', () => loadPage(state.page + 1));
  loadPage(1, true);
});
