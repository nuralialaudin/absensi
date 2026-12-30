/**
 * Lapisan API halaman absensi.
 * Kunci penyimpanan dan perilaku sama dengan assets/js/common.js agar sesi login tetap sama.
 */
export const TOKEN_KEY = 'absensi_token';
export const EMPLOYEE_KEY = 'absensi_employee';
export const API_BASE_KEY = 'absensi_api_base';
export const DEFAULT_API_BASE = '/api';

export interface StoredEmployee {
  employee_id?: string;
  name?: string;
  email?: string;
  role?: string;
  face_registered?: boolean;
  reenroll_required?: boolean;
  face_ref_source?: string;
  face_ref_updated_at?: string;
  face_ref_fingerprint?: string;
}

export interface TodayRecord {
  id?: number;
  date?: string;
  check_in_time?: string | null;
  check_out_time?: string | null;
  status?: string;
  check_in_distance_m?: number | null;
  check_in_face_similarity?: number | null;
}

export interface ClockPayload {
  latitude: number;
  longitude: number;
  accuracy: number;
  face_embedding: number[];
  liveness_score: number;
  antispoof_score: number;
}

export class ApiError extends Error {
  status: number;
  body: Record<string, unknown>;

  constructor(message: string, status: number, body: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export function apiBase(): string {
  const host = window.location.hostname;
  const fallback =
    host === 'localhost' || host === '127.0.0.1'
      ? 'http://localhost:8000/api'
      : '/api';
  const stored = localStorage.getItem(API_BASE_KEY) || '';
  // Abaikan alamat lama yang sudah mati atau host berbeda agar tidak macet.
  if (!stored || /loca\.lt/i.test(stored)) return fallback;
  if (/^https?:\/\//i.test(stored) && !stored.includes(window.location.hostname)) return fallback;
  return stored.replace(/\/+$/, '');
}

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EMPLOYEE_KEY);
}

export function getEmployee(): StoredEmployee | null {
  try {
    return JSON.parse(localStorage.getItem(EMPLOYEE_KEY) || 'null') as StoredEmployee | null;
  } catch {
    return null;
  }
}

/** Ambil pesan error dari respons Laravel (errors validasi atau message). */
export function errorText(body: Record<string, unknown> | null | undefined, fallback = ''): string {
  const errors = body?.errors as Record<string, string[]> | undefined;
  if (errors) {
    return Object.values(errors).flat().join(' ');
  }

  return (body?.message as string) || fallback;
}

export function formatTime(iso?: string | null): string {
  if (!iso) return '-';

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** Panggil API dengan token tersimpan. 401 menghapus sesi dan mengarahkan ke login.html. */
export async function api(
  path: string,
  options: RequestInit & { skipAuthRedirect?: boolean } = {},
): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
  const { skipAuthRedirect = false, ...fetchOptions } = options;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...((fetchOptions.headers as Record<string, string> | undefined) || {}),
  };

  if (!(fetchOptions.body instanceof FormData)) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json';
  }

  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${apiBase()}${path}`, { ...fetchOptions, headers });
  } catch (error) {
    throw new Error(`Tidak dapat menghubungi server: ${(error as Error).message}`);
  }

  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;

  if (response.status === 401 && !skipAuthRedirect) {
    clearSession();
    window.location.replace('login.html');
    throw new ApiError('Sesi berakhir. Silakan login ulang.', 401, body);
  }

  return { ok: response.ok, status: response.status, body };
}

export async function getToday(): Promise<TodayRecord | null> {
  const { ok, status, body } = await api('/attendance/today');
  if (!ok) throw new ApiError(errorText(body, 'Gagal memuat absensi hari ini.'), status, body);
  return (body.data as TodayRecord | null) ?? null;
}

export async function getActiveLocations(): Promise<Array<Record<string, unknown>>> {
  const { ok, status, body } = await api('/locations/active');
  if (!ok) throw new ApiError(errorText(body, 'Gagal memuat lokasi aktif.'), status, body);
  return (body.data as Array<Record<string, unknown>>) ?? [];
}

/** Kirim payload check-in / check-out sesuai PRD 8.1. */
export async function submitAttendance(
  action: 'clock-in' | 'clock-out',
  payload: ClockPayload,
): Promise<{ message: string; data: TodayRecord | null }> {
  const { ok, status, body } = await api(`/attendance/${action}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (!ok) {
    throw new ApiError(
      errorText(body, action === 'clock-in' ? 'Check-in gagal.' : 'Check-out gagal.'),
      status,
      body,
    );
  }

  return {
    message: (body.message as string) || (action === 'clock-in' ? 'Check-in berhasil.' : 'Check-out berhasil.'),
    data: (body.data as TodayRecord | null) ?? null,
  };
}
