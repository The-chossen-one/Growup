import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TIMEZONE,
  formatLocalDateKey,
  formatMonthKey,
  getPreviousMonthKey,
  resolveTimeZone,
} from '../src/lib/timezone';

describe('timezone helpers', () => {
  it('converts UTC late-evening timestamp into next day in Asia/Ho_Chi_Minh (UTC+7)', () => {
    const utcMoment = new Date('2026-12-07T17:30:00.000Z');
    expect(formatLocalDateKey(utcMoment, 'Asia/Ho_Chi_Minh')).toBe('2026-12-08');
    expect(formatMonthKey(utcMoment, 'Asia/Ho_Chi_Minh')).toBe('2026-12');
  });

  it('handles month and year boundary rollover cleanly', () => {
    expect(getPreviousMonthKey('2026-01')).toBe('2025-12');
    expect(getPreviousMonthKey('2026-10')).toBe('2026-09');
  });

  it('falls back to DEFAULT_TIMEZONE on invalid timezone strings', () => {
    expect(resolveTimeZone('Invalid/Zone')).toBe(DEFAULT_TIMEZONE);
    expect(resolveTimeZone('')).toBe(DEFAULT_TIMEZONE);
    expect(resolveTimeZone(null)).toBe(DEFAULT_TIMEZONE);
  });

  it('rejects malformed dates and month keys', () => {
    expect(() => formatLocalDateKey(new Date('not-a-date'))).toThrow();
    expect(() => getPreviousMonthKey('2026-13')).toThrow();
    expect(() => getPreviousMonthKey('26-01')).toThrow();
  });
});
