import { describe, expect, it } from 'vitest';
import {
  computeElapsedMinutes,
  computeRemainingSeconds,
  formatClock,
} from '../src/lib/focus';

describe('focus timer helpers', () => {
  it('computes exact remaining seconds from started_at timestamp', () => {
    const start = '2026-12-08T01:00:00.000Z';
    const tenMinutesLater = Date.parse('2026-12-08T01:10:00.000Z');
    expect(computeRemainingSeconds(start, 25, tenMinutesLater)).toBe(15 * 60);
  });

  it('clamps remaining seconds to zero after deadline or on invalid inputs', () => {
    const start = '2026-12-08T01:00:00.000Z';
    const oneHourLater = Date.parse('2026-12-08T02:00:00.000Z');
    expect(computeRemainingSeconds(start, 25, oneHourLater)).toBe(0);
    expect(computeRemainingSeconds('invalid-date', 25, oneHourLater)).toBe(0);
    expect(computeRemainingSeconds(start, 0, oneHourLater)).toBe(0);
    expect(computeRemainingSeconds(start, -10, oneHourLater)).toBe(0);
  });

  it('computes elapsed minutes safely across valid and reversed timestamps', () => {
    const start = '2026-12-08T01:00:00.000Z';
    const end = '2026-12-08T01:27:45.000Z';
    expect(computeElapsedMinutes(start, end)).toBe(27);
    expect(computeElapsedMinutes(end, start)).toBe(0);
    expect(computeElapsedMinutes('bad', end)).toBe(0);
  });

  it('formats mm:ss and hh:mm:ss cleanly including boundary values', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(-5)).toBe('00:00');
    expect(formatClock(905)).toBe('15:05');
    expect(formatClock(3661)).toBe('01:01:01');
  });
});
