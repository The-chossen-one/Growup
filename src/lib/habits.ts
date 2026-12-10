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

export function canEditHabitLog(isCompleted: boolean): boolean {
  return !isCompleted;
}
