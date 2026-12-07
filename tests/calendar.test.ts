import { describe, expect, it } from 'vitest';
import {
  buildMonthCalendarCells,
  formatVietnameseMonthTitle,
  getMonthDateRange,
  shiftMonthKey,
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
});
