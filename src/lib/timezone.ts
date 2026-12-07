export const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';

const MONTH_KEY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export function resolveTimeZone(timeZone?: string | null): string {
  const candidate = (timeZone ?? '').trim();
  if (!candidate) {
    return DEFAULT_TIMEZONE;
  }
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function formatLocalDateKey(date: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid date provided');
  }
  const safeTz = resolveTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new Error('Unable to format local date key');
  }

  return `${year}-${month}-${day}`;
}

export function formatMonthKey(date: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  return formatLocalDateKey(date, timeZone).slice(0, 7);
}

export function getPreviousMonthKey(monthKey: string): string {
  if (!MONTH_KEY_PATTERN.test(monthKey)) {
    throw new Error('Invalid month key format. Expected YYYY-MM.');
  }
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);

  if (month === 1) {
    return `${year - 1}-12`;
  }
  return `${year}-${String(month - 1).padStart(2, '0')}`;
}
