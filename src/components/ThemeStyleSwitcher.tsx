import { useEffect, useState } from 'react';
import { Check, Moon, Palette, Sun } from 'lucide-react';
import {
  APP_STYLE_OPTIONS,
  STYLE_CHANGE_EVENT,
  loadAppStyle,
  loadDarkModePreference,
  saveAppStyle,
  saveDarkModePreference,
  type AppStyleKey,
} from '../lib/themeStudio';

function useThemeStudioState() {
  const [style, setStyle] = useState<AppStyleKey>(() => loadAppStyle());
  const [dark, setDark] = useState<boolean>(() => loadDarkModePreference());

  useEffect(() => {
    const sync = () => {
      setStyle(loadAppStyle());
      setDark(loadDarkModePreference());
    };
    window.addEventListener(STYLE_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(STYLE_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return {
    style,
    dark,
    selectStyle: (next: AppStyleKey) => {
      setStyle(next);
      saveAppStyle(next);
    },
    selectDark: (next: boolean) => {
      setDark(next);
      saveDarkModePreference(next);
    },
  };
}

export function ThemeStudioHeaderButton() {
  const { style, dark, selectStyle, selectDark } = useThemeStudioState();
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Chọn phong cách giao diện (Theme Studio)"
        title="Đổi phong cách giao diện (4 phong cách × Sáng/Tối)"
        className={`rounded-full border p-1.5 transition ${
          open
            ? 'theme-accent-pill'
            : 'border-stone-200 bg-white/70 text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300'
        }`}
      >
        <Palette className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-label="Chọn nhanh phong cách giao diện"
            className="glass-panel animate-fade-up absolute right-0 top-9 z-40 w-68 rounded-2xl p-3 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-stone-200/70 pb-2 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Theme Studio
              </span>
              <div className="inline-flex rounded-lg border border-stone-200 p-0.5 text-[11px] dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => selectDark(true)}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                    dark ? 'theme-accent-btn' : 'text-slate-500'
                  }`}
                >
                  <Moon className="h-3 w-3" aria-hidden="true" />
                  <span>Tối</span>
                </button>
                <button
                  type="button"
                  onClick={() => selectDark(false)}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                    !dark ? 'theme-accent-btn' : 'text-slate-500'
                  }`}
                >
                  <Sun className="h-3 w-3" aria-hidden="true" />
                  <span>Sáng</span>
                </button>
              </div>
            </div>

            <div className="mt-2 space-y-1.5">
              {APP_STYLE_OPTIONS.map((opt) => {
                const active = style === opt.key;
                const swatches = dark ? opt.darkSwatches : opt.lightSwatches;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      selectStyle(opt.key);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                      active
                        ? 'theme-accent-pill font-semibold'
                        : 'border-transparent hover:bg-stone-100/80 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{opt.name}</p>
                      <p className="truncate text-[10px] opacity-75">{opt.tagline}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {swatches.map((hex) => (
                        <span
                          key={hex}
                          className="h-3 w-3 rounded-full border border-black/15 dark:border-white/20"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function ThemeStudioSettingsCard() {
  const { style, dark, selectStyle, selectDark } = useThemeStudioState();

  return (
    <section className="glass-panel animate-fade-up max-w-2xl rounded-2xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <Palette className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
            <span>Theme Studio — Phong cách giao diện (8 diện mạo)</span>
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Đổi trực tiếp giữa 4 phong cách thẩm mỹ kết hợp chế độ Sáng / Tối mà không cần tải lại trang.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-stone-200 p-1 text-xs dark:border-slate-700">
          <button
            type="button"
            onClick={() => selectDark(true)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 font-semibold transition ${
              dark ? 'theme-accent-btn' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tối</span>
          </button>
          <button
            type="button"
            onClick={() => selectDark(false)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 font-semibold transition ${
              !dark ? 'theme-accent-btn' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sáng</span>
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {APP_STYLE_OPTIONS.map((opt) => {
          const active = style === opt.key;
          const swatches = dark ? opt.darkSwatches : opt.lightSwatches;
          return (
            <button
              key={opt.key}
              type="button"
              aria-pressed={active}
              onClick={() => selectStyle(opt.key)}
              className={`motion-card flex flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
                active
                  ? 'theme-accent-pill'
                  : 'border-stone-200/80 bg-white/60 text-slate-800 hover:border-stone-300 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold">{opt.name}</p>
                  <p className="mt-0.5 text-[11px] opacity-80">{opt.tagline}</p>
                </div>
                {active && (
                  <span className="theme-accent-btn inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full">
                    <Check className="h-3 w-3" aria-hidden="true" />
                  </span>
                )}
              </div>

              <div className="mt-3 flex items-center gap-1.5">
                {swatches.map((hex) => (
                  <span
                    key={hex}
                    className="h-5 flex-1 rounded-lg border border-black/10 dark:border-white/15"
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                ))}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
