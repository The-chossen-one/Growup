import { useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Flame,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sparkles,
  Sun,
  Timer,
  Wallet,
  X,
} from 'lucide-react';
import { APP_MODULES } from './modules';
import type { ModuleKey } from '../lib/types';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { useAuth } from '../features/auth/AuthContext';
import { ActiveFocusBar } from '../features/focus/ActiveFocusBar';
import { FocusProvider } from '../features/focus/useRealtimeFocus';

function ModuleIcon({ moduleKey, className }: { moduleKey: ModuleKey; className?: string }) {
  const props = { className: className ?? 'h-4 w-4 shrink-0', 'aria-hidden': true as const };
  switch (moduleKey) {
    case 'today':
      return <CheckCircle2 {...props} />;
    case 'schedule':
      return <CalendarClock {...props} />;
    case 'focus':
      return <Timer {...props} />;
    case 'finance':
      return <Wallet {...props} />;
    case 'habits':
      return <Flame {...props} />;
    case 'notes':
      return <BookOpen {...props} />;
    case 'ai':
      return <Sparkles {...props} />;
    case 'review':
      return <BarChart3 {...props} />;
    case 'settings':
      return <Settings {...props} />;
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
  );

  const activeModule =
    APP_MODULES.find((item) => item.path === location.pathname) ?? APP_MODULES[0];
  const primaryMobileModules = APP_MODULES.filter((item) => item.primaryMobile);
  const secondaryMobileModules = APP_MODULES.filter((item) => !item.primaryMobile);

  const toggleTheme = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle('dark', next);
  };

  return (
    <FocusProvider>
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Điều hướng chính"
        className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white md:flex dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-semibold tracking-tight">
            <LayoutGrid className="h-4 w-4 text-slate-700 dark:text-slate-300" aria-hidden="true" />
            <span>Personal System</span>
          </div>
          <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
            {user?.email ?? 'Tài khoản cá nhân'}
          </p>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {APP_MODULES.map((mod) => (
            <NavLink
              key={mod.key}
              to={mod.path}
              end={mod.path === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`
              }
            >
              <ModuleIcon moduleKey={mod.key} />
              <span>{mod.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center justify-between border-t border-slate-200 px-3 py-3 dark:border-slate-800">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Chuyển giao diện sáng tối"
            className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span>{darkMode ? 'Sáng' : 'Tối'}</span>
          </button>

          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-xs md:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div>
            <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {activeModule.label}
            </h1>
            <p className="hidden text-xs text-slate-500 sm:block dark:text-slate-400">
              {activeModule.summary}
            </p>
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Chuyển giao diện sáng tối"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              aria-label="Đăng xuất"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <ActiveFocusBar />

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-6">
          <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Điều hướng di động"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white md:hidden dark:border-slate-800 dark:bg-slate-900"
      >
        {primaryMobileModules.map((mod) => (
          <NavLink
            key={mod.key}
            to={mod.path}
            end={mod.path === '/'}
            onClick={() => setDrawerOpen(false)}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium ${
                isActive
                  ? 'text-slate-950 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`
            }
          >
            <ModuleIcon moduleKey={mod.key} className="h-4 w-4" />
            <span>{mod.shortLabel}</span>
          </NavLink>
        ))}

        <button
          type="button"
          onClick={() => setDrawerOpen((prev) => !prev)}
          aria-expanded={drawerOpen}
          className="flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium text-slate-500 dark:text-slate-400"
        >
          {drawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          <span>Thêm</span>
        </button>
      </nav>

      {/* Mobile Secondary Module Sheet */}
      {drawerOpen && (
        <div className="fixed inset-0 z-20 flex items-end bg-slate-950/40 md:hidden" onClick={() => setDrawerOpen(false)}>
          <div
            className="mb-14 w-full rounded-t-2xl border-t border-slate-200 bg-white p-4 shadow-lg dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Các phân hệ khác
            </p>
            <div className="grid grid-cols-2 gap-2">
              {secondaryMobileModules.map((mod) => (
                <NavLink
                  key={mod.key}
                  to={mod.path}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-xs font-medium ${
                      isActive
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
                    }`
                  }
                >
                  <ModuleIcon moduleKey={mod.key} className="h-4 w-4" />
                  <span>{mod.shortLabel}</span>
                </NavLink>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
    </FocusProvider>
  );
}
