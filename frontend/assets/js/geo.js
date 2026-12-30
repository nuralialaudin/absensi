/**
 * Logika lokasi untuk check-in / check-out (PRD 6.8).
 * Dipisah dari attendance.js agar bisa dipakai ulang dan diuji tanpa browser.
 */

// Samakan dengan config backend attendance.max_location_accuracy_m
export const MAX_LOCATION_ACCURACY_M = 100;

const EARTH_RADIUS_M = 6371000;

/** Jarak dua koordinat dalam meter (rumus Haversine). */
export function distanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;

  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/**
 * Cari lokasi aktif terdekat dari titik karyawan.
 * @param {Array<{name:string, latitude:number|string, longitude:number|string, radius_m:number|string}>} locations
 * @returns {{location:object, distanceM:number, inside:boolean}|null}
 */
export function findNearestLocation(locations, latitude, longitude) {
  if (!Array.isArray(locations) || locations.length === 0) return null;

  let nearest = null;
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

  return {
    location: nearest,
    distanceM: Math.round(nearestDistance),
    inside: nearestDistance <= Number(nearest.radius_m),
  };
}

/**
 * Heuristik deteksi mock location di browser.
 * Browser tidak menyediakan API standar untuk memastikan lokasi palsu, jadi
 * backend tetap memverifikasi akurasi dan radius. Di sini kita menolak tanda-tanda
 * yang jelas: flag mock dari browser/WebView, koordinat (0,0), akurasi tidak wajar,
 * dan timestamp yang berada di masa depan.
 * @returns {string|null} alasan penolakan, atau null bila lokasi tampak wajar
 */
export function detectMockLocation(position) {
  const coords = position?.coords ?? {};

  if (
    coords.mocked === true
    || coords.isMock === true
    || coords.mock === true
    || position?.mocked === true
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
