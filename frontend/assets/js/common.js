/**
 * Helper bersama frontend: token, panggilan API, navigasi bawah, format, dan service worker.
 * Semua halaman memakai modul ini agar penanganan sesi dan error seragam.
 */

export const TOKEN_KEY = "absensi_token";
export const EMPLOYEE_KEY = "absensi_employee";
export const API_BASE_KEY = "absensi_api_base";
export const DEFAULT_API_BASE = "https://gentle-towns-check-hydn.loca.lt/";

export function apiBase() {
  return (localStorage.getItem(API_BASE_KEY) || DEFAULT_API_BASE).replace(
    /\/+$/,
    "",
  );
}

export function setApiBase(url) {
  localStorage.setItem(
    API_BASE_KEY,
    (url || DEFAULT_API_BASE).replace(/\/+$/, ""),
  );
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EMPLOYEE_KEY);
}

export function getEmployee() {
  try {
    return JSON.parse(localStorage.getItem(EMPLOYEE_KEY) || "null");
  } catch {
    return null;
  }
}

export function setEmployee(employee) {
  if (employee) localStorage.setItem(EMPLOYEE_KEY, JSON.stringify(employee));
}

/** Ambil pesan error dari respons Laravel (errors validasi atau message). */
export function errorText(body, fallback = "") {
  if (body?.errors) {
    return Object.values(body.errors).flat().join(" ");
  }

  return body?.message || fallback;
}

/**
 * Panggil API dengan header Authorization dari token tersimpan.
 * Respons 401 otomatis menghapus sesi dan mengarahkan ke halaman login.
 */
export async function api(path, options = {}) {
  const { skipAuthRedirect = false, ...fetchOptions } = options;
  const headers = {
    Accept: "application/json",
    ...(fetchOptions.headers || {}),
  };

  if (!(fetchOptions.body instanceof FormData)) {
    headers["Content-Type"] = headers["Content-Type"] || "application/json";
  }

  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${apiBase()}${path}`, { ...fetchOptions, headers });
  } catch (error) {
    throw new Error(`Tidak dapat menghubungi server: ${error.message}`);
  }

  const body = await response.json().catch(() => ({}));

  if (response.status === 401 && !skipAuthRedirect) {
    clearSession();
    window.location.replace("login.html");
    throw new Error("Sesi berakhir. Silakan login ulang.");
  }

  return { ok: response.ok, status: response.status, body };
}

export function requireAuth() {
  if (!getToken()) {
    window.location.replace("login.html");
    return false;
  }

  return true;
}

export async function logout() {
  try {
    await api("/auth/logout", { method: "POST" });
  } catch {
    // Token mungkin sudah tidak valid; tetap bersihkan sesi lokal
  }

  clearSession();
  window.location.replace("login.html");
}

export function formatDateTime(iso) {
  if (!iso) return "-";

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatTime(iso) {
  if (!iso) return "-";

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatDate(iso) {
  if (!iso) return "-";

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(date);
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Tampilkan pesan pada elemen alert. */
export function showToast(message, type = "info") {
  if (!message) return;

  let container = document.getElementById("toastContainer");
  if (!container) {
    container = document.createElement("div");
    container.id = "toastContainer";
    container.className = "toast-container";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add("is-visible"));

  window.setTimeout(() => {
    toast.classList.remove("is-visible");
    window.setTimeout(() => toast.remove(), 250);
  }, 4000);
}

export function showAlert(el, message, type = "info", showToastFlag = true) {
  if (!el) return;

  if (!message) {
    el.classList.remove("is-visible");
    el.textContent = "";
    return;
  }

  el.textContent = message;
  el.dataset.type = type;
  el.classList.add("is-visible");

  if (showToastFlag && (type === "error" || type === "warn")) {
    showToast(message, type);
  }
}

const NAV_ITEMS = [
  { href: "attendance.html", label: "Absensi", icon: "📍" },
  { href: "history.html", label: "Riwayat", icon: "🗂️" },
  { href: "profile.html", label: "Profil", icon: "👤" },
];

/** Pasang navigasi bawah di elemen #appNav. */
export function renderNav(activeHref) {
  const nav = document.getElementById("appNav");
  if (!nav) return;

  nav.className = "bottom-nav";
  nav.innerHTML = NAV_ITEMS.map(
    (item) => `
    <a href="${item.href}" class="${item.href === activeHref ? "is-active" : ""}">
      <span class="nav-icon" aria-hidden="true">${item.icon}</span>
      <span>${item.label}</span>
    </a>
  `,
  ).join("");
}

/** Tentukan halaman tujuan setelah login berhasil sesuai role dan status wajah. */
export function redirectAfterLogin(employee) {
  if (employee?.role === "admin") {
    window.location.replace("admin.html");
    return;
  }

  if (!employee?.face_registered || employee?.reenroll_required) {
    window.location.replace("face-enroll.html");
    return;
  }

  window.location.replace("attendance.html");
}

// Daftarkan service worker PWA di semua halaman
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
