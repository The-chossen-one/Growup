export interface CalendarDayCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isWeekend: boolean;
}

const MONTH_KEY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export function parseMonthKey(monthKey: string): { year: number; month: number } {
  if (!MONTH_KEY_PATTERN.test(monthKey)) {
    throw new Error('Invalid month key format. Expected YYYY-MM.');
  }
  const [y, m] = monthKey.split('-').map(Number);
  return { year: y, month: m };
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const { year, month } = parseMonthKey(monthKey);
  const date = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getMonthDateRange(monthKey: string): { startDate: string; endDate: string } {
  const { year, month } = parseMonthKey(monthKey);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startDate: `${monthKey}-01`,
    endDate: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function formatVietnameseMonthTitle(monthKey: string): string {
  const { year, month } = parseMonthKey(monthKey);
  return `Tháng ${month}, ${year}`;
}

function formatUtcDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Builds a Monday-first calendar grid (T2 -> CN) covering the full target month.
 */
export function buildMonthCalendarCells(monthKey: string): CalendarDayCell[] {
  const { year, month } = parseMonthKey(monthKey);
  const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  // Convert JS getUTCDay() (0=Sun..6=Sat) to Monday-first offset (0=Mon..6=Sun)
  const leadingEmpty = (firstOfMonth.getUTCDay() + 6) % 7;
  const totalSlots = Math.ceil((leadingEmpty + daysInMonth) / 7) * 7;

  const cells: CalendarDayCell[] = [];
  for (let idx = 0; idx < totalSlots; idx += 1) {
    const dayOffset = idx - leadingEmpty;
    const cellDate = new Date(Date.UTC(year, month - 1, 1 + dayOffset));
    const colIndex = idx % 7;
    cells.push({
      dateKey: formatUtcDateKey(cellDate),
      dayNumber: cellDate.getUTCDate(),
      inCurrentMonth: cellDate.getUTCMonth() === month - 1 && cellDate.getUTCFullYear() === year,
      isWeekend: colIndex === 5 || colIndex === 6,
    });
  }

  return cells;
}
