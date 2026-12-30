/**
 * Halaman riwayat absensi pribadi (PRD 4.1.10): GET /api/attendance/history.
 * Port dari assets/js/history.js dan history.html.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorText, formatDate, formatTime, requireAuth, type AnyRecord } from '../lib/api';
import { AlertBox, BottomNav, TopBar, useAlert } from '../lib/ui';

const PER_PAGE = 15;

const STATUS_LABEL: Record<string, string> = {
  normal: 'Normal',
  late: 'Terlambat',
  absent: 'Tidak Hadir',
  leave: 'Cuti',
};

const STATUS_TONE: Record<string, string> = {
  normal: 'ok',
  late: 'warn',
  absent: 'danger',
  leave: 'info',
};

const FILTERS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'Semua' },
  { value: 'normal', label: 'Normal' },
  { value: 'late', label: 'Terlambat' },
  { value: 'absent', label: 'Tidak Hadir' },
  { value: 'leave', label: 'Cuti' },
];

export default function HistoryPage() {
  const { alert, show } = useAlert();
  const [items, setItems] = useState<AnyRecord[]>([]);
  // Filter chip hanya menyaring tampilan daftar yang sudah dimuat (bukan query API)
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingRef = useRef(false);

  const loadPage = useCallback(async (targetPage: number, replace = false) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoadingMore(true);

    try {
      const { ok, body } = await api(`/attendance/history?page=${targetPage}&per_page=${PER_PAGE}`);
      if (!ok) throw new Error(errorText(body, 'Gagal memuat riwayat absensi.'));

      const newItems = Array.isArray(body.data) ? (body.data as AnyRecord[]) : [];
      const meta = body.meta || {};

      setPage(meta.current_page || targetPage);
      setLastPage(meta.last_page || 1);
      setTotal(meta.total || newItems.length);
      setItems((prev) => (replace ? newItems : [...prev, ...newItems]));
      setLoaded(true);
    } catch (error) {
      show((error as Error).message || 'Gagal memuat riwayat absensi.', 'error');
    } finally {
      loadingRef.current = false;
      setLoadingMore(false);
    }
  }, [show]);

  useEffect(() => {
    if (!requireAuth()) return;
    void loadPage(1, true);
  }, [loadPage]);

  const hasMore = page < lastPage;
  const visibleItems = filter === 'all' ? items : items.filter((record) => (record.status || 'normal') === filter);

  return (
    <div className="history-page">
      <TopBar title="Riwayat" subtitle="Catatan absensi pribadi" right={<a href="profile.html">Profil</a>} />

      <main className="app">
        <AlertBox alert={alert} />

        <div className="tabs" role="tablist" aria-label="Filter status absensi">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={filter === item.value}
              className={`tab${filter === item.value ? ' is-active' : ''}`}
              onClick={() => setFilter(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="history-summary">
          <span>Menampilkan {visibleItems.length} dari {items.length} catatan</span>
        </div>

        <div id="historyList" className="list">
          {!loaded && <div className="empty">Memuat riwayat...</div>}
          {loaded && items.length === 0 && <div className="empty">Belum ada riwayat absensi.</div>}
          {loaded && items.length > 0 && visibleItems.length === 0 && (
            <div className="empty">Tidak ada catatan dengan status ini.</div>
          )}
          {visibleItems.map((record, index) => {
            const status = record.status || 'normal';
            const meta = [
              `Check-in: ${record.check_in_time ? formatTime(record.check_in_time) : '-'}`,
              `Check-out: ${record.check_out_time ? formatTime(record.check_out_time) : '-'}`,
              record.check_in_distance_m !== null && record.check_in_distance_m !== undefined
                ? `Jarak check-in: ${record.check_in_distance_m} m`
                : null,
            ].filter(Boolean) as string[];

            return (
              <article key={`${record.id ?? index}-${record.date ?? index}`} className="list-item">
                <div className="list-item-head">
                  <span className="list-item-title">{formatDate(record.date)}</span>
                  <span className="badge" data-tone={STATUS_TONE[status] || ''}>
                    {STATUS_LABEL[status] || status}
                  </span>
                </div>
                <div className="meta">
                  {meta.map((line, lineIndex) => (
                    <span key={line}>
                      {lineIndex > 0 ? <br /> : null}
                      {line}
                    </span>
                  ))}
                </div>
              </article>
            );
          })}
        </div>

        <div id="pager" className={total === 0 ? 'pager hidden' : 'pager'}>
          <button
            id="loadMore"
            type="button"
            className={hasMore ? 'btn btn-outline btn-sm' : 'btn btn-outline btn-sm hidden'}
            disabled={loadingMore}
            onClick={() => void loadPage(page + 1)}
          >
            Muat Lebih Banyak
          </button>
          <span id="pageInfo" className="pager-info">
            {`Halaman ${page} dari ${lastPage} · ${total} catatan`}
          </span>
        </div>
      </main>

      <BottomNav active="history.html" />
    </div>
  );
}
