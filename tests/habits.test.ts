import { describe, expect, it } from 'vitest';
import {
  buildRecentDateGrid,
  canEditHabitLog,
  computeGoalProgress,
  computeHabitStreak,
} from '../src/lib/habits';

describe('habit streak and goal helpers', () => {
  it('computes current and best streak across consecutive days including yesterday grace', () => {
    const res1 = computeHabitStreak(
      ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-06', '2026-12-07', '2026-12-08'],
      '2026-12-08',
    );
    expect(res1).toEqual({ currentStreak: 3, bestStreak: 3 });

    // Today not logged yet, yesterday logged -> streak preserved at 2
    const res2 = computeHabitStreak(['2026-12-06', '2026-12-07'], '2026-12-08');
    expect(res2).toEqual({ currentStreak: 2, bestStreak: 2 });

    // Missed yesterday and today -> current streak resets to 0 while best stays 4
    const res3 = computeHabitStreak(
      ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'],
      '2026-12-08',
    );
    expect(res3).toEqual({ currentStreak: 0, bestStreak: 4 });
  });

  it('handles month boundary rollover and duplicate dates', () => {
    const res = computeHabitStreak(
      ['2026-11-29', '2026-11-30', '2026-11-30', '2026-12-01'],
      '2026-12-01',
    );
    expect(res).toEqual({ currentStreak: 3, bestStreak: 3 });
  });

  it('builds a recent date grid ending on todayKey', () => {
    const grid = buildRecentDateGrid('2026-12-08', 7);
    expect(grid).toHaveLength(7);
    expect(grid[0]).toBe('2026-12-02');
    expect(grid[6]).toBe('2026-12-08');
  });

  it('calculates goal progress percentage from linked tasks', () => {
    const progress = computeGoalProgress('g1', [
      { goal_id: 'g1', status: 'done' },
      { goal_id: 'g1', status: 'scheduled' },
      { goal_id: 'g1', status: 'done' },
      { goal_id: 'g2', status: 'done' },
    ]);
    expect(progress).toEqual({ total: 3, completed: 2, pct: 67 });
  });

  it('locks habit streak entries after completion so they cannot be edited', () => {
    expect(canEditHabitLog(false)).toBe(true);
    expect(canEditHabitLog(true)).toBe(false);
  });
});
