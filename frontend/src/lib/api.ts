/**
 * Helper bersama versi React — port dari assets/js/common.js.
 * Kunci penyimpanan, alamat API default, dan perilaku 401 harus sama
 * agar sesi login dan kontrak backend tidak berubah.
 */

export const TOKEN_KEY = 'absensi_token';
export const EMPLOYEE_KEY = 'absensi_employee';
export const API_BASE_KEY = 'absensi_api_base';
export const DEFAULT_API_BASE = '/api';

export type Tone = 'info' | 'ok' | 'warn' | 'error';

// Bentuk data dari backend bervariasi; pakai any agar port tetap ringkas.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyRecord = Record<string, any>;

export function apiBase(): string {
  // Saat dibuka dari localhost dan belum ada pengaturan server, pakai backend lokal
  const host = window.location.hostname;
  const fallback =
    host === 'localhost' || host === '127.0.0.1'
      ? 'http://localhost:8000/api'
      : '/api';
  return (localStorage.getItem(API_BASE_KEY) || fallback).replace(/\/+$/, '');
}

export function setApiBase(url: string): void {
  localStorage.setItem(API_BASE_KEY, (url || DEFAULT_API_BASE).replace(/\/+$/, ''));
}

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EMPLOYEE_KEY);
}

export function getEmployee(): AnyRecord | null {
  try {
    return JSON.parse(localStorage.getItem(EMPLOYEE_KEY) || 'null') as AnyRecord | null;
  } catch {
    return null;
  }
}

export function setEmployee(employee: AnyRecord | null): void {
  if (employee) localStorage.setItem(EMPLOYEE_KEY, JSON.stringify(employee));
}

/** Ambil pesan error dari respons Laravel (errors validasi atau message). */
export function errorText(body: AnyRecord | null | undefined, fallback = ''): string {
  if (body?.errors) {
    return Object.values(body.errors as Record<string, string[]>).flat().join(' ');
  }

  return body?.message || fallback;
}

export interface ApiResult {
  ok: boolean;
  status: number;
  body: AnyRecord;
}

/** Panggil API dengan token tersimpan. 401 menghapus sesi dan mengarahkan ke login.html. */
export async function api(
  path: string,
  options: RequestInit & { skipAuthRedirect?: boolean } = {},
): Promise<ApiResult> {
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

  const body = (await response.json().catch(() => ({}))) as AnyRecord;

  if (response.status === 401 && !skipAuthRedirect) {
    clearSession();
    window.location.replace('login.html');
    throw new Error('Sesi berakhir. Silakan login ulang.');
  }

  return { ok: response.ok, status: response.status, body };
}

/** True bila sudah login; bila belum, arahkan ke login.html. */
export function requireAuth(): boolean {
  if (!getToken()) {
    window.location.replace('login.html');
    return false;
  }

  return true;
}

export async function logout(): Promise<void> {
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch {
    // Token mungkin sudah tidak valid; tetap bersihkan sesi lokal
  }

  clearSession();
  window.location.replace('login.html');
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function formatTime(iso?: string | null): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(date);
}

export function formatDate(iso?: string | null): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(date);
}

/** Toast notifikasi (sama dengan common.js). */
export function showToast(message: string, type: Tone = 'info'): void {
  if (!message) return;

  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add('is-visible'));

  window.setTimeout(() => {
    toast.classList.remove('is-visible');
    window.setTimeout(() => toast.remove(), 250);
  }, 4000);
}

/** Tentukan halaman tujuan setelah login berhasil sesuai role dan status wajah. */
export function redirectAfterLogin(employee: AnyRecord | null): void {
  if (employee?.role === 'admin') {
    window.location.replace('admin.html');
    return;
  }

  if (!employee?.face_registered || employee?.reenroll_required) {
    window.location.replace('face-enroll.html');
    return;
  }

  window.location.replace('attendance.html');
}

/** Daftarkan service worker PWA (sama dengan common.js). */
export function registerServiceWorker(): void {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}
