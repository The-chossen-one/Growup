import { describe, expect, it } from 'vitest';
import {
  buildAutoMonthlyGrowth,
  computeAutoWeeklyGrowthSummary,
  computeDisciplineScore,
  formatSignedDelta,
  synthesizeAutoDailyReviews,
} from '../src/lib/review';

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

  it('synthesizes daily discipline and streak automatically without manual reviews and excludes wallet transfers', () => {
    const reviews = synthesizeAutoDailyReviews({
      userId: 'user-1',
      tasks: [
        { scheduled_date: '2026-12-10', status: 'done', actual_focus_minutes: 50 },
        { scheduled_date: '2026-12-10', status: 'done', actual_focus_minutes: 25 },
        { scheduled_date: '2026-12-11', status: 'todo', actual_focus_minutes: 0 },
      ],
      activeHabitCount: 2,
      habitLogs: [
        { log_date: '2026-12-10', completed: true },
        { log_date: '2026-12-10', completed: true },
        { log_date: '2026-12-11', completed: false },
      ],
      transactions: [
        { kind: 'expense', amount: 120000, occurred_at: '2026-12-10T09:00:00Z', note: 'An trua' },
        { kind: 'expense', amount: 500000, occurred_at: '2026-12-10T10:00:00Z', note: '[TRANSFER:tx-1] Chuyen vi' },
      ],
      targetPct: 70,
    });

    expect(reviews).toHaveLength(2);
    const day1 = reviews.find((r) => r.review_date === '2026-12-10');
    const day2 = reviews.find((r) => r.review_date === '2026-12-11');

    expect(day1?.discipline_pct).toBe(100);
    expect(day1?.streak_preserved).toBe(true);
    expect(day1?.focus_minutes_total).toBe(75);
    expect(day1?.day_expense_total).toBe(120000);

    expect(day2?.discipline_pct).toBe(0);
    expect(day2?.streak_preserved).toBe(false);
    expect(day2?.tasks_missed).toBe(1);
  });

  it('computes 7-day discipline delta, 30-day focus, and 12-week streak summary automatically', () => {
    const reviews = synthesizeAutoDailyReviews({
      userId: 'user-1',
      tasks: [
        // Previous week (2026-12-04..2026-12-10): 50% tasks
        { scheduled_date: '2026-12-08', status: 'done', actual_focus_minutes: 30 },
        { scheduled_date: '2026-12-08', status: 'todo', actual_focus_minutes: 0 },
        // This week (2026-12-11..2026-12-17): 100% tasks
        { scheduled_date: '2026-12-16', status: 'done', actual_focus_minutes: 60 },
        { scheduled_date: '2026-12-17', status: 'done', actual_focus_minutes: 45 },
      ],
      activeHabitCount: 0,
      habitLogs: [],
      transactions: [
        // Expense-only day should not lower weekly discipline average
        { kind: 'expense', amount: 50000, occurred_at: '2026-12-15T12:00:00Z', note: 'Ca phe' },
      ],
      targetPct: 70,
    });

    const summary = computeAutoWeeklyGrowthSummary(reviews, '2026-12-17');
    expect(summary.thisWeekDisciplinePct).toBe(100);
    expect(summary.prevWeekDisciplinePct).toBe(50);
    expect(summary.deltaDisciplinePct).toBe(50);
    expect(summary.focusMinutes30d).toBe(135);
    expect(summary.streakDays84d).toBe(2);
    expect(summary.activeDays84d).toBe(3);
  });

  it('builds month-over-month growth automatically from real activity and excludes internal transfers', () => {
    const transactions = [
      // Previous month: 2026-11
      { kind: 'income' as const, amount: 10000000, occurred_at: '2026-11-05T08:00:00Z', note: 'Luong' },
      { kind: 'expense' as const, amount: 4000000, occurred_at: '2026-11-10T08:00:00Z', note: 'Tien nha' },
      // Current month: 2026-12
      { kind: 'income' as const, amount: 12000000, occurred_at: '2026-12-05T08:00:00Z', note: 'Luong' },
      { kind: 'expense' as const, amount: 3000000, occurred_at: '2026-12-10T08:00:00Z', note: 'An uong' },
      // Internal transfers must be ignored
      { kind: 'expense' as const, amount: 2000000, occurred_at: '2026-12-11T08:00:00Z', note: '[TRANSFER:abc] Rut tien' },
      { kind: 'income' as const, amount: 2000000, occurred_at: '2026-12-11T08:00:00Z', note: '[TRANSFER:abc] Nhan tien' },
    ];

    const reviews = synthesizeAutoDailyReviews({
      userId: 'user-1',
      tasks: [
        { scheduled_date: '2026-11-12', status: 'done', actual_focus_minutes: 40 },
        { scheduled_date: '2026-11-12', status: 'todo', actual_focus_minutes: 0 },
        { scheduled_date: '2026-12-12', status: 'done', actual_focus_minutes: 90 },
        { scheduled_date: '2026-12-13', status: 'done', actual_focus_minutes: 30 },
      ],
      activeHabitCount: 1,
      habitLogs: [
        { log_date: '2026-11-12', completed: true },
        { log_date: '2026-12-12', completed: true },
        { log_date: '2026-12-13', completed: true },
      ],
      transactions,
      targetPct: 70,
    });

    const growth = buildAutoMonthlyGrowth('2026-12', '2026-11', reviews, transactions);
    expect(growth.tasks_planned).toBe(2);
    expect(growth.tasks_completed).toBe(2);
    expect(growth.task_completion_pct).toBe(100);
    expect(growth.prev_task_completion_pct).toBe(50);
    expect(growth.delta_task_completion_pct).toBe(50);
    expect(growth.focus_minutes_total).toBe(120);
    expect(growth.delta_focus_minutes).toBe(80);
    expect(growth.habits_completed_count).toBe(2);
    expect(growth.delta_habits_completed).toBe(1);
    expect(growth.streak_days_preserved).toBe(2);
    expect(growth.prev_streak_days_preserved).toBe(1);
    expect(growth.delta_streak_days).toBe(1);
    expect(growth.total_income).toBe(12000000);
    expect(growth.total_expense).toBe(3000000);
    expect(growth.net_savings).toBe(9000000);
    expect(growth.prev_net_savings).toBe(6000000);
    expect(growth.delta_net_savings).toBe(3000000);
  });

  it('attributes early-morning ICT (00:30 +07:00) UTC timestamps to the correct local day and month', () => {
    // 2026-12-01 00:30 +07:00 is stored in Postgres UTC as 2026-11-30T17:30:00.000Z
    const txs = [
      { kind: 'expense' as const, amount: 75_000, occurred_at: '2026-11-30T17:30:00.000Z', note: 'Phở sáng mùng 1' },
    ];
    const reviews = synthesizeAutoDailyReviews({
      userId: 'user-1',
      tasks: [],
      activeHabitCount: 0,
      habitLogs: [],
      transactions: txs,
      targetPct: 70,
    });
    expect(reviews.map((r) => r.review_date)).toEqual(['2026-12-01']);
    expect(reviews[0]?.day_expense_total).toBe(75_000);

    const growth = buildAutoMonthlyGrowth('2026-12', '2026-11', reviews, txs);
    expect(growth.total_expense).toBe(75_000);
  });
});
