import { describe, expect, it } from 'vitest';
import {
  autoPlaceTasksInDay,
  buildIsoWithOffset,
  formatTimeHm,
  shiftDateKey,
} from '../src/lib/schedule';

describe('schedule helpers', () => {
  it('places higher priority tasks first and respects existing busy intervals with buffer', () => {
    const existing = [
      {
        scheduled_start: buildIsoWithOffset('2026-12-08', 9 * 60),
        scheduled_end: buildIsoWithOffset('2026-12-08', 10 * 60),
      },
    ];

    const candidates = [
      { id: 'low', priority: 3 as const, estimated_minutes: 30 },
      { id: 'urgent', priority: 1 as const, estimated_minutes: 45 },
      { id: 'med', priority: 2 as const, estimated_minutes: 60 },
    ];

    const result = autoPlaceTasksInDay(candidates, existing, {
      dateKey: '2026-12-08',
      workStartTime: '08:00',
      workEndTime: '12:00',
      bufferMinutes: 5,
    });

    expect(result.unplacedIds).toEqual([]);
    expect(result.placed.map((p) => p.taskId)).toEqual(['urgent', 'med', 'low']);
    // urgent fits 08:00-08:45 before busy 09:00-10:00
    expect(result.placed[0].startMinutes).toBe(8 * 60);
    expect(result.placed[0].endMinutes).toBe(8 * 60 + 45);
    // med (60m) cannot fit in 08:50-09:00, so placed at 10:05-11:05
    expect(result.placed[1].startMinutes).toBe(10 * 60 + 5);
    expect(result.placed[1].endMinutes).toBe(11 * 60 + 5);
    // low (30m) placed at 11:10-11:40
    expect(result.placed[2].startMinutes).toBe(11 * 60 + 10);
    expect(result.placed[2].endMinutes).toBe(11 * 60 + 40);
  });

  it('keeps overflowing tasks in unplacedIds when work window is full', () => {
    const candidates = [
      { id: 'a', priority: 1 as const, estimated_minutes: 50 },
      { id: 'b', priority: 2 as const, estimated_minutes: 30 },
    ];

    const result = autoPlaceTasksInDay(candidates, [], {
      dateKey: '2026-12-08',
      workStartTime: '21:00',
      workEndTime: '22:00',
      bufferMinutes: 5,
    });

    expect(result.placed.map((p) => p.taskId)).toEqual(['a']);
    expect(result.unplacedIds).toEqual(['b']);
  });

  it('shifts date keys cleanly across month and year boundaries', () => {
    expect(shiftDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDateKey('2026-01-01', -1)).toBe('2025-12-31');
    expect(() => shiftDateKey('bad-date', 1)).toThrow();
  });

  it('formats scheduled ISO times in Asia/Ho_Chi_Minh', () => {
    expect(formatTimeHm('2026-12-08T01:30:00.000Z', 'Asia/Ho_Chi_Minh')).toBe('08:30');
    expect(formatTimeHm(null)).toBe('--:--');
  });
});
