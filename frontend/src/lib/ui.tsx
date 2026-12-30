/**
 * Komponen UI kecil yang dipakai ulang halaman React.
 * Alert dan navigasi bawah memakai kelas CSS yang sama dengan HTML lama.
 */
import { useCallback, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { showToast, type Tone } from './api';

export interface AlertState {
  message: string;
  type: Tone;
}

/** State alert + toast. show('') menghapus alert. */
export function useAlert() {
  const [alert, setAlert] = useState<AlertState | null>(null);

  const show = useCallback((message: string, type: Tone = 'info') => {
    if (!message) {
      setAlert(null);
      return;
    }

    setAlert({ message, type });

    if (type === 'error' || type === 'warn') {
      showToast(message, type);
    }
  }, []);

  return { alert, show };
}

export function AlertBox({ alert }: { alert: AlertState | null }) {
  if (!alert) return <div className="alert" role="alert" aria-live="polite" />;

  return (
    <div className="alert is-visible" data-type={alert.type} role="alert" aria-live="polite">
      {alert.message}
    </div>
  );
}

export function TopBar({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <header className="topbar">
      <div>
        <h1>{title}</h1>
        {subtitle ? <div className="subtitle">{subtitle}</div> : null}
      </div>
      {right}
    </header>
  );
}

/** Satu keluarga ikon SVG (gaya Lucide outline, 24x24, stroke seragam). */
export type IconName =
  | 'map-pin'
  | 'history'
  | 'user'
  | 'camera'
  | 'smile'
  | 'edit'
  | 'tool'
  | 'eye'
  | 'eye-off';

const ICON_NODES: Record<IconName, ReactNode> = {
  'map-pin': (
    <>
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </>
  ),
  history: (
    <>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </>
  ),
  user: (
    <>
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </>
  ),
  camera: (
    <>
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
      <circle cx="12" cy="13" r="3" />
    </>
  ),
  smile: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M8 14s1.5 2 4 2 4-2 4-2" />
      <line x1="9" x2="9.01" y1="9" y2="9" />
      <line x1="15" x2="15.01" y1="9" y2="9" />
    </>
  ),
  edit: (
    <>
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
      <path d="m15 5 4 4" />
    </>
  ),
  tool: (
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
  ),
  eye: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  'eye-off': (
    <>
      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
      <path d="M6.61 6.61A13.5 13.5 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
      <line x1="2" x2="22" y1="2" y2="22" />
    </>
  ),
};

export function Icon({ name, size = 24, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ICON_NODES[name]}
    </svg>
  );
}

const NAV_ITEMS: Array<{ href: string; label: string; icon: IconName }> = [
  { href: 'attendance.html', label: 'Absensi', icon: 'map-pin' },
  { href: 'history.html', label: 'Riwayat', icon: 'history' },
  { href: 'profile.html', label: 'Profil', icon: 'user' },
];

/**
 * Navigasi bawah mobile: Riwayat | Absen (tombol utama menonjol di tengah) | Profil.
 * Rute tiap tab tetap sama seperti sebelumnya.
 */
export function BottomNav({ active }: { active: string }) {
  const item = (href: string) => NAV_ITEMS.find((nav) => nav.href === href)!;
  const left = item('history.html');
  const center = item('attendance.html');
  const right = item('profile.html');

  return (
    <nav className="bottom-nav" aria-label="Navigasi utama">
      <a href={left.href} className={left.href === active ? 'is-active' : ''}>
        <span className="nav-icon" aria-hidden="true"><Icon name={left.icon} size={22} /></span>
        <span>{left.label}</span>
      </a>
      <a
        href={center.href}
        className={`nav-center${center.href === active ? ' is-active' : ''}`}
        aria-label="Absen"
      >
        <span className="nav-fab" aria-hidden="true"><Icon name={center.icon} size={26} /></span>
        <span className="nav-center-label">Absen</span>
      </a>
      <a href={right.href} className={right.href === active ? ' is-active' : ''}>
        <span className="nav-icon" aria-hidden="true"><Icon name={right.icon} size={22} /></span>
        <span>{right.label}</span>
      </a>
    </nav>
  );
}

export function Skeleton({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return <div className={`skeleton ${className}`} style={style} aria-hidden="true" />;
}

export function SkeletonBlock({ lines = 3, className = '' }: { lines?: number; className?: string }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      {Array.from({ length: lines }).map((_, index) => (
        <div key={index} className="skeleton skeleton-line" style={{ width: `${100 - index * 12}%` }} />
      ))}
    </div>
  );
}

export function PageSkeleton({ variant = 'home' }: { variant?: 'login' | 'home' | 'attendance' | 'history' | 'leave' | 'profile' }) {
  return (
    <div role="status" aria-busy="true" className="page-skeleton" data-variant={variant}>
      <Skeleton className="skeleton-line" style={{ width: '60%', height: '20px' }} />
      <Skeleton className="skeleton-line" style={{ width: '100%', height: '120px', marginTop: '12px' }} />
      <Skeleton className="skeleton-line" style={{ width: '80%' }} />
      <Skeleton className="skeleton-line" style={{ width: '90%' }} />
      <Skeleton className="skeleton-line" style={{ width: '70%' }} />
    </div>
  );
}

export function useSpaTransition() {
  const tokenRef = useRef(0);
  const [pending, setPending] = useState(false);

  const start = useCallback(() => {
    tokenRef.current += 1;
    const current = tokenRef.current;
    setPending(true);
    window.setTimeout(() => {
      if (tokenRef.current === current) setPending(false);
    }, 100);
    return current;
  }, []);

  const isStale = useCallback((token: number) => token !== tokenRef.current, []);

  return { pending, start, isStale, tokenRef };
}
