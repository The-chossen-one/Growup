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
const HabitsGoalsPage = lazy(() =>
  import('./features/habits/HabitsGoalsPage').then((m) => ({ default: m.HabitsGoalsPage })),
);
const NotesPage = lazy(() =>
  import('./features/notes/NotesPage').then((m) => ({ default: m.NotesPage })),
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
    case 'habits':
      return <HabitsGoalsPage />;
    case 'notes':
      return <NotesPage />;
    case 'ai':
      return <AiPage />;
    case 'review':
      return <ReviewPage />;
    case 'settings':
      return <SettingsPage />;
  }
}

export function App() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500 dark:bg-slate-950 dark:text-slate-400">
        Đang kiểm tra phiên đăng nhập...
      </main>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            Đang tải phân hệ...
          </div>
        }
      >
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
