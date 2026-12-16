export type AppStyleKey =
  | 'obsidian' | 'nordic' | 'cyber' | 'terracotta'
  | 'violet' | 'sakura' | 'ocean' | 'monochrome' | 'matcha';

export type RadiusPreset = 'sharp' | 'balanced' | 'soft';
export type FontPreset = 'sans' | 'serif' | 'mono';
export type DensityPreset = 'compact' | 'comfortable';
export type SurfacePattern = 'dots' | 'aurora' | 'clean';
export type AuraSurfaceMode = 'liquid' | 'swiss' | 'spatial';

export interface ThemeCustomOptions {
  aura: AuraSurfaceMode;
  accentHex: string | null;
  radius: RadiusPreset;
  font: FontPreset;
  density: DensityPreset;
  pattern: SurfacePattern;
}

export const AURA_SURFACE_OPTIONS: readonly {
  key: AuraSurfaceMode;
  name: string;
  tagline: string;
}[] = [
  { key: 'liquid', name: 'Liquid Glass Bento', tagline: 'Kính quang học trong trẻo, nổi khối nhẹ kiểu Apple + Linear' },
  { key: 'swiss', name: 'Swiss Luxury', tagline: 'Tối giản tạp chí Thụy Sĩ, tiêu đề Serif sang trọng, ít nhiễu' },
  { key: 'spatial', name: 'Spatial Cockpit', tagline: 'Không gian VisionOS, ánh sáng viền 3D sâu và hiện đại' },
];

export interface AppStyleMeta {
  key: AppStyleKey;
  name: string;
  tagline: string;
  darkSwatches: [string, string, string];
  lightSwatches: [string, string, string];
}

export const APP_STYLE_OPTIONS: readonly AppStyleMeta[] = [
  { key: 'obsidian', name: 'Obsidian & Gold', tagline: 'Sang trọng tối giản Thụy Sĩ — sắc nét, kỷ luật cao', darkSwatches: ['#060911', '#0E1524', '#F59E0B'], lightSwatches: ['#F7F5F0', '#FFFFFF', '#0F172A'] },
  { key: 'nordic', name: 'Nordic Forest', tagline: 'Tối giản Bắc Âu — dịu mắt, tĩnh lặng cho làm việc sâu', darkSwatches: ['#0B1210', '#121C19', '#34D399'], lightSwatches: ['#F4F6F3', '#FCFDFC', '#1B5E4A'] },
  { key: 'cyber', name: 'Cyber Glass', tagline: 'Kính mờ công nghệ cực quang — hiện đại, nổi khối', darkSwatches: ['#050814', '#0F172D', '#38BDF8'], lightSwatches: ['#EEF3F9', '#FFFFFF', '#0284C7'] },
  { key: 'terracotta', name: 'Terracotta Studio', tagline: 'Tạp chí nghệ thuật ấm áp — giàu cảm hứng viết & học', darkSwatches: ['#120E0C', '#1C1613', '#FB923C'], lightSwatches: ['#F6F1EA', '#FFFDF9', '#C2410C'] },
  { key: 'violet', name: 'Midnight Violet', tagline: 'Tím ngân hà sâu lắng — sáng tạo, tập trung ban đêm', darkSwatches: ['#0B0816', '#161129', '#A78BFA'], lightSwatches: ['#F5F3FA', '#FFFFFF', '#6D28D9'] },
  { key: 'sakura', name: 'Sakura Rose', tagline: 'Hồng anh đào tinh tế — mềm mại, năng lượng tích cực', darkSwatches: ['#140C11', '#21131B', '#FB7185'], lightSwatches: ['#FBF4F6', '#FFFDFE', '#BE123C'] },
  { key: 'ocean', name: 'Ocean Deep', tagline: 'Xanh đại dương sâu thẳm — mát mắt, bền sức nhiều giờ', darkSwatches: ['#051018', '#0C1E2B', '#2DD4BF'], lightSwatches: ['#EFF7F8', '#FFFFFF', '#0F766E'] },
  { key: 'monochrome', name: 'Monochrome Ink', tagline: 'Đen trắng biên tập tối giản — không xao nhãng tuyệt đối', darkSwatches: ['#09090B', '#18181B', '#F4F4F5'], lightSwatches: ['#F8F8F8', '#FFFFFF', '#18181B'] },
  { key: 'matcha', name: 'Matcha Latte', tagline: 'Trà xanh kem ấm áp — thư thái, cân bằng nhịp sống', darkSwatches: ['#0F130D', '#192116', '#A3E635'], lightSwatches: ['#F4F6EE', '#FCFDF9', '#4D7C0F'] },
];

export const ACCENT_PRESET_HEXES: readonly { label: string; hex: string }[] = [
  { label: 'Hổ phách', hex: '#F59E0B' },
  { label: 'Ngọc lục', hex: '#10B981' },
  { label: 'Thiên thanh', hex: '#0EA5E9' },
  { label: 'Chàm', hex: '#6366F1' },
  { label: 'Tím lan', hex: '#8B5CF6' },
  { label: 'Hồng san hô', hex: '#F43F5E' },
  { label: 'Cam đất', hex: '#EA580C' },
  { label: 'Xanh mòng két', hex: '#14B8A6' },
];

export const DEFAULT_CUSTOM_OPTIONS: ThemeCustomOptions = {
  aura: 'liquid',
  accentHex: null,
  radius: 'balanced',
  font: 'sans',
  density: 'comfortable',
  pattern: 'dots',
};

const VALID_STYLE_KEYS = new Set<string>(APP_STYLE_OPTIONS.map((o) => o.key));
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const STYLE_STORAGE_KEY = 'novalife-style';
const THEME_STORAGE_KEY = 'novalife-theme';
const CUSTOM_STORAGE_KEY = 'novalife-theme-custom';
const ACCENT_CSS_PROPS = [
  '--accent-primary', '--accent-primary-fg', '--accent-ring',
  '--accent-soft', '--accent-soft-fg', '--accent-border',
] as const;

export const STYLE_CHANGE_EVENT = 'novalife-style-changed';

export function isValidAppStyle(raw: unknown): raw is AppStyleKey {
  return typeof raw === 'string' && VALID_STYLE_KEYS.has(raw);
}

export function isValidHexColor(raw: unknown): raw is string {
  return typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim());
}

export function computeAccentContrast(hex: string): {
  fg: '#090d16' | '#ffffff';
  softBg: string;
  softFgLight: string;
  softFgDark: string;
  border: string;
} {
  const clean = isValidHexColor(hex) ? hex.trim() : '#F59E0B';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const fg: '#090d16' | '#ffffff' = luminance > 0.58 ? '#090d16' : '#ffffff';
  const mix = (c: number) => Math.min(255, Math.round(c + (255 - c) * 0.42));
  return {
    fg,
    softBg: `rgba(${r}, ${g}, ${b}, 0.15)`,
    softFgLight: `rgb(${Math.round(r * 0.68)}, ${Math.round(g * 0.68)}, ${Math.round(b * 0.68)})`,
    softFgDark: `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`,
    border: `rgba(${r}, ${g}, ${b}, 0.36)`,
  };
}

export function sanitizeCustomOptions(raw: unknown): ThemeCustomOptions {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CUSTOM_OPTIONS };
  const obj = raw as Record<string, unknown>;
  const aura: AuraSurfaceMode =
    obj.aura === 'liquid' || obj.aura === 'swiss' || obj.aura === 'spatial' ? obj.aura : 'liquid';
  const radius: RadiusPreset =
    obj.radius === 'sharp' || obj.radius === 'balanced' || obj.radius === 'soft' ? obj.radius : 'balanced';
  const font: FontPreset =
    obj.font === 'sans' || obj.font === 'serif' || obj.font === 'mono' ? obj.font : 'sans';
  const density: DensityPreset =
    obj.density === 'compact' || obj.density === 'comfortable' ? obj.density : 'comfortable';
  const pattern: SurfacePattern =
    obj.pattern === 'dots' || obj.pattern === 'aurora' || obj.pattern === 'clean' ? obj.pattern : 'dots';
  const accentHex = isValidHexColor(obj.accentHex) ? obj.accentHex.trim().toUpperCase() : null;
  return { aura, accentHex, radius, font, density, pattern };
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

export function loadThemeCustomOptions(): ThemeCustomOptions {
  if (typeof window === 'undefined') return { ...DEFAULT_CUSTOM_OPTIONS };
  try {
    const raw = window.localStorage.getItem(CUSTOM_STORAGE_KEY);
    return raw ? sanitizeCustomOptions(JSON.parse(raw)) : { ...DEFAULT_CUSTOM_OPTIONS };
  } catch {
    return { ...DEFAULT_CUSTOM_OPTIONS };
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

export function applyCustomOptionsToDocument(opts: ThemeCustomOptions, dark: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.aura = opts.aura;
  root.dataset.radius = opts.radius;
  root.dataset.font = opts.font;
  root.dataset.density = opts.density;
  root.dataset.pattern = opts.pattern;

  if (opts.accentHex && isValidHexColor(opts.accentHex)) {
    const c = computeAccentContrast(opts.accentHex);
    root.style.setProperty('--accent-primary', opts.accentHex);
    root.style.setProperty('--accent-primary-fg', c.fg);
    root.style.setProperty('--accent-ring', opts.accentHex);
    root.style.setProperty('--accent-soft', c.softBg);
    root.style.setProperty('--accent-soft-fg', dark ? c.softFgDark : c.softFgLight);
    root.style.setProperty('--accent-border', c.border);
  } else {
    for (const prop of ACCENT_CSS_PROPS) root.style.removeProperty(prop);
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
  } catch { /* ignore quota */ }
}

export function saveDarkModePreference(dark: boolean): void {
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('dark', dark);
  applyCustomOptionsToDocument(loadThemeCustomOptions(), dark);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, dark ? 'dark' : 'light');
    window.dispatchEvent(new CustomEvent(STYLE_CHANGE_EVENT));
  } catch { /* ignore quota */ }
}

export function saveThemeCustomOptions(next: Partial<ThemeCustomOptions>): ThemeCustomOptions {
  const merged = sanitizeCustomOptions({ ...loadThemeCustomOptions(), ...next });
  applyCustomOptionsToDocument(merged, loadDarkModePreference());
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent(STYLE_CHANGE_EVENT));
    } catch { /* ignore quota */ }
  }
  return merged;
}

export function resetThemeToDefault(): void {
  saveAppStyle('obsidian');
  saveThemeCustomOptions({ ...DEFAULT_CUSTOM_OPTIONS });
}

export function initThemeBeforeRender(): void {
  if (typeof window === 'undefined') return;
  const dark = loadDarkModePreference();
  document.documentElement.classList.toggle('dark', dark);
  applyAppStyleToDocument(loadAppStyle());
  applyCustomOptionsToDocument(loadThemeCustomOptions(), dark);
}
