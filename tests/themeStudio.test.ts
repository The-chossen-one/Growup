import { describe, expect, it } from 'vitest';
import {
  APP_STYLE_OPTIONS,
  isValidAppStyle,
  loadAppStyle,
  loadDarkModePreference,
  saveAppStyle,
  saveDarkModePreference,
  type AppStyleKey,
} from '../src/lib/themeStudio';

describe('themeStudio', () => {
  it('exposes exactly 4 curated styles with 3 dark and 3 light hex swatches each', () => {
    const keys = APP_STYLE_OPTIONS.map((opt) => opt.key);
    expect(keys).toEqual(['obsidian', 'nordic', 'cyber', 'terracotta']);

    const hexPattern = /^#[0-9A-Fa-f]{6}$/;
    for (const opt of APP_STYLE_OPTIONS) {
      expect(opt.name.trim().length).toBeGreaterThan(2);
      expect(opt.tagline.trim().length).toBeGreaterThan(5);
      expect(opt.darkSwatches).toHaveLength(3);
      expect(opt.lightSwatches).toHaveLength(3);
      for (const hex of [...opt.darkSwatches, ...opt.lightSwatches]) {
        expect(hex).toMatch(hexPattern);
      }
    }
  });

  it('validates allowed style keys and rejects arbitrary or malicious inputs', () => {
    const validKeys: AppStyleKey[] = ['obsidian', 'nordic', 'cyber', 'terracotta'];
    for (const key of validKeys) {
      expect(isValidAppStyle(key)).toBe(true);
    }

    expect(isValidAppStyle('')).toBe(false);
    expect(isValidAppStyle(null)).toBe(false);
    expect(isValidAppStyle(undefined)).toBe(false);
    expect(isValidAppStyle('__proto__')).toBe(false);
    expect(isValidAppStyle('<script>alert(1)</script>')).toBe(false);
    expect(isValidAppStyle('dark')).toBe(false);
  });

  it('falls back safely in non-browser (node) environments without throwing', () => {
    expect(loadAppStyle()).toBe('obsidian');
    expect(loadDarkModePreference()).toBe(true);
    expect(() => saveAppStyle('nordic')).not.toThrow();
    expect(() => saveAppStyle('invalid' as AppStyleKey)).not.toThrow();
    expect(() => saveDarkModePreference(false)).not.toThrow();
  });
});
