import { describe, expect, it } from 'vitest';
import { buildFocusEndScheduleDate } from '../src/lib/notifications';

describe('focus notification scheduling helpers', () => {
  it('calculates exact notification timestamp from started_at + plannedMinutes', () => {
    const endDate = buildFocusEndScheduleDate('2026-12-08T01:00:00.000Z', 25);
    expect(endDate?.toISOString()).toBe('2026-12-08T01:25:00.000Z');
  });

  it('returns null for invalid timestamps or non-positive durations', () => {
    expect(buildFocusEndScheduleDate('not-a-date', 25)).toBeNull();
    expect(buildFocusEndScheduleDate('2026-12-08T01:00:00.000Z', 0)).toBeNull();
    expect(buildFocusEndScheduleDate('2026-12-08T01:00:00.000Z', -15)).toBeNull();
  });
});
