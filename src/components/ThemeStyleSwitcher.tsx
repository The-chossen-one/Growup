import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Moon, Palette, RotateCcw, SlidersHorizontal, Sun, X } from 'lucide-react';
import {
  ACCENT_PRESET_HEXES, APP_STYLE_OPTIONS, AURA_SURFACE_OPTIONS, STYLE_CHANGE_EVENT,
  loadAppStyle, loadDarkModePreference, loadThemeCustomOptions,
  resetThemeToDefault, saveAppStyle, saveDarkModePreference, saveThemeCustomOptions,
  type AppStyleKey, type DensityPreset, type FontPreset,
  type RadiusPreset, type SurfacePattern, type ThemeCustomOptions,
} from '../lib/themeStudio';
import { pushToast } from './ToastHost';

const RADIUS_OPTS: { key: RadiusPreset; label: string }[] = [
  { key: 'sharp', label: 'Sắc nét' }, { key: 'balanced', label: 'Cân bằng' }, { key: 'soft', label: 'Bo mềm' },
];
const FONT_OPTS: { key: FontPreset; label: string }[] = [
  { key: 'sans', label: 'Hiện đại' }, { key: 'serif', label: 'Tạp chí' }, { key: 'mono', label: 'Kỹ thuật' },
];
const DENSITY_OPTS: { key: DensityPreset; label: string }[] = [
  { key: 'comfortable', label: 'Thoáng' }, { key: 'compact', label: 'Gọn' },
];
const PATTERN_OPTS: { key: SurfacePattern; label: string }[] = [
  { key: 'dots', label: 'Lưới chấm' }, { key: 'aurora', label: 'Cực quang' }, { key: 'clean', label: 'Phẳng mịn' },
];

function useThemeStudioState() {
  const [style, setStyle] = useState<AppStyleKey>(() => loadAppStyle());
  const [dark, setDark] = useState<boolean>(() => loadDarkModePreference());
  const [custom, setCustom] = useState<ThemeCustomOptions>(() => loadThemeCustomOptions());

  useEffect(() => {
    const sync = () => {
      setStyle(loadAppStyle());
      setDark(loadDarkModePreference());
      setCustom(loadThemeCustomOptions());
    };
    window.addEventListener(STYLE_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(STYLE_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return {
    style, dark, custom,
    selectStyle: (next: AppStyleKey) => { setStyle(next); saveAppStyle(next); },
    selectDark: (next: boolean) => { setDark(next); saveDarkModePreference(next); },
    updateCustom: (patch: Partial<ThemeCustomOptions>) => setCustom(saveThemeCustomOptions(patch)),
    resetAll: () => { resetThemeToDefault(); setStyle('obsidian'); setCustom(loadThemeCustomOptions()); },
  };
}

function ModeToggle({ dark, onSelect, compact = false }: { dark: boolean; onSelect: (d: boolean) => void; compact?: boolean }) {
  const pad = compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';
  const iconCls = compact ? 'h-3 w-3' : 'h-3.5 w-3.5';
  return (
    <div className="inline-flex rounded-xl border border-stone-200 p-0.5 dark:border-slate-700">
      <button type="button" onClick={() => onSelect(true)} className={`inline-flex items-center gap-1 rounded-lg font-semibold transition ${pad} ${dark ? 'theme-accent-btn' : 'text-slate-600 dark:text-slate-300'}`}>
        <Moon className={iconCls} aria-hidden="true" />
        <span>Tối</span>
      </button>
      <button type="button" onClick={() => onSelect(false)} className={`inline-flex items-center gap-1 rounded-lg font-semibold transition ${pad} ${!dark ? 'theme-accent-btn' : 'text-slate-600 dark:text-slate-300'}`}>
        <Sun className={iconCls} aria-hidden="true" />
        <span>Sáng</span>
      </button>
    </div>
  );
}

export function ThemeStudioHeaderButton() {
  const { style, dark, custom, selectStyle, selectDark, updateCustom } = useThemeStudioState();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const modal = open && typeof document !== 'undefined' ? createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs md:items-start md:justify-end md:bg-transparent md:pt-16 md:pr-6 md:backdrop-blur-none"
      onClick={() => setOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chọn nhanh phong cách giao diện"
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-up flex max-h-[82dvh] w-full max-w-sm flex-col rounded-2xl border border-stone-200/90 bg-white/95 p-3.5 text-slate-900 shadow-2xl backdrop-blur-xl md:w-80 dark:border-slate-700/90 dark:bg-[#0D1424]/95 dark:text-slate-100"
      >
        <div className="flex items-center justify-between gap-2 border-b border-stone-200/80 pb-2.5 dark:border-slate-800">
          <span className="truncate text-xs font-semibold">AURA 2.0 • Theme Studio</span>
          <div className="flex shrink-0 items-center gap-1.5">
            <ModeToggle dark={dark} onSelect={selectDark} compact />
            <button type="button" onClick={() => setOpen(false)} aria-label="Đóng bảng chọn giao diện" className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-stone-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl border border-stone-200/80 p-1 text-[11px] dark:border-slate-800">
          {AURA_SURFACE_OPTIONS.map((a) => (
            <button
              key={a.key}
              type="button"
              onClick={() => { updateCustom({ aura: a.key }); pushToast(`Đã chuyển bề mặt: ${a.name}`, 'info', true); }}
              className={`rounded-lg px-1.5 py-1.5 font-semibold transition ${custom.aura === a.key ? 'theme-accent-btn' : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'}`}
            >
              {a.key === 'liquid' ? 'Liquid' : a.key === 'swiss' ? 'Swiss' : 'Spatial'}
            </button>
          ))}
        </div>

        <div className="mt-2.5 min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5 md:max-h-72">
          {APP_STYLE_OPTIONS.map((opt) => {
            const active = style === opt.key;
            const swatches = dark ? opt.darkSwatches : opt.lightSwatches;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => { selectStyle(opt.key); setOpen(false); }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${active ? 'theme-accent-pill font-semibold' : 'border-transparent hover:bg-stone-100/80 dark:hover:bg-slate-800/70'}`}
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold">{opt.name}</p>
                  <p className="truncate text-[10px] opacity-75">{opt.tagline}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {swatches.map((hex) => (
                    <span key={hex} className="h-3 w-3 rounded-full border border-black/15 dark:border-white/20" style={{ backgroundColor: hex }} />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
        <p className="mt-2.5 border-t border-stone-200/80 pt-2 text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
          Vào <strong>Cài đặt</strong> để tùy biến màu nhấn tự do, độ bo góc, phông chữ và hình nền động.
        </p>
      </div>
    </div>,
    document.body,
  ) : null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Chọn phong cách giao diện (Theme Studio)"
        title="Đổi nhanh AURA 2.0 & 9 bộ màu"
        className={`rounded-full border p-1.5 transition ${open ? 'theme-accent-pill' : 'border-stone-200 bg-white/70 text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300'}`}
      >
        <Palette className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {modal}
    </div>
  );
}

export function ThemeStudioSettingsCard() {
  const { style, dark, custom, selectStyle, selectDark, updateCustom, resetAll } = useThemeStudioState();

  return (
    <section className="glass-panel animate-fade-up max-w-3xl rounded-2xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <Palette className="h-4 w-4" style={{ color: 'var(--accent-ring)' }} aria-hidden="true" />
            <span>Theme Studio Pro — 18 diện mạo & Tùy biến tự do</span>
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Chọn 1 trong 9 bộ giao diện kết hợp Sáng/Tối, sau đó tinh chỉnh màu nhấn, độ bo góc, phông chữ và nền theo gu riêng.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <ModeToggle dark={dark} onSelect={selectDark} />
          <button
            type="button"
            onClick={resetAll}
            title="Khôi phục giao diện mặc định"
            className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Mặc định</span>
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {AURA_SURFACE_OPTIONS.map((a) => {
          const active = custom.aura === a.key;
          return (
            <button key={a.key} type="button" aria-pressed={active} onClick={() => { updateCustom({ aura: a.key }); pushToast(`Đã bật kiến trúc ${a.name}`, 'info', true); }} className={`motion-card rounded-xl border p-3 text-left transition ${active ? 'theme-accent-pill' : 'border-stone-200/80 bg-white/60 text-slate-800 hover:border-stone-300 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-200'}`}>
              <div className="flex items-center justify-between gap-1">
                <p className="text-xs font-bold">{a.name}</p>
                {active && <span className="theme-accent-btn inline-flex h-4 w-4 items-center justify-center rounded-full"><Check className="h-2.5 w-2.5" aria-hidden="true" /></span>}
              </div>
              <p className="mt-1 text-[10px] opacity-80">{a.tagline}</p>
            </button>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {APP_STYLE_OPTIONS.map((opt) => {
          const active = style === opt.key;
          const swatches = dark ? opt.darkSwatches : opt.lightSwatches;
          return (
            <button
              key={opt.key}
              type="button"
              aria-pressed={active}
              onClick={() => selectStyle(opt.key)}
              className={`motion-card flex flex-col justify-between rounded-xl border p-3 text-left transition ${active ? 'theme-accent-pill' : 'border-stone-200/80 bg-white/60 text-slate-800 hover:border-stone-300 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-200'}`}
            >
              <div className="flex items-start justify-between gap-1.5">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold">{opt.name}</p>
                  <p className="mt-0.5 line-clamp-2 text-[10px] opacity-80">{opt.tagline}</p>
                </div>
                {active && (
                  <span className="theme-accent-btn inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full">
                    <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  </span>
                )}
              </div>
              <div className="mt-2.5 flex items-center gap-1">
                {swatches.map((hex) => (
                  <span key={hex} className="h-4 flex-1 rounded-md border border-black/10 dark:border-white/15" style={{ backgroundColor: hex }} title={hex} />
                ))}
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-5 space-y-4 border-t border-stone-200/80 pt-4 dark:border-slate-800">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Tùy biến nâng cao</span>
        </p>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Màu nhấn tùy chọn</span>
            <span className="font-mono text-[11px] text-slate-500">{custom.accentHex ?? 'Theo Theme'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => updateCustom({ accentHex: null })}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${custom.accentHex === null ? 'theme-accent-pill' : 'border-stone-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}
            >
              Mặc định Theme
            </button>
            {ACCENT_PRESET_HEXES.map((item) => (
              <button
                key={item.hex}
                type="button"
                title={item.label}
                aria-label={`Chọn màu nhấn ${item.label}`}
                onClick={() => updateCustom({ accentHex: item.hex })}
                className={`h-6 w-6 rounded-full border-2 transition hover:scale-110 ${custom.accentHex === item.hex ? 'scale-110 border-slate-900 dark:border-white' : 'border-black/15 dark:border-white/20'}`}
                style={{ backgroundColor: item.hex }}
              />
            ))}
            <label title="Chọn màu tùy ý" className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200">
              <input
                type="color"
                aria-label="Bảng chọn màu nhấn tự do"
                value={custom.accentHex ?? '#F59E0B'}
                onChange={(e) => updateCustom({ accentHex: e.target.value.toUpperCase() })}
                className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span>Tự chọn</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(
            [
              { label: 'Độ bo góc thẻ', value: custom.radius, items: RADIUS_OPTS, field: 'radius' },
              { label: 'Kiểu chữ (Typography)', value: custom.font, items: FONT_OPTS, field: 'font' },
              { label: 'Mật độ hiển thị', value: custom.density, items: DENSITY_OPTS, field: 'density' },
              { label: 'Họa tiết nền', value: custom.pattern, items: PATTERN_OPTS, field: 'pattern' },
            ] as const
          ).map((group) => (
            <div key={group.field}>
              <p className="mb-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">{group.label}</p>
              <div className="inline-flex w-full rounded-xl border border-stone-200 p-1 text-xs dark:border-slate-800">
                {group.items.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={group.value === item.key}
                    onClick={() => updateCustom({ [group.field]: item.key })}
                    className={`flex-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${group.value === item.key ? 'theme-accent-btn' : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'}`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
