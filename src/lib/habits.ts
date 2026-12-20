import { isHabitDueOnDate, type HabitScheduleRule } from './habitSchedules';
import { shiftDateKey } from './schedule';
import type { TaskRecord } from './types';

export interface StreakResult {
  currentStreak: number;
  bestStreak: number;
}

export function computeHabitStreak(completedDates: string[], todayKey: string): StreakResult {
  const uniqueSorted = Array.from(new Set(completedDates)).sort();
  if (uniqueSorted.length === 0) {
    return { currentStreak: 0, bestStreak: 0 };
  }

  let bestStreak = 0;
  let run = 0;
  let prev: string | null = null;

  for (const dateKey of uniqueSorted) {
    if (prev !== null && shiftDateKey(prev, 1) === dateKey) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > bestStreak) {
      bestStreak = run;
    }
    prev = dateKey;
  }

  const completedSet = new Set(uniqueSorted);
  let cursor = completedSet.has(todayKey)
    ? todayKey
    : completedSet.has(shiftDateKey(todayKey, -1))
      ? shiftDateKey(todayKey, -1)
      : null;

  let currentStreak = 0;
  while (cursor && completedSet.has(cursor)) {
    currentStreak += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  return { currentStreak, bestStreak };
}

export interface FlexibleStreakOptions {
  rule?: HabitScheduleRule;
  freezeDates?: string[];
}

/**
 * Computes habit streak while honoring weekday rest days (e.g. T2-T4-T6)
 * and Streak Freeze dates without penalizing scheduled off-days.
 */
export function computeFlexibleHabitStreak(
  completedDates: string[],
  todayKey: string,
  options?: FlexibleStreakOptions,
): StreakResult {
  const rule = options?.rule;
  const freezeSet = new Set(options?.freezeDates ?? []);
  const completedSet = new Set(completedDates);
  const hasFlexible = (rule && rule.mode === 'weekdays') || freezeSet.size > 0;
  if (!hasFlexible) {
    return computeHabitStreak(completedDates, todayKey);
  }
  if (completedSet.size === 0) {
    return { currentStreak: 0, bestStreak: 0 };
  }

  const allSorted = Array.from(completedSet).sort();
  const firstDate = allSorted[0];
  const lastDate = allSorted[allSorted.length - 1] > todayKey ? allSorted[allSorted.length - 1] : todayKey;

  let bestStreak = 0;
  let running = 0;
  let cursor = firstDate;
  let guard = 0;
  while (cursor <= lastDate && guard < 1500) {
    guard += 1;
    if (completedSet.has(cursor)) {
      running += 1;
      if (running > bestStreak) bestStreak = running;
    } else if (freezeSet.has(cursor) || !isHabitDueOnDate(rule, cursor)) {
      // Protected freeze day or scheduled rest day preserves current run
    } else if (cursor !== todayKey) {
      running = 0;
    }
    cursor = shiftDateKey(cursor, 1);
  }

  // Compute current active streak walking backward from today
  let currentStreak = 0;
  let back = todayKey;
  let backGuard = 0;
  let started = false;
  while (back >= firstDate && backGuard < 1500) {
    backGuard += 1;
    if (completedSet.has(back)) {
      currentStreak += 1;
      started = true;
    } else if (freezeSet.has(back) || !isHabitDueOnDate(rule, back)) {
      // Bridge across freeze/rest day
    } else if (!started && back === todayKey) {
      // Today still in progress (grace window)
    } else {
      break;
    }
    back = shiftDateKey(back, -1);
  }

  return { currentStreak, bestStreak: Math.max(bestStreak, currentStreak) };
}

export function buildRecentDateGrid(todayKey: string, days: number = 28): string[] {
  const count = Math.max(1, Math.min(90, Math.floor(days)));
  const dates: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    dates.push(shiftDateKey(todayKey, -i));
  }
  return dates;
}

export function computeGoalProgress(
  goalId: string,
  tasks: Pick<TaskRecord, 'goal_id' | 'status'>[],
): { total: number; completed: number; pct: number } {
  const linked = tasks.filter((t) => t.goal_id === goalId);
  const completed = linked.filter((t) => t.status === 'done').length;
  const pct = linked.length === 0 ? 0 : Math.round((completed / linked.length) * 100);
  return { total: linked.length, completed, pct };
}

export function canCheckInHabitDate(
  dateKey: string,
  todayKey: string,
  isCompleted: boolean,
): boolean {
  return dateKey === todayKey && !isCompleted;
}

export type StreakFlameStatus = 'lit' | 'at_risk' | 'extinguished';
export type StreakTierColor = 'slate' | 'amber' | 'orange' | 'rose' | 'violet' | 'gold';

export interface StreakBadgeInfo {
  status: StreakFlameStatus;
  tierColor: StreakTierColor;
  milestoneLabel: string;
}

export function getStreakBadgeInfo(currentStreak: number, doneToday: boolean): StreakBadgeInfo {
  const status: StreakFlameStatus = doneToday
    ? 'lit'
    : currentStreak > 0
      ? 'at_risk'
      : 'extinguished';

  if (currentStreak >= 100) {
    return { status, tierColor: 'gold', milestoneLabel: 'Huyền thoại 100+' };
  }
  if (currentStreak >= 30) {
    return { status, tierColor: 'violet', milestoneLabel: 'Kỷ luật thép 30+' };
  }
  if (currentStreak >= 10) {
    return { status, tierColor: 'rose', milestoneLabel: 'Bền bỉ 10+' };
  }
  if (currentStreak >= 3) {
    return { status, tierColor: 'orange', milestoneLabel: 'Giữ nhịp 3+' };
  }
  if (currentStreak >= 1) {
    return { status, tierColor: 'amber', milestoneLabel: 'Khởi động' };
  }
  return { status, tierColor: 'slate', milestoneLabel: 'Chưa đốt lửa' };
}

export function formatRemainingUntilMidnight(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const remainingMinutes = Math.max(1, 24 * 60 - (hour * 60 + minute));
  const h = Math.floor(remainingMinutes / 60);
  const m = remainingMinutes % 60;
  return `${h}g ${String(m).padStart(2, '0')}p`;
}
