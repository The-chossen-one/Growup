import { describe, expect, it } from 'vitest';
import {
  ACCENT_PRESET_HEXES,
  APP_STYLE_OPTIONS,
  AURA_SURFACE_OPTIONS,
  DEFAULT_CUSTOM_OPTIONS,
  computeAccentContrast,
  isValidAppStyle,
  isValidHexColor,
  loadAppStyle,
  loadDarkModePreference,
  loadThemeCustomOptions,
  resetThemeToDefault,
  sanitizeCustomOptions,
  saveAppStyle,
  saveDarkModePreference,
  saveThemeCustomOptions,
  type AppStyleKey,
} from '../src/lib/themeStudio';

describe('themeStudio Pro', () => {
  it('exposes 9 curated styles with 3 dark and 3 light valid hex swatches each', () => {
    const keys = APP_STYLE_OPTIONS.map((opt) => opt.key);
    expect(keys).toEqual([
      'obsidian',
      'nordic',
      'cyber',
      'terracotta',
      'violet',
      'sakura',
      'ocean',
      'monochrome',
      'matcha',
    ]);

    for (const opt of APP_STYLE_OPTIONS) {
      expect(opt.name.trim().length).toBeGreaterThan(2);
      expect(opt.tagline.trim().length).toBeGreaterThan(5);
      expect(opt.darkSwatches).toHaveLength(3);
      expect(opt.lightSwatches).toHaveLength(3);
      for (const hex of [...opt.darkSwatches, ...opt.lightSwatches]) {
        expect(isValidHexColor(hex)).toBe(true);
      }
    }

    expect(ACCENT_PRESET_HEXES.length).toBeGreaterThanOrEqual(8);
    for (const item of ACCENT_PRESET_HEXES) {
      expect(isValidHexColor(item.hex)).toBe(true);
    }
  });

  it('validates allowed style keys and hex colors while rejecting malicious inputs', () => {
    const validKeys: AppStyleKey[] = [
      'obsidian',
      'nordic',
      'cyber',
      'terracotta',
      'violet',
      'sakura',
      'ocean',
      'monochrome',
      'matcha',
    ];
    for (const key of validKeys) {
      expect(isValidAppStyle(key)).toBe(true);
    }

    expect(isValidAppStyle('')).toBe(false);
    expect(isValidAppStyle('__proto__')).toBe(false);
    expect(isValidAppStyle('<script>alert(1)</script>')).toBe(false);

    expect(isValidHexColor('#F59E0B')).toBe(true);
    expect(isValidHexColor('#000')).toBe(false);
    expect(isValidHexColor('red; background:url(evil)')).toBe(false);
  });

  it('computes high-contrast foreground text automatically for bright vs deep accents', () => {
    expect(computeAccentContrast('#FBBF24').fg).toBe('#090d16');
    expect(computeAccentContrast('#A3E635').fg).toBe('#090d16');
    expect(computeAccentContrast('#6D28D9').fg).toBe('#ffffff');
    expect(computeAccentContrast('#18181B').fg).toBe('#ffffff');
  });

  it('sanitizes custom theme options strictly and falls back safely in node env', () => {
    expect(sanitizeCustomOptions(null)).toEqual(DEFAULT_CUSTOM_OPTIONS);
    expect(AURA_SURFACE_OPTIONS.map((a) => a.key)).toEqual(['liquid', 'swiss', 'spatial']);
    expect(
      sanitizeCustomOptions({
        aura: 'spatial',
        accentHex: '#6366f1',
        radius: 'soft',
        font: 'serif',
        density: 'compact',
        pattern: 'aurora',
      }),
    ).toEqual({
      aura: 'spatial',
      accentHex: '#6366F1',
      radius: 'soft',
      font: 'serif',
      density: 'compact',
      pattern: 'aurora',
    });

    expect(
      sanitizeCustomOptions({
        aura: 'invalid-mode',
        accentHex: 'javascript:alert(1)',
        radius: 'giant',
        font: 'comic-sans',
        density: 'ultra',
        pattern: 'image',
      }),
    ).toEqual(DEFAULT_CUSTOM_OPTIONS);

    expect(loadAppStyle()).toBe('obsidian');
    expect(loadDarkModePreference()).toBe(true);
    expect(loadThemeCustomOptions()).toEqual(DEFAULT_CUSTOM_OPTIONS);
    expect(() => saveAppStyle('violet')).not.toThrow();
    expect(() => saveDarkModePreference(false)).not.toThrow();
    expect(() => saveThemeCustomOptions({ radius: 'sharp' })).not.toThrow();
    expect(() => resetThemeToDefault()).not.toThrow();
  });
});
