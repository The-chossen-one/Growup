import { describe, expect, it } from 'vitest';
import {
  buildRecentDateGrid,
  canCheckInHabitDate,
  computeGoalProgress,
  computeHabitStreak,
  formatRemainingUntilMidnight,
  getStreakBadgeInfo,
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

  it('enforces TikTok-style streak rules: today-only check-in, locked after done, flame tiers and countdown', () => {
    expect(canCheckInHabitDate('2026-12-10', '2026-12-10', false)).toBe(true);
    expect(canCheckInHabitDate('2026-12-10', '2026-12-10', true)).toBe(false);
    expect(canCheckInHabitDate('2026-12-09', '2026-12-10', false)).toBe(false);
    expect(canCheckInHabitDate('2026-12-11', '2026-12-10', false)).toBe(false);

    expect(getStreakBadgeInfo(0, false)).toEqual({ status: 'extinguished', tierColor: 'slate', milestoneLabel: 'Chưa đốt lửa' });
    expect(getStreakBadgeInfo(5, false)).toEqual({ status: 'at_risk', tierColor: 'orange', milestoneLabel: 'Giữ nhịp 3+' });
    expect(getStreakBadgeInfo(35, true)).toEqual({ status: 'lit', tierColor: 'violet', milestoneLabel: 'Kỷ luật thép 30+' });
    expect(getStreakBadgeInfo(105, true)).toEqual({ status: 'lit', tierColor: 'gold', milestoneLabel: 'Huyền thoại 100+' });

    // 10:30 UTC+7 (03:30 UTC) -> 13h 30m until 24:00 UTC+7
    expect(formatRemainingUntilMidnight(new Date('2026-12-10T03:30:00.000Z'))).toBe('13g 30p');
    // 00:15 UTC+7 (17:15 UTC prev day) -> 23h 45m until 24:00 UTC+7 (must not bug out as hour 24 -> 0g 01p)
    expect(formatRemainingUntilMidnight(new Date('2026-12-09T17:15:00.000Z'))).toBe('23g 45p');
  });
});
