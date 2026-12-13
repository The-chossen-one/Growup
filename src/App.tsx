import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './app/AppShell';
import { APP_MODULES } from './app/modules';
import { useAuth } from './features/auth/AuthContext';
import { LoginPage } from './features/auth/LoginPage';
import type { ModuleKey } from './lib/types';

const TodayPage = lazy(() =>
  import('./features/today/TodayPage').then((m) => ({ default: m.TodayPage })),
);
const SchedulePage = lazy(() =>
  import('./features/schedule/SchedulePage').then((m) => ({ default: m.SchedulePage })),
);
const FocusPage = lazy(() =>
  import('./features/focus/FocusPage').then((m) => ({ default: m.FocusPage })),
);
const FinancePage = lazy(() =>
  import('./features/finance/FinancePage').then((m) => ({ default: m.FinancePage })),
);
const AiPage = lazy(() =>
  import('./features/ai/AiPage').then((m) => ({ default: m.AiPage })),
);
const ReviewPage = lazy(() =>
  import('./features/review/ReviewPage').then((m) => ({ default: m.ReviewPage })),
);
const SettingsPage = lazy(() =>
  import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

function renderModulePage(key: ModuleKey) {
  switch (key) {
    case 'today':
      return <TodayPage />;
    case 'schedule':
      return <SchedulePage />;
    case 'focus':
      return <FocusPage />;
    case 'finance':
      return <FinancePage />;
    case 'ai':
      return <AiPage />;
    case 'review':
      return <ReviewPage />;
    case 'settings':
      return <SettingsPage />;
  }
}

function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Đang tải phân hệ" className="space-y-4 animate-pulse">
      <div className="glass-panel h-32 rounded-2xl p-5" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="glass-panel h-56 rounded-2xl lg:col-span-2" />
        <div className="glass-panel h-56 rounded-2xl" />
      </div>
    </div>
  );
}

export function App() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <main className="bg-cockpit-grid flex min-h-screen items-center justify-center bg-[#F6F5F0] text-sm text-slate-500 dark:bg-[#090D16] dark:text-slate-400">
        Đang kiểm tra phiên đăng nhập...
      </main>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <AppShell>
      <Suspense fallback={<PageSkeleton />}>
        <Routes>
          {APP_MODULES.map((mod) => (
            <Route key={mod.key} path={mod.path} element={renderModulePage(mod.key)} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}
