/**
 * Logika lokasi untuk check-in / check-out (PRD 6.8).
 * Port dari assets/js/geo.js agar perilaku tetap sama.
 */

// Samakan dengan config backend attendance.max_location_accuracy_m
export const MAX_LOCATION_ACCURACY_M = 100;

const EARTH_RADIUS_M = 6371000;

export interface ActiveLocation {
  id: number;
  name: string;
  latitude: number | string;
  longitude: number | string;
  radius_m: number | string;
}

export interface NearestLocation {
  location: ActiveLocation;
  distanceM: number;
  inside: boolean;
}

/** Jarak dua koordinat dalam meter (rumus Haversine). */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;

  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/** Cari lokasi aktif terdekat dari titik karyawan. */
export function findNearestLocation(
  locations: ActiveLocation[],
  latitude: number,
  longitude: number,
): NearestLocation | null {
  if (!Array.isArray(locations) || locations.length === 0) return null;

  let nearest: ActiveLocation | null = null;
  let nearestDistance = Infinity;

  for (const location of locations) {
    const distance = distanceMeters(
      latitude,
      longitude,
      Number(location.latitude),
      Number(location.longitude),
    );

    if (distance < nearestDistance) {
      nearest = location;
      nearestDistance = distance;
    }
  }

  if (!nearest) return null;

  return {
    location: nearest,
    distanceM: Math.round(nearestDistance),
    inside: nearestDistance <= Number(nearest.radius_m),
  };
}

/**
 * Heuristik deteksi mock location di browser.
 * Menolak tanda-tanda yang jelas: flag mock dari browser/WebView, koordinat (0,0),
 * akurasi tidak wajar, dan timestamp yang berada di masa depan.
 * @returns alasan penolakan, atau null bila lokasi tampak wajar
 */
export function detectMockLocation(position: GeolocationPosition): string | null {
  const coords = (position?.coords ?? {}) as unknown as Record<string, unknown>;

  if (
    coords.mocked === true
    || coords.isMock === true
    || coords.mock === true
    || (position as unknown as Record<string, unknown>)?.mocked === true
  ) {
    return 'Lokasi palsu (mock location) terdeteksi. Nonaktifkan aplikasi pemalsu lokasi lalu coba lagi.';
  }

  const latitude = Number(coords.latitude);
  const longitude = Number(coords.longitude);
  const accuracy = Number(coords.accuracy);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isFinite(accuracy)) {
    return 'Data lokasi tidak valid. Aktifkan GPS lalu coba lagi.';
  }

  if (latitude === 0 && longitude === 0) {
    return 'Lokasi tidak valid (0,0). Aktifkan GPS lalu coba lagi.';
  }

  if (accuracy <= 0) {
    return 'Akurasi lokasi tidak valid. Aktifkan GPS lalu coba lagi.';
  }

  const timestamp = Number(position?.timestamp);
  if (Number.isFinite(timestamp) && timestamp > Date.now() + 60000) {
    return 'Data lokasi tidak valid (waktu tidak wajar).';
  }

  return null;
}

export interface GpsMeta {
  lat: number;
  lng: number;
  accuracy: number;
}

const GPS_TIMEOUT_MS = 12000;

/** Ambil posisi GPS saat ini, tolak mock location dan akurasi di atas batas. */
export function requestGps(): Promise<GpsMeta> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Browser tidak mendukung geolokasi.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const mockReason = detectMockLocation(position);
        if (mockReason) {
          reject(new Error(mockReason));
          return;
        }

        const accuracy = Number(position.coords.accuracy.toFixed(2));
        if (accuracy > MAX_LOCATION_ACCURACY_M) {
          reject(new Error(`Akurasi lokasi terlalu rendah (${accuracy} m). Maksimal ${MAX_LOCATION_ACCURACY_M} m.`));
          return;
        }

        resolve({
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
          accuracy,
        });
      },
      (error) => {
        const messages: Record<number, string> = {
          1: 'Akses lokasi ditolak. Izinkan lokasi untuk verifikasi kehadiran.',
          2: 'Lokasi tidak tersedia. Aktifkan GPS lalu coba lagi.',
          3: 'Waktu pengambilan lokasi habis. Coba lagi di area terbuka.',
        };
        reject(new Error(messages[error.code] || 'Gagal mengambil lokasi.'));
      },
      { enableHighAccuracy: true, timeout: GPS_TIMEOUT_MS, maximumAge: 30000 },
    );
  });
}
