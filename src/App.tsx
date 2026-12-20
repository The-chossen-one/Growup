import { useEffect } from 'react';
import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { AppShell } from './app/AppShell';
import { APP_MODULES } from './app/modules';
import { triggerQuickCaptureModal } from './components/QuickCaptureModal';
import { AiPage } from './features/ai/AiPage';
import { useAuth } from './features/auth/AuthContext';
import { LoginPage } from './features/auth/LoginPage';
import { FinancePage } from './features/finance/FinancePage';
import { FocusPage } from './features/focus/FocusPage';
import { ReviewPage } from './features/review/ReviewPage';
import { SchedulePage } from './features/schedule/SchedulePage';
import { SettingsPage } from './features/settings/SettingsPage';
import { TodayPage } from './features/today/TodayPage';
import type { ModuleKey } from './lib/types';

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

export function App() {
  const { user, loading, mfaRequired, passwordRecoveryRequired } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (!user || mfaRequired || passwordRecoveryRequired) return;
    if (searchParams.get('action') === 'quick-task') {
      window.setTimeout(() => triggerQuickCaptureModal(), 80);
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [mfaRequired, passwordRecoveryRequired, searchParams, setSearchParams, user]);

  if (loading) {
    return (
      <main className="bg-cockpit-grid flex min-h-screen items-center justify-center bg-[#F6F5F0] text-sm text-slate-500 dark:bg-[#090D16] dark:text-slate-400">
        Đang kiểm tra phiên đăng nhập...
      </main>
    );
  }

  if (!user || mfaRequired || passwordRecoveryRequired) {
    return <LoginPage />;
  }

  return (
    <AppShell>
      <Routes>
        {APP_MODULES.map((mod) => (
          <Route key={mod.key} path={mod.path} element={renderModulePage(mod.key)} />
        ))}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}
