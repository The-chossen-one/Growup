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

const WEEKDAY_SHORTS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

export interface WeekDayInfo {
  dateKey: string;
  weekdayShort: string;
  dayNumber: number;
  isWeekend: boolean;
}

export interface MonthWeekGroup {
  weekIndex: number;
  startDate: string;
  endDate: string;
  dates: string[];
}

export function shiftDateByDays(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return formatUtcDateKey(new Date(Date.UTC(y, m - 1, d + deltaDays)));
}

export function getWeekDays(anchorDateKey: string): WeekDayInfo[] {
  const [y, m, d] = anchorDateKey.split('-').map(Number);
  const anchor = new Date(Date.UTC(y, m - 1, d));
  const mondayOffset = (anchor.getUTCDay() + 6) % 7;
  const mondayMs = Date.UTC(y, m - 1, d - mondayOffset);
  return WEEKDAY_SHORTS.map((weekdayShort, idx) => {
    const dt = new Date(mondayMs + idx * 86_400_000);
    return {
      dateKey: formatUtcDateKey(dt),
      weekdayShort,
      dayNumber: dt.getUTCDate(),
      isWeekend: idx >= 5,
    };
  });
}

export function groupMonthWeeks(monthKey: string): MonthWeekGroup[] {
  const cells = buildMonthCalendarCells(monthKey);
  const groups: MonthWeekGroup[] = [];
  for (let i = 0; i < cells.length; i += 7) {
    const slice = cells.slice(i, i + 7);
    const inMonthDates = slice.filter((c) => c.inCurrentMonth).map((c) => c.dateKey);
    if (!inMonthDates.length) continue;
    groups.push({
      weekIndex: groups.length + 1,
      startDate: inMonthDates[0],
      endDate: inMonthDates[inMonthDates.length - 1],
      dates: inMonthDates,
    });
  }
  return groups;
}

export type TaskImportanceTier = 'urgent' | 'main' | 'sub';

export function getPriorityTier(priority: number): TaskImportanceTier {
  if (priority <= 1) return 'urgent';
  if (priority === 2) return 'main';
  return 'sub';
}

export function sortTasksByImportance<
  T extends { status: string; priority: number; scheduled_start: string | null },
>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) => {
    const aDone = a.status === 'done' ? 1 : 0;
    const bDone = b.status === 'done' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    if (a.priority !== b.priority) return a.priority - b.priority;
    const aStart = a.scheduled_start ?? '9999';
    const bStart = b.scheduled_start ?? '9999';
    return aStart.localeCompare(bStart);
  });
}

export type GoalTier = 'main' | 'sub';

export function parseGoalTier(description: string): { tier: GoalTier; cleanDescription: string } {
  const trimmed = (description ?? '').trim();
  if (trimmed.startsWith('[Phụ]')) {
    return { tier: 'sub', cleanDescription: trimmed.slice(5).trim() };
  }
  if (trimmed.startsWith('[Chính]')) {
    return { tier: 'main', cleanDescription: trimmed.slice(7).trim() };
  }
  return { tier: 'main', cleanDescription: trimmed };
}

export function encodeGoalTier(tier: GoalTier, description: string = ''): string {
  const clean = description.trim().replace(/^\[(Chính|Phụ)\]\s*/, '');
  const tag = tier === 'sub' ? '[Phụ]' : '[Chính]';
  return clean ? `${tag} ${clean}` : tag;
}

export function formatDateDmy(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function getMonthWeekSlots(monthKey: string): { weekIndex: number; anchorDate: string; label: string }[] {
  return groupMonthWeeks(monthKey).map((wk) => ({
    weekIndex: wk.weekIndex,
    anchorDate: wk.startDate,
    label: `Tuần ${wk.weekIndex}`,
  }));
}
