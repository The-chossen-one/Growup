import { describe, expect, it } from 'vitest';
import {
  buildMonthCalendarCells,
  encodeGoalTier,
  formatDateDmy,
  formatVietnameseMonthTitle,
  getMonthDateRange,
  getMonthWeekSlots,
  getPriorityTier,
  getWeekDays,
  groupMonthWeeks,
  parseGoalTier,
  shiftMonthKey,
  sortTasksByImportance,
} from '../src/lib/calendar';

describe('monthly calendar grid helpers', () => {
  it('builds a Monday-first grid covering Dec 2026 accurately', () => {
    const cells = buildMonthCalendarCells('2026-12');
    // Dec 1, 2026 is Tuesday -> 1 leading day (Nov 30)
    expect(cells[0]).toMatchObject({ dateKey: '2026-11-30', inCurrentMonth: false });
    expect(cells[1]).toMatchObject({ dateKey: '2026-12-01', dayNumber: 1, inCurrentMonth: true });

    const inMonth = cells.filter((c) => c.inCurrentMonth);
    expect(inMonth).toHaveLength(31);
    expect(inMonth[30].dateKey).toBe('2026-12-31');
    expect(cells.length % 7).toBe(0);
  });

  it('handles leap and non-leap February lengths properly', () => {
    expect(getMonthDateRange('2026-02')).toEqual({
      startDate: '2026-02-01',
      endDate: '2026-02-28',
    });
    expect(getMonthDateRange('2028-02')).toEqual({
      startDate: '2028-02-01',
      endDate: '2028-02-29',
    });
  });

  it('shifts months across year boundaries and formats Vietnamese titles', () => {
    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12');
    expect(formatVietnameseMonthTitle('2026-12')).toBe('Tháng 12, 2026');
    expect(() => shiftMonthKey('2026-99', 1)).toThrow();
  });

  it('builds Monday-first week days and groups monthly weeks cleanly', () => {
    const week = getWeekDays('2026-12-09'); // Wednesday
    expect(week).toHaveLength(7);
    expect(week[0]).toMatchObject({ dateKey: '2026-12-07', weekdayShort: 'T2', isWeekend: false });
    expect(week[6]).toMatchObject({ dateKey: '2026-12-13', weekdayShort: 'CN', isWeekend: true });

    const weeks = groupMonthWeeks('2026-12');
    expect(weeks.length).toBe(5);
    expect(weeks[0].startDate).toBe('2026-12-01');
    expect(weeks[weeks.length - 1].endDate).toBe('2026-12-31');
  });

  it('sorts tasks by importance (urgent -> main -> sub, done last) and encodes goal tiers', () => {
    const sorted = sortTasksByImportance([
      { id: 'done-p1', status: 'done', priority: 1, scheduled_start: null },
      { id: 'sub-p3', status: 'scheduled', priority: 3, scheduled_start: null },
      { id: 'urgent-p1', status: 'scheduled', priority: 1, scheduled_start: null },
      { id: 'main-p2', status: 'scheduled', priority: 2, scheduled_start: null },
    ]);
    expect(sorted.map((t) => t.id)).toEqual(['urgent-p1', 'main-p2', 'sub-p3', 'done-p1']);
    expect(getPriorityTier(1)).toBe('urgent');
    expect(getPriorityTier(2)).toBe('main');
    expect(getPriorityTier(3)).toBe('sub');

    const encodedSub = encodeGoalTier('sub', 'Đọc thêm tài liệu');
    expect(parseGoalTier(encodedSub)).toEqual({ tier: 'sub', cleanDescription: 'Đọc thêm tài liệu' });
    expect(parseGoalTier(encodeGoalTier('main', ''))).toEqual({ tier: 'main', cleanDescription: '' });

    expect(formatDateDmy('2026-12-09')).toBe('09-12-2026');
    const slots = getMonthWeekSlots('2026-12');
    expect(slots[0]).toMatchObject({ weekIndex: 1, label: 'Tuần 1' });
    expect(slots[3]).toMatchObject({ weekIndex: 4, label: 'Tuần 4' });
  });
});
