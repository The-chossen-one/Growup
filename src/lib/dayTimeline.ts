import { extractLocalMinutes, minutesToTimeString, parseTimeToMinutes } from './schedule';
import { DEFAULT_TIMEZONE, resolveTimeZone } from './timezone';
import type { TaskRecord } from './types';

export const TIMELINE_START_HOUR = 6;
export const TIMELINE_END_HOUR = 23;
export const TIMELINE_START_MIN = TIMELINE_START_HOUR * 60;
export const TIMELINE_END_MIN = TIMELINE_END_HOUR * 60;
export const TIMELINE_TOTAL_MIN = TIMELINE_END_MIN - TIMELINE_START_MIN;

export interface TimelineTaskBlock {
  task: TaskRecord;
  startMin: number;
  endMin: number;
  startHm: string;
  endHm: string;
  colIndex: number;
  colCount: number;
  topPct: number;
  heightPct: number;
}

export interface TimelineFreeGap {
  startMin: number;
  endMin: number;
  startHm: string;
  endHm: string;
  durationMin: number;
}

export interface DayTimelineLayout {
  blocks: TimelineTaskBlock[];
  freeGaps: TimelineFreeGap[];
  unscheduledTasks: TaskRecord[];
}

export interface CurrentTimeMarker {
  minutes: number;
  timeHm: string;
  topPct: number;
}

interface RawSpan {
  task: TaskRecord;
  startMin: number;
  endMin: number;
}

export function buildDayTimelineLayout(
  tasks: TaskRecord[],
  workStartHm = '08:00',
  workEndHm = '22:00',
  timeZone: string = DEFAULT_TIMEZONE,
): DayTimelineLayout {
  const scheduled: RawSpan[] = [];
  const unscheduledTasks: TaskRecord[] = [];

  for (const task of tasks) {
    const start = extractLocalMinutes(task.scheduled_start, timeZone);
    if (start === null) {
      unscheduledTasks.push(task);
      continue;
    }
    const rawEnd = extractLocalMinutes(task.scheduled_end, timeZone);
    const est = Math.max(15, Math.min(360, Number(task.estimated_minutes) || 30));
    const end = rawEnd !== null && rawEnd > start ? rawEnd : Math.min(23 * 60 + 59, start + est);
    scheduled.push({ task, startMin: start, endMin: end });
  }

  scheduled.sort((a, b) => a.startMin - b.startMin || (b.endMin - b.startMin) - (a.endMin - a.startMin));

  // Split into overlapping clusters and assign greedy columns inside each cluster
  const blocks: TimelineTaskBlock[] = [];
  let clusterStart = 0;
  while (clusterStart < scheduled.length) {
    let clusterEnd = clusterStart;
    let maxEnd = scheduled[clusterStart].endMin;
    while (clusterEnd + 1 < scheduled.length && scheduled[clusterEnd + 1].startMin < maxEnd) {
      clusterEnd += 1;
      if (scheduled[clusterEnd].endMin > maxEnd) maxEnd = scheduled[clusterEnd].endMin;
    }

    const colEndTimes: number[] = [];
    const assigned: { span: RawSpan; colIndex: number }[] = [];
    for (let i = clusterStart; i <= clusterEnd; i += 1) {
      const span = scheduled[i];
      let chosenCol = colEndTimes.findIndex((endT) => endT <= span.startMin);
      if (chosenCol === -1) {
        chosenCol = colEndTimes.length;
        colEndTimes.push(span.endMin);
      } else {
        colEndTimes[chosenCol] = span.endMin;
      }
      assigned.push({ span, colIndex: chosenCol });
    }

    const colCount = Math.max(1, colEndTimes.length);
    for (const { span, colIndex } of assigned) {
      const clampedStart = Math.max(TIMELINE_START_MIN, Math.min(TIMELINE_END_MIN - 15, span.startMin));
      const clampedEnd = Math.max(clampedStart + 15, Math.min(TIMELINE_END_MIN, span.endMin));
      const rawTop = ((clampedStart - TIMELINE_START_MIN) / TIMELINE_TOTAL_MIN) * 100;
      const rawHeight = ((clampedEnd - clampedStart) / TIMELINE_TOTAL_MIN) * 100;
      const heightPct = Number(Math.max(2.2, Math.min(100 - rawTop, rawHeight)).toFixed(2));
      blocks.push({
        task: span.task,
        startMin: span.startMin,
        endMin: span.endMin,
        startHm: minutesToTimeString(span.startMin),
        endHm: minutesToTimeString(span.endMin),
        colIndex,
        colCount,
        topPct: Number(rawTop.toFixed(2)),
        heightPct,
      });
    }
    clusterStart = clusterEnd + 1;
  }

  // Detect free gaps >= 30 minutes within [workStart, workEnd]
  const workStart = Math.max(TIMELINE_START_MIN, parseTimeToMinutes(workStartHm, 8 * 60));
  const workEnd = Math.min(TIMELINE_END_MIN, parseTimeToMinutes(workEndHm, 22 * 60));
  const freeGaps: TimelineFreeGap[] = [];
  if (workEnd > workStart) {
    const busy = scheduled
      .map((s) => ({
        start: Math.max(workStart, s.startMin),
        end: Math.min(workEnd, s.endMin),
      }))
      .filter((i) => i.end > i.start)
      .sort((a, b) => a.start - b.start);

    let cursor = workStart;
    for (const span of busy) {
      if (span.start - cursor >= 30) {
        freeGaps.push({
          startMin: cursor,
          endMin: span.start,
          startHm: minutesToTimeString(cursor),
          endHm: minutesToTimeString(span.start),
          durationMin: span.start - cursor,
        });
      }
      if (span.end > cursor) cursor = span.end;
    }
    if (workEnd - cursor >= 30) {
      freeGaps.push({
        startMin: cursor,
        endMin: workEnd,
        startHm: minutesToTimeString(cursor),
        endHm: minutesToTimeString(workEnd),
        durationMin: workEnd - cursor,
      });
    }
  }

  return { blocks, freeGaps, unscheduledTasks };
}

export function computeCurrentTimeMarker(
  now: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE,
): CurrentTimeMarker | null {
  if (Number.isNaN(now.getTime())) return null;
  const safeTz = resolveTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 'NaN');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 'NaN');
  if (Number.isNaN(hour) || Number.isNaN(minute)) return null;
  const minutes = (hour % 24) * 60 + minute;
  if (minutes < TIMELINE_START_MIN || minutes > TIMELINE_END_MIN) return null;
  const topPct = Number((((minutes - TIMELINE_START_MIN) / TIMELINE_TOTAL_MIN) * 100).toFixed(2));
  return { minutes, timeHm: minutesToTimeString(minutes), topPct };
}
