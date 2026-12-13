export type AppStyleKey = 'obsidian' | 'nordic' | 'cyber' | 'terracotta';

export interface AppStyleMeta {
  key: AppStyleKey;
  name: string;
  tagline: string;
  darkSwatches: [string, string, string];
  lightSwatches: [string, string, string];
}

export const APP_STYLE_OPTIONS: readonly AppStyleMeta[] = [
  {
    key: 'obsidian',
    name: 'Obsidian & Gold',
    tagline: 'Sang trọng tối giản Thụy Sĩ — sắc nét, kỷ luật cao',
    darkSwatches: ['#060911', '#0E1524', '#F59E0B'],
    lightSwatches: ['#F7F5F0', '#FFFFFF', '#0F172A'],
  },
  {
    key: 'nordic',
    name: 'Nordic Forest',
    tagline: 'Tối giản Bắc Âu — dịu mắt, tĩnh lặng cho làm việc sâu',
    darkSwatches: ['#0B1210', '#121C19', '#34D399'],
    lightSwatches: ['#F4F6F3', '#FCFDFC', '#1B5E4A'],
  },
  {
    key: 'cyber',
    name: 'Cyber Glass',
    tagline: 'Kính mờ công nghệ cực quang — hiện đại, nổi khối',
    darkSwatches: ['#050814', '#0F172D', '#38BDF8'],
    lightSwatches: ['#EEF3F9', '#FFFFFF', '#0284C7'],
  },
  {
    key: 'terracotta',
    name: 'Terracotta Studio',
    tagline: 'Tạp chí nghệ thuật ấm áp — giàu cảm hứng viết & học',
    darkSwatches: ['#120E0C', '#1C1613', '#FB923C'],
    lightSwatches: ['#F6F1EA', '#FFFDF9', '#C2410C'],
  },
];

const STYLE_STORAGE_KEY = 'kychu-style';
const THEME_STORAGE_KEY = 'kychu-theme';
export const STYLE_CHANGE_EVENT = 'kychu-style-changed';

export function isValidAppStyle(raw: unknown): raw is AppStyleKey {
  return raw === 'obsidian' || raw === 'nordic' || raw === 'cyber' || raw === 'terracotta';
}

export function loadAppStyle(): AppStyleKey {
  if (typeof window === 'undefined') return 'obsidian';
  try {
    const saved = window.localStorage.getItem(STYLE_STORAGE_KEY);
    return isValidAppStyle(saved) ? saved : 'obsidian';
  } catch {
    return 'obsidian';
  }
}

export function applyAppStyleToDocument(style: AppStyleKey): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.style = style;
}

export function saveAppStyle(style: AppStyleKey): void {
  const safe: AppStyleKey = isValidAppStyle(style) ? style : 'obsidian';
  applyAppStyleToDocument(safe);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STYLE_STORAGE_KEY, safe);
    window.dispatchEvent(new CustomEvent(STYLE_CHANGE_EVENT, { detail: safe }));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDarkModePreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light') return false;
    if (saved === 'dark') return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return true;
  }
}

export function saveDarkModePreference(dark: boolean): void {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', dark);
  }
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, dark ? 'dark' : 'light');
    window.dispatchEvent(new CustomEvent(STYLE_CHANGE_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function initThemeBeforeRender(): void {
  if (typeof window === 'undefined') return;
  const dark = loadDarkModePreference();
  document.documentElement.classList.toggle('dark', dark);
  applyAppStyleToDocument(loadAppStyle());
}
