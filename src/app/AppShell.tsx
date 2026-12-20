import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3, CalendarClock, CheckCircle2, Compass, Eye, EyeOff, HelpCircle,
  Lock, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Plus, Settings, Sparkles, Sun, Timer, Wallet, X, type LucideIcon,
} from 'lucide-react';
import { APP_MODULES } from './modules';
import { preloadModule } from './routePreload';
import type { ModuleDefinition, ModuleKey } from '../lib/types';
import { DEFAULT_TIMEZONE } from '../lib/timezone';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { OfflineBannerNotice, OfflineStatusPill } from '../components/OfflineStatusBar';
import { PrivacyProvider, usePrivacy } from '../components/PrivacyContext';
import { QuickCaptureModal, triggerQuickCaptureModal } from '../components/QuickCaptureModal';
import { ScheduleAlarmHost } from '../components/ScheduleAlarmHost';
import { ThemeStudioHeaderButton } from '../components/ThemeStyleSwitcher';
import { ToastHost } from '../components/ToastHost';
import { WallpaperBackdrop } from '../components/WallpaperBackdrop';
import {
  STYLE_CHANGE_EVENT,
  loadDarkModePreference,
  saveDarkModePreference,
} from '../lib/themeStudio';
import { useAuth } from '../features/auth/AuthContext';
import { ActiveFocusBar } from '../features/focus/ActiveFocusBar';
import { FocusProvider } from '../features/focus/useRealtimeFocus';

const SIDEBAR_GROUPS: { label: string; keys: ModuleKey[] }[] = [
  { label: 'Điều hành', keys: ['today', 'schedule', 'focus'] },
  { label: 'Tài chính & AI', keys: ['finance', 'ai'] },
  { label: 'Đối soát & Cài đặt', keys: ['review', 'settings'] },
];

const MODULE_ICONS: Record<ModuleKey, LucideIcon> = {
  today: CheckCircle2, schedule: CalendarClock, focus: Timer,
  finance: Wallet, ai: Sparkles, review: BarChart3, settings: Settings,
};

const PRIMARY_MOBILE_MODULES = APP_MODULES.filter((item) => item.primaryMobile);
const SECONDARY_MOBILE_MODULES = APP_MODULES.filter((item) => !item.primaryMobile);
const MODULE_BY_KEY = new Map<ModuleKey, ModuleDefinition>(APP_MODULES.map((m) => [m.key, m]));
const TODAY_DATE_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  timeZone: DEFAULT_TIMEZONE,
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
});

function ModuleIcon({ moduleKey, className }: { moduleKey: ModuleKey; className?: string }) {
  const Icon = MODULE_ICONS[moduleKey];
  return <Icon className={className ?? 'h-4 w-4 shrink-0'} aria-hidden="true" />;
}

function ModuleGuideBanner({
  mod, isCurrentPath, onOpen, onClose,
}: { mod: ModuleDefinition; isCurrentPath: boolean; onOpen: () => void; onClose: () => void }) {
  return (
    <aside aria-label={`Ghi chú hướng dẫn ${mod.label}`} className="glass-panel animate-fade-up mb-5 rounded-2xl border-amber-400/50 p-4 dark:border-amber-400/30">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300">
            <ModuleIcon moduleKey={mod.key} className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Ghi chú hướng dẫn: {mod.label}</p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">{mod.guide.purpose}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {!isCurrentPath && (
            <button type="button" onClick={onOpen} className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 dark:bg-amber-400 dark:text-slate-950">
              Mở mục này
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Đóng ghi chú hướng dẫn" className="rounded-lg p-1 text-slate-400 hover:bg-stone-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <ol className="mt-3 grid grid-cols-1 gap-2 text-xs text-slate-700 sm:grid-cols-3 dark:text-slate-300">
        {mod.guide.steps.map((step, idx) => (
          <li key={step} className="rounded-xl border border-stone-200/80 bg-white/60 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/50">
            <span className="font-semibold text-amber-700 dark:text-amber-300">Bước {idx + 1}: </span>
            {step}
          </li>
        ))}
      </ol>
      <p className="mt-2.5 text-[11px] text-slate-600 dark:text-slate-400">
        <strong className="text-amber-700 dark:text-amber-300">Mẹo:</strong> {mod.guide.tip}
      </p>
    </aside>
  );
}

function PrivacyHeaderControls() {
  const { hideAmounts, toggleHideAmounts, hasPin, lockNow } = usePrivacy();
  return (
    <>
      <button
        type="button"
        onClick={toggleHideAmounts}
        aria-label={hideAmounts ? 'Hiện số tiền' : 'Ẩn số tiền'}
        title={hideAmounts ? 'Hiện số tiền' : 'Ẩn nhanh toàn bộ số tiền (*** đ)'}
        className={`rounded-full border p-1.5 transition ${
          hideAmounts
            ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
            : 'border-stone-200 bg-white/70 text-slate-500 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-400'
        }`}
      >
        {hideAmounts ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
      {hasPin && (
        <button
          type="button"
          onClick={lockNow}
          aria-label="Khóa màn hình bằng mã PIN"
          title="Khóa riêng tư ngay"
          className="rounded-full border border-stone-200 bg-white/70 p-1.5 text-slate-500 transition hover:text-amber-700 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-400 dark:hover:text-amber-300"
        >
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [guideKey, setGuideKey] = useState<ModuleKey | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(() => loadDarkModePreference());
  const [sidebarSlim, setSidebarSlim] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('novalife-sidebar-slim') === '1';
  });

  const toggleSidebarSlim = () => {
    const next = !sidebarSlim;
    setSidebarSlim(next);
    try {
      window.localStorage.setItem('novalife-sidebar-slim', next ? '1' : '0');
    } catch { /* ignore */ }
  };

  useEffect(() => {
    const syncDark = () => setDarkMode(loadDarkModePreference());
    window.addEventListener(STYLE_CHANGE_EVENT, syncDark);
    window.addEventListener('storage', syncDark);
    return () => {
      window.removeEventListener(STYLE_CHANGE_EVENT, syncDark);
      window.removeEventListener('storage', syncDark);
    };
  }, []);

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    saveDarkModePreference(next);
  };

  const activeModule = APP_MODULES.find((item) => item.path === location.pathname) ?? APP_MODULES[0];
  const isSecondaryMobileRoute = SECONDARY_MOBILE_MODULES.some((mod) => mod.path === location.pathname);
  const activeGuideMod = guideKey ? MODULE_BY_KEY.get(guideKey) ?? null : null;
  const toggleGuide = (key: ModuleKey) => setGuideKey((prev) => (prev === key ? null : key));
  const todayDisplay = TODAY_DATE_FORMATTER.format(new Date());

  useEffect(() => {
    setGuideKey(null);
    setConfirmSignOut(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) {
      setConfirmSignOut(false);
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  return (
    <PrivacyProvider>
    <FocusProvider>
      <WallpaperBackdrop />
      <div className="bg-cockpit-grid relative z-10 flex min-h-screen text-slate-900 dark:text-slate-100">
        <aside
          aria-label="Điều hướng chính"
          className={`glass-bar hidden shrink-0 flex-col border-r border-stone-200/80 transition-[width] duration-200 md:flex dark:border-slate-800/80 ${
            sidebarSlim ? 'w-20' : 'w-68'
          }`}
        >
          <div className={`flex items-center border-b border-stone-200/80 py-4 dark:border-slate-800/80 ${sidebarSlim ? 'justify-center px-2' : 'justify-between gap-2 px-4'}`}>
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="theme-accent-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                <Compass className="h-4 w-4" aria-hidden="true" />
              </div>
              {!sidebarSlim && (
                <div className="min-w-0">
                  <p className="text-sm font-semibold tracking-tight">NovaLife</p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{user?.email ?? 'Tài khoản cá nhân'}</p>
                </div>
              )}
            </div>
            {!sidebarSlim && (
              <button
                type="button"
                onClick={toggleSidebarSlim}
                aria-label="Thu gọn thanh bên"
                title="Thu gọn thanh bên để mở rộng không gian Bento"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-stone-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
            {SIDEBAR_GROUPS.map((group) => (
              <div key={group.label}>
                {!sidebarSlim && (
                  <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {group.label}
                  </p>
                )}
                <div className="space-y-0.5">
                  {group.keys.map((key) => {
                    const mod = MODULE_BY_KEY.get(key);
                    if (!mod) return null;
                    const guideActive = guideKey === mod.key;
                    return (
                      <div key={mod.key} className="flex items-center gap-1">
                        <NavLink
                          to={mod.path}
                          end={mod.path === '/'}
                          title={mod.label}
                          onMouseEnter={() => preloadModule(mod.key)}
                          onFocus={() => preloadModule(mod.key)}
                          className={({ isActive }) =>
                            `flex min-h-[40px] min-w-0 flex-1 items-center rounded-xl border text-xs font-medium transition ${
                              sidebarSlim ? 'justify-center px-2' : 'gap-2.5 px-2.5'
                            } ${
                              isActive
                                ? 'theme-accent-pill'
                                : 'border-transparent text-slate-600 hover:bg-stone-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                            }`
                          }
                        >
                          <ModuleIcon moduleKey={mod.key} />
                          {!sidebarSlim && <span className="truncate">{mod.label}</span>}
                        </NavLink>
                        {!sidebarSlim && (
                          <button
                            type="button"
                            onClick={() => toggleGuide(mod.key)}
                            aria-label={`Ghi chú hướng dẫn ${mod.label}`}
                            aria-pressed={guideActive}
                            title={`Ghi chú hướng dẫn ${mod.label}`}
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${guideActive ? 'theme-accent-pill border' : 'text-slate-400 hover:bg-stone-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200'}`}
                          >
                            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className={`flex border-t border-stone-200/80 px-3 py-3 dark:border-slate-800/80 ${sidebarSlim ? 'flex-col items-center gap-1.5' : 'items-center justify-between'}`}>
            {sidebarSlim && (
              <button
                type="button"
                onClick={toggleSidebarSlim}
                aria-label="Mở rộng thanh bên"
                title="Mở rộng thanh bên"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <button type="button" onClick={toggleDarkMode} aria-label="Chuyển giao diện sáng tối" title={darkMode ? 'Chuyển sang Sáng' : 'Chuyển sang Tối'} className="inline-flex min-h-[38px] items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800">
              {darkMode ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4" />}
              {!sidebarSlim && <span>{darkMode ? 'Sáng' : 'Tối'}</span>}
            </button>
            <button type="button" onClick={() => void signOut()} aria-label="Đăng xuất" title="Đăng xuất" className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {!sidebarSlim && <span>Đăng xuất</span>}
            </button>
          </div>
        </aside>

        <div className="pb-safe-dock flex min-w-0 flex-1 flex-col md:pb-0">
          <header className="glass-bar pt-safe-top sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-stone-200/80 px-3.5 pb-2.5 md:px-6 md:py-3 dark:border-slate-800/80">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="truncate text-[15px] font-semibold tracking-tight text-slate-900 sm:text-base dark:text-slate-100">{activeModule.label}</h1>
                <button
                  type="button"
                  onClick={() => toggleGuide(activeModule.key)}
                  aria-label={`Hướng dẫn ${activeModule.label}`}
                  aria-expanded={guideKey === activeModule.key}
                  className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition active:scale-95 ${
                    guideKey === activeModule.key
                      ? 'theme-accent-pill'
                      : 'border-stone-200 bg-white/70 text-slate-500 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <HelpCircle className="h-3.5 w-3.5 sm:h-3 sm:w-3" aria-hidden="true" />
                  <span className="hidden sm:inline">Hướng dẫn</span>
                </button>
              </div>
              <p className="hidden truncate text-xs text-slate-500 sm:block dark:text-slate-400">{activeModule.summary}</p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={triggerQuickCaptureModal}
                aria-label="Ghi nhận nhanh"
                title="Ghi nhận nhanh (Ctrl + K)"
                className="theme-accent-btn inline-flex min-h-[34px] items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition active:scale-95"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Nhanh</span>
                <kbd className="hidden rounded bg-white/15 px-1 font-mono text-[10px] md:inline dark:bg-slate-950/15">⌘K</kbd>
              </button>
              <ThemeStudioHeaderButton />
              <PrivacyHeaderControls />
              <OfflineStatusPill />
              <span className="num-tabular hidden items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 sm:inline-flex dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <span>{todayDisplay}</span>
              </span>
            </div>
          </header>

          <OfflineBannerNotice />
          <ActiveFocusBar />

          <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-3.5 sm:p-4 md:p-6">
            {activeGuideMod && (
              <ModuleGuideBanner
                mod={activeGuideMod}
                isCurrentPath={activeGuideMod.path === location.pathname}
                onOpen={() => {
                  navigate(activeGuideMod.path);
                  setGuideKey(null);
                }}
                onClose={() => setGuideKey(null)}
              />
            )}
            <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>
          </main>
        </div>

        <nav aria-label="Điều hướng di động" className="glass-bar bottom-safe-dock fixed inset-x-2.5 z-50 grid grid-cols-5 rounded-2xl border border-stone-200/80 p-1 shadow-lg md:hidden dark:border-slate-800/80">
          {PRIMARY_MOBILE_MODULES.map((mod) => (
            <NavLink
              key={mod.key}
              to={mod.path}
              end={mod.path === '/'}
              onClick={() => setDrawerOpen(false)}
              className={({ isActive }) =>
                `flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl border py-1 text-[11px] font-medium transition active:scale-95 ${
                  isActive
                    ? 'theme-accent-pill'
                    : 'border-transparent text-slate-500 dark:text-slate-400'
                }`
              }
            >
              <ModuleIcon moduleKey={mod.key} className="h-4 w-4" />
              <span className="leading-tight">{mod.shortLabel}</span>
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            aria-expanded={drawerOpen}
            className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl border py-1 text-[11px] font-medium transition-colors md:active:scale-95 ${
              drawerOpen || isSecondaryMobileRoute
                ? 'theme-accent-pill'
                : 'border-transparent text-slate-500 dark:text-slate-400'
            }`}
          >
            {drawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            <span className="leading-tight">Thêm</span>
          </button>
        </nav>

        {drawerOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Các phân hệ khác và tùy chọn nhanh"
            className="fixed inset-0 z-40 flex items-end bg-slate-950/50 md:hidden"
            onClick={() => setDrawerOpen(false)}
          >
            <div className="sheet-slide-up mb-[calc(5.25rem+env(safe-area-inset-bottom))] w-full rounded-t-3xl border-t border-stone-200 bg-white px-4 pt-3 pb-4 shadow-xl dark:border-slate-800 dark:bg-[#0E1422]" onClick={(e) => e.stopPropagation()}>
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-stone-300 dark:bg-slate-700" aria-hidden="true" />
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Các phân hệ khác &amp; Tùy chọn nhanh
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SECONDARY_MOBILE_MODULES.map((mod) => (
                  <div key={mod.key} className="flex items-center gap-1.5">
                    <NavLink
                      to={mod.path}
                      onClick={() => setDrawerOpen(false)}
                      className={({ isActive }) =>
                        `flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-medium active:scale-[0.99] ${isActive ? 'theme-accent-pill' : 'border-stone-200 bg-stone-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'}`
                      }
                    >
                      <ModuleIcon moduleKey={mod.key} className="h-4 w-4" />
                      <span className="truncate">{mod.label}</span>
                    </NavLink>
                    <button
                      type="button"
                      aria-label={`Ghi chú hướng dẫn ${mod.label}`}
                      onClick={() => { setGuideKey(mod.key); setDrawerOpen(false); }}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-stone-200 text-slate-500 hover:text-amber-600 dark:border-slate-800 dark:text-slate-400 dark:hover:text-amber-300"
                    >
                      <HelpCircle className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-stone-200/80 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => { toggleDarkMode(); setDrawerOpen(false); }}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-medium text-slate-700 active:scale-95 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                >
                  {darkMode ? <Sun className="h-4 w-4 text-amber-300" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
                  <span>{darkMode ? 'Chế độ Sáng' : 'Chế độ Tối'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!confirmSignOut) {
                      setConfirmSignOut(true);
                      return;
                    }
                    setDrawerOpen(false);
                    setConfirmSignOut(false);
                    void signOut();
                  }}
                  className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                    confirmSignOut
                      ? 'border-rose-600 bg-rose-600 text-white'
                      : 'border-rose-200/80 bg-rose-50/70 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
                  }`}
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>{confirmSignOut ? 'Bấm lại để đăng xuất' : 'Đăng xuất'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
        <ScheduleAlarmHost />
        <QuickCaptureModal />
        <ToastHost />
      </div>
    </FocusProvider>
    </PrivacyProvider>
  );
}
