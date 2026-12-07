import { describe, expect, it } from 'vitest';
import { computeDisciplineScore, formatSignedDelta } from '../src/lib/review';

describe('daily review and growth delta helpers', () => {
  it('computes weighted discipline score across tasks and habits', () => {
    // 50% tasks * 0.6 + 100% habits * 0.4 = 70
    expect(
      computeDisciplineScore({
        tasksPlanned: 4,
        tasksCompleted: 2,
        habitsTotal: 2,
        habitsCompleted: 2,
      }),
    ).toBe(70);

    // Only tasks present
    expect(
      computeDisciplineScore({
        tasksPlanned: 5,
        tasksCompleted: 4,
        habitsTotal: 0,
        habitsCompleted: 0,
      }),
    ).toBe(80);

    // Empty day
    expect(
      computeDisciplineScore({
        tasksPlanned: 0,
        tasksCompleted: 0,
        habitsTotal: 0,
        habitsCompleted: 0,
      }),
    ).toBe(0);
  });

  it('formats signed growth deltas cleanly', () => {
    expect(formatSignedDelta(12.5, '%')).toBe('+12.50%');
    expect(formatSignedDelta(-30, ' phút')).toBe('-30 phút');
    expect(formatSignedDelta(0, '%')).toBe('0%');
  });
});
