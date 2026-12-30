import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import AttendanceVerification from './attendance-verify/AttendanceVerification';
import AttendancePage from './attendance/AttendancePage';
import LoginPage from './auth/LoginPage';
import ActivatePage from './auth/ActivatePage';
import ForgotPasswordPage from './auth/ForgotPasswordPage';
import ResetPasswordPage from './auth/ResetPasswordPage';
import HistoryPage from './history/HistoryPage';
import ProfilePage from './profile/ProfilePage';
import FaceEnrollPage from './face-enroll/FaceEnrollPage';
import AdminPage from './admin/AdminPage';
import { registerServiceWorker } from './lib/api';
import { PageSkeleton, useSpaTransition } from './lib/ui';
import './attendance-verify/index.css';

registerServiceWorker();

function normalizePath(pathname: string): string {
  const cleaned = pathname.replace(/\/+$/, '') || '/';
  return cleaned;
}

function pageFromPath(pathname: string): string {
  const p = normalizePath(pathname);
  if (p === '/' || p === '/index.html' || p === '/attendance.html') return 'attendance';
  if (p.endsWith('/login.html')) return 'login';
  if (p.endsWith('/activate.html')) return 'activate';
  if (p.endsWith('/forgot-password.html')) return 'forgot';
  if (p.endsWith('/reset-password.html')) return 'reset';
  if (p.endsWith('/history.html')) return 'history';
  if (p.endsWith('/profile.html')) return 'profile';
  if (p.endsWith('/face-enroll.html')) return 'face-enroll';
  if (p.endsWith('/admin.html')) return 'admin';
  if (p.endsWith('/attendance-verify.html')) return 'attendance-verify';
  return 'attendance';
}

function RenderPage({ route }: { route: string }) {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode') === 'clock-out' ? 'clock-out' : 'clock-in';

  switch (route) {
    case 'attendance':
      return <AttendancePage />;
    case 'login':
      return <LoginPage />;
    case 'activate':
      return <ActivatePage />;
    case 'forgot':
      return <ForgotPasswordPage />;
    case 'reset':
      return <ResetPasswordPage />;
    case 'history':
      return <HistoryPage />;
    case 'profile':
      return <ProfilePage />;
    case 'face-enroll':
      return <FaceEnrollPage />;
    case 'admin':
      return <AdminPage />;
    case 'attendance-verify':
      return <AttendanceVerification mode={mode} />;
    default:
      return <AttendancePage />;
  }
}

function Shell() {
  const [route, setRoute] = useState(() => pageFromPath(window.location.pathname));
  const { pending, start, isStale } = useSpaTransition();

  const navigate = useCallback(
    (href: string) => {
      const url = new URL(href, window.location.origin);
      if (url.origin !== window.location.origin) {
        window.location.href = href;
        return;
      }
      const token = start();
      window.history.pushState({}, '', url.pathname + url.search);
      const nextRoute = pageFromPath(url.pathname);
      window.setTimeout(() => {
        if (isStale(token)) return;
        setRoute(nextRoute);
      }, 80);
    },
    [start, isStale],
  );

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest('a');
      if (!target) return;
      const href = target.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
      const url = new URL(href, window.location.origin);
      if (url.origin !== window.location.origin) return;
      if (/\.(png|jpg|jpeg|svg|css|js|webmanifest)$/i.test(url.pathname)) return;
      event.preventDefault();
      navigate(url.pathname + url.search);
    };

    const onPopState = () => {
      setRoute(pageFromPath(window.location.pathname));
    };

    document.addEventListener('click', onClick);
    window.addEventListener('popstate', onPopState);
    return () => {
      document.removeEventListener('click', onClick);
      window.removeEventListener('popstate', onPopState);
    };
  }, [navigate]);

  return (
    <div aria-busy={pending}>
      {pending && <PageSkeleton variant={route as any} />}
      <RenderPage route={route} />
    </div>
  );
}

const rootElement = document.getElementById('root')!;

createRoot(rootElement).render(
  <StrictMode>
    <Shell />
  </StrictMode>,
);