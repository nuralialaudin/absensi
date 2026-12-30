/**
 * Lapisan API untuk layar verifikasi absensi 3 foto.
 * Memakai kunci penyimpanan yang sama dengan frontend lama agar sesi login tidak berubah.
 * Endpoint dapat diatur lewat VITE_ATTENDANCE_ENDPOINT. Bila belum diatur, mode demo dipakai.
 */
const TOKEN_KEY = 'absensi_token';
const API_BASE_KEY = 'absensi_api_base';

export interface SubmitResult {
  message: string;
}

/** Ambil base URL API dari penyimpanan lokal (sama seperti common.js). */
export function getApiBase(): string {
  const stored = localStorage.getItem(API_BASE_KEY) || '';
  if (!stored || /loca\.lt/i.test(stored)) {
    const host = window.location.hostname;
    return host === 'localhost' || host === '127.0.0.1'
      ? 'http://localhost:8000/api'
      : '/api';
  }
  if (/^https?:\/\//i.test(stored) && !stored.includes(window.location.hostname)) {
    const host = window.location.hostname;
    return host === 'localhost' || host === '127.0.0.1'
      ? 'http://localhost:8000/api'
      : '/api';
  }
  return stored.replace(/\/+$/, '');
}

/** Ambil token Sanctum dari penyimpanan lokal. */
export function getAuthToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}

/**
 * Kirim payload absensi (FormData berisi 3 foto + metadata GPS).
 * Placeholder: bila VITE_ATTENDANCE_ENDPOINT kosong, simulasi sukses agar UI dapat diuji.
 */
export async function submitAttendance(formData: FormData): Promise<SubmitResult> {
  const endpoint = import.meta.env.VITE_ATTENDANCE_ENDPOINT as string | undefined;

  if (!endpoint) {
    await new Promise((resolve) => window.setTimeout(resolve, 1000));
    return { message: 'Absensi berhasil dikirim (mode demo).' };
  }

  const token = getAuthToken();
  const url = endpoint.startsWith('http') ? endpoint : `${getApiBase()}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
    });
  } catch (error) {
    throw new Error(`Tidak dapat menghubungi server: ${(error as Error).message}`);
  }

  const body = await response.json().catch(() => ({} as Record<string, unknown>));

  if (!response.ok) {
    const errors = body?.errors as Record<string, string[]> | undefined;
    const validationMessage = errors ? Object.values(errors).flat().join(' ') : '';
    throw new Error(validationMessage || (body?.message as string) || `Gagal mengirim absensi (HTTP ${response.status}).`);
  }

  return { message: (body?.message as string) || 'Absensi berhasil dikirim.' };
}
