import { DEFAULT_TIMEZONE, resolveTimeZone } from './timezone';
import type { ScheduledPlacement, TaskRecord } from './types';

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function parseTimeToMinutes(timeStr: string, fallbackMinutes: number): number {
  const trimmed = timeStr.trim().slice(0, 5);
  const match = TIME_PATTERN.exec(trimmed);
  if (!match) {
    return fallbackMinutes;
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function minutesToTimeString(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  if (!DATE_PATTERN.test(dateKey) || !Number.isInteger(deltaDays)) {
    throw new Error('Invalid date key or delta');
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = utcDate.getUTCFullYear();
  const month = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildIsoWithOffset(
  dateKey: string,
  minutesFromMidnight: number,
  offsetString: string = '+07:00',
): string {
  if (!DATE_PATTERN.test(dateKey)) {
    throw new Error('Invalid date key');
  }
  const hm = minutesToTimeString(minutesFromMidnight);
  return `${dateKey}T${hm}:00${offsetString}`;
}

export function extractLocalMinutes(
  isoString: string | null,
  timeZone: string = DEFAULT_TIMEZONE,
): number | null {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;
  const safeTz = resolveTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 'NaN');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 'NaN');
  if (Number.isNaN(hour) || Number.isNaN(minute)) return null;
  return (hour % 24) * 60 + minute;
}

export function formatTimeHm(
  isoString: string | null,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  const mins = extractLocalMinutes(isoString, timeZone);
  if (mins === null) return '--:--';
  return minutesToTimeString(mins);
}

interface Interval {
  start: number;
  end: number;
}

export interface AutoScheduleOptions {
  dateKey: string;
  workStartTime?: string;
  workEndTime?: string;
  bufferMinutes?: number;
  minStartMinutes?: number;
  timeZone?: string;
  offsetString?: string;
}

export interface AutoScheduleResult {
  placed: ScheduledPlacement[];
  unplacedIds: string[];
}

export function autoPlaceTasksInDay(
  candidates: Pick<TaskRecord, 'id' | 'priority' | 'estimated_minutes'>[],
  existingScheduled: Pick<TaskRecord, 'scheduled_start' | 'scheduled_end'>[],
  options: AutoScheduleOptions,
): AutoScheduleResult {
  const tz = resolveTimeZone(options.timeZone);
  const offset = options.offsetString ?? '+07:00';
  const workStart = parseTimeToMinutes(options.workStartTime ?? '08:00', 8 * 60);
  const workEnd = parseTimeToMinutes(options.workEndTime ?? '22:00', 22 * 60);
  const buffer = Math.max(0, Math.min(30, options.bufferMinutes ?? 5));
  const dayStart = Math.max(workStart, options.minStartMinutes ?? workStart);

  if (workEnd <= dayStart || candidates.length === 0) {
    return { placed: [], unplacedIds: candidates.map((c) => c.id) };
  }

  const busy: Interval[] = [];
  for (const item of existingScheduled) {
    const start = extractLocalMinutes(item.scheduled_start, tz);
    const end = extractLocalMinutes(item.scheduled_end, tz);
    if (start !== null && end !== null && end > start) {
      busy.push({ start, end });
    }
  }
  busy.sort((a, b) => a.start - b.start);

  const sortedCandidates = [...candidates].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return b.estimated_minutes - a.estimated_minutes;
  });

  const placed: ScheduledPlacement[] = [];
  const unplacedIds: string[] = [];

  for (const task of sortedCandidates) {
    const duration = Math.max(5, Math.min(360, Math.round(task.estimated_minutes)));
    let cursor = dayStart;
    let foundStart: number | null = null;

    for (const block of busy) {
      if (cursor + duration <= block.start) {
        foundStart = cursor;
        break;
      }
      if (block.end + buffer > cursor) {
        cursor = block.end + buffer;
      }
    }

    if (foundStart === null && cursor + duration <= workEnd) {
      foundStart = cursor;
    }

    if (foundStart !== null && foundStart + duration <= workEnd) {
      const endMin = foundStart + duration;
      busy.push({ start: foundStart, end: endMin });
      busy.sort((a, b) => a.start - b.start);
      placed.push({
        taskId: task.id,
        scheduledDate: options.dateKey,
        scheduledStart: buildIsoWithOffset(options.dateKey, foundStart, offset),
        scheduledEnd: buildIsoWithOffset(options.dateKey, endMin, offset),
        startMinutes: foundStart,
        endMinutes: endMin,
      });
    } else {
      unplacedIds.push(task.id);
    }
  }

  return { placed, unplacedIds };
}
