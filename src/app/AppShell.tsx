import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Compass,
  Flame,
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
import { DEFAULT_TIMEZONE } from '../lib/timezone';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { useAuth } from '../features/auth/AuthContext';
import { ActiveFocusBar } from '../features/focus/ActiveFocusBar';
import { FocusProvider } from '../features/focus/useRealtimeFocus';

const SIDEBAR_GROUPS: { label: string; keys: ModuleKey[] }[] = [
  { label: 'Điều hành', keys: ['today', 'schedule', 'focus'] },
  { label: 'Tài nguyên', keys: ['finance', 'habits', 'notes'] },
  { label: 'AI & Đối soát', keys: ['ai', 'review', 'settings'] },
];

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

function getInitialDarkMode(): boolean {
  if (typeof window === 'undefined') return true;
  const saved = window.localStorage.getItem('kychu-theme');
  if (saved === 'light') return false;
  if (saved === 'dark') return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(getInitialDarkMode);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    window.localStorage.setItem('kychu-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const activeModule =
    APP_MODULES.find((item) => item.path === location.pathname) ?? APP_MODULES[0];
  const primaryMobileModules = APP_MODULES.filter((item) => item.primaryMobile);
  const secondaryMobileModules = APP_MODULES.filter((item) => !item.primaryMobile);
  const moduleByKey = new Map(APP_MODULES.map((m) => [m.key, m]));

  const todayDisplay = new Intl.DateTimeFormat('vi-VN', {
    timeZone: DEFAULT_TIMEZONE,
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  }).format(new Date());

  return (
    <FocusProvider>
      <div className="bg-cockpit-grid flex min-h-screen bg-[#F6F5F0] text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
        {/* Desktop Sidebar */}
        <aside
          aria-label="Điều hướng chính"
          className="hidden w-64 shrink-0 flex-col border-r border-stone-200/90 bg-white md:flex dark:border-slate-800/90 dark:bg-[#0E1422]"
        >
          <div className="border-b border-stone-200/80 px-5 py-4 dark:border-slate-800/80">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-amber-300 dark:bg-amber-400/15 dark:text-amber-300">
                <Compass className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold tracking-tight">Ky Chu OS</p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {user?.email ?? 'Tài khoản cá nhân'}
                </p>
              </div>
            </div>
          </div>

          <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
            {SIDEBAR_GROUPS.map((group) => (
              <div key={group.label}>
                <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {group.label}
                </p>
                <div className="space-y-0.5">
                  {group.keys.map((key) => {
                    const mod = moduleByKey.get(key);
                    if (!mod) return null;
                    return (
                      <NavLink
                        key={mod.key}
                        to={mod.path}
                        end={mod.path === '/'}
                        className={({ isActive }) =>
                          `flex items-center gap-3 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                            isActive
                              ? 'border-amber-500/30 bg-amber-500/12 text-amber-900 dark:border-amber-400/25 dark:bg-amber-400/12 dark:text-amber-200'
                              : 'border-transparent text-slate-600 hover:bg-stone-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                          }`
                        }
                      >
                        <ModuleIcon moduleKey={mod.key} />
                        <span>{mod.label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className="flex items-center justify-between border-t border-stone-200/80 px-3 py-3 dark:border-slate-800/80">
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label="Chuyển giao diện sáng tối"
              className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4" />}
              <span>{darkMode ? 'Sáng' : 'Tối'}</span>
            </button>

            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <div className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
          <header className="sticky top-0 z-20 flex items-center justify-between border-b border-stone-200/90 bg-white/95 px-4 py-3 md:px-6 dark:border-slate-800/90 dark:bg-[#0E1422]/95">
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {activeModule.label}
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block dark:text-slate-400">
                {activeModule.summary}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="num-tabular hidden items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 sm:inline-flex dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                <span>{todayDisplay}</span>
              </span>

              <div className="flex items-center gap-1 md:hidden">
                <button
                  type="button"
                  onClick={() => setDarkMode((prev) => !prev)}
                  aria-label="Chuyển giao diện sáng tối"
                  className="rounded-lg p-2 text-slate-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {darkMode ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  aria-label="Đăng xuất"
                  className="rounded-lg p-2 text-slate-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          </header>

          <ActiveFocusBar />

          <main className="animate-fade-up mx-auto w-full max-w-6xl flex-1 p-4 md:p-6">
            <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>
          </main>
        </div>

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="Điều hướng di động"
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-stone-200 bg-white md:hidden dark:border-slate-800 dark:bg-[#0E1422]"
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
                    ? 'text-amber-700 dark:text-amber-300'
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

        {/* Mobile Secondary Sheet */}
        {drawerOpen && (
          <div
            className="fixed inset-0 z-20 flex items-end bg-slate-950/50 md:hidden"
            onClick={() => setDrawerOpen(false)}
          >
            <div
              className="mb-14 w-full rounded-t-2xl border-t border-stone-200 bg-white p-4 shadow-lg dark:border-slate-800 dark:bg-[#0E1422]"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Các phân hệ khác
              </p>
              <div className="grid grid-cols-2 gap-2">
                {secondaryMobileModules.map((mod) => (
                  <NavLink
                    key={mod.key}
                    to={mod.path}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-medium ${
                        isActive
                          ? 'border-amber-500/40 bg-amber-500/12 text-amber-900 dark:border-amber-400/30 dark:text-amber-200'
                          : 'border-stone-200 bg-stone-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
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
