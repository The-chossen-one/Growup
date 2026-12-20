import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeCategoryMoMSpikes,
  computeMultiMonthTrend,
  searchTransactionsMultiMonth,
} from '../src/lib/analytics';
import type { TransactionRecord } from '../src/lib/domainTypes';
import { computeFlexibleHabitStreak } from '../src/lib/habits';
import {
  MAX_FREEZES_PER_MONTH,
  applyStreakFreezeForDate,
  describeHabitSchedule,
  getMonthlyFreezeUsage,
  isHabitDueOnDate,
  type HabitScheduleStore,
} from '../src/lib/habitSchedules';
import { computeGoalMetricPct, computeSubtaskSummary } from '../src/lib/subtasksAndMetrics';
import { buildMonthlyReportText } from '../src/features/review/MonthlyReportExportModal';
import { findDueFinanceReminders } from '../src/features/today/FinanceDueRemindersBanner';
import { ONBOARDING_PROFILES } from '../src/features/today/OnboardingStarterCard';

function makeTx(overrides: Partial<TransactionRecord>): TransactionRecord {
  return {
    id: 'tx-1',
    user_id: 'u-1',
    wallet_id: 'w-1',
    category_id: 'c-food',
    kind: 'expense',
    amount: 100_000,
    note: 'Ăn trưa phở bò',
    occurred_at: '2026-12-15T12:00:00+07:00',
    created_at: '2026-12-15T12:00:00Z',
    updated_at: '2026-12-15T12:00:00Z',
    ...overrides,
  };
}

describe('Feature 1: Flexible Habit Schedules & Streak Freeze', () => {
  it('preserves streak across non-scheduled rest days for weekday schedules (T2-T4-T6)', () => {
    const rule = { mode: 'weekdays' as const, daysOfWeek: [1, 3, 5], weeklyTarget: 3 };
    // 2026-12-14 is Mon, 16 is Wed, 18 is Fri, 19 is Sat (rest day)
    expect(isHabitDueOnDate(rule, '2026-12-14')).toBe(true);
    expect(isHabitDueOnDate(rule, '2026-12-15')).toBe(false);
    expect(describeHabitSchedule(rule)).toBe('T2-T4-T6');

    const res = computeFlexibleHabitStreak(['2026-12-14', '2026-12-16', '2026-12-18'], '2026-12-19', {
      rule,
    });
    expect(res).toEqual({ currentStreak: 3, bestStreak: 3 });
  });

  it('bridges missed days using Streak Freeze and enforces monthly quota limit', () => {
    const res = computeFlexibleHabitStreak(['2026-12-14', '2026-12-16'], '2026-12-16', {
      freezeDates: ['2026-12-15'],
    });
    expect(res).toEqual({ currentStreak: 2, bestStreak: 2 });

    let store: HabitScheduleStore = { rules: {}, freezeDatesByHabit: {} };
    const r1 = applyStreakFreezeForDate('u-1', store, 'h-1', '2026-12-05');
    expect(r1.ok).toBe(true);
    store = r1.nextStore;

    const r2 = applyStreakFreezeForDate('u-1', store, 'h-2', '2026-12-12');
    expect(r2.ok).toBe(true);
    store = r2.nextStore;
    expect(getMonthlyFreezeUsage(store, '2026-12').remaining).toBe(0);
    expect(MAX_FREEZES_PER_MONTH).toBe(2);

    const r3 = applyStreakFreezeForDate('u-1', store, 'h-1', '2026-12-18');
    expect(r3.ok).toBe(false);
    expect(r3.error).toContain('2026-12');
  });
});

describe('Feature 2: Finance Due Reminders (Fixed Bills & Debts)', () => {
  it('flags overdue and upcoming <= 3-day items while skipping paid/settled entries', () => {
    const debts = [
      { id: 'd1', person: 'Minh', direction: 'lent' as const, amount: 500_000, dueDate: '2026-12-21', note: '', settled: false, createdAt: '' },
      { id: 'd2', person: 'Lan', direction: 'borrowed' as const, amount: 200_000, dueDate: '2026-12-18', note: '', settled: true, createdAt: '' },
      { id: 'd3', person: 'Nam', direction: 'lent' as const, amount: 300_000, dueDate: '2026-12-30', note: '', settled: false, createdAt: '' },
    ];
    const bills = [
      { id: 'b1', name: 'Tiền phòng', kind: 'expense' as const, amount: 3_000_000, note: '', dueDay: 22 },
      { id: 'b2', name: 'Internet', kind: 'expense' as const, amount: 200_000, note: '', dueDay: 10, lastPaidMonth: '2026-12' },
      { id: 'b3', name: 'Gym', kind: 'expense' as const, amount: 400_000, note: '', dueDay: 28 },
    ];

    const res = findDueFinanceReminders(debts, bills, '2026-12-20', 3);
    expect(res.dueDebts.map((d) => d.debt.id)).toEqual(['d1']);
    expect(res.dueDebts[0].daysLeft).toBe(1);
    expect(res.dueBills.map((b) => b.bill.id)).toEqual(['b1']);
    expect(res.dueBills[0].daysLeft).toBe(2);
  });
});

describe('Feature 3: Task Subtasks & Quantitative Goal Metrics', () => {
  it('computes subtask completion summary and clamped goal metric percentage', () => {
    expect(computeSubtaskSummary([])).toEqual({ total: 0, done: 0, pct: 0 });
    expect(
      computeSubtaskSummary([
        { id: '1', title: 'Đọc tài liệu', done: true },
        { id: '2', title: 'Viết nháp', done: true },
        { id: '3', title: 'Rà soát', done: false },
      ]),
    ).toEqual({ total: 3, done: 2, pct: 67 });

    expect(computeGoalMetricPct({ current: 120, target: 300, unit: 'trang' })).toBe(40);
    expect(computeGoalMetricPct({ current: 350, target: 300, unit: 'trang' })).toBe(100);
  });
});

describe('Feature 4: Multi-Month Finance Trend, MoM Spike Alerts & Deep Search', () => {
  it('aggregates 6-month trend excluding transfers, flags >= 15% category spikes, and searches without accents', () => {
    const txs: TransactionRecord[] = [
      makeTx({ id: '1', kind: 'income', category_id: 'c-sal', amount: 15_000_000, note: 'Lương T11', occurred_at: '2026-11-05T09:00:00+07:00' }),
      makeTx({ id: '2', kind: 'expense', category_id: 'c-food', amount: 2_000_000, note: 'Ăn uống T11', occurred_at: '2026-11-12T12:00:00+07:00' }),
      makeTx({ id: '3', kind: 'income', category_id: 'c-sal', amount: 16_000_000, note: 'Lương T12', occurred_at: '2026-12-05T09:00:00+07:00' }),
      makeTx({ id: '4', kind: 'expense', category_id: 'c-food', amount: 2_800_000, note: 'Ăn uống lẩu nướng', occurred_at: '2026-12-14T19:00:00+07:00' }),
      makeTx({ id: '5', kind: 'expense', category_id: null, amount: 5_000_000, note: '[TRANSFER:x1] Rút ATM', occurred_at: '2026-12-15T10:00:00+07:00' }),
    ];
    const catMap = new Map([['c-food', 'Ăn uống'], ['c-sal', 'Lương']]);
    const walletMap = new Map([['w-1', 'Techcombank']]);

    const trend = computeMultiMonthTrend(txs, '2026-12', 6);
    expect(trend).toHaveLength(6);
    expect(trend[4]).toMatchObject({ monthKey: '2026-11', income: 15_000_000, expense: 2_000_000, net: 13_000_000 });
    expect(trend[5]).toMatchObject({ monthKey: '2026-12', income: 16_000_000, expense: 2_800_000, net: 13_200_000 });

    const spikes = computeCategoryMoMSpikes(txs, '2026-12', '2026-11', catMap);
    expect(spikes).toHaveLength(1);
    expect(spikes[0]).toMatchObject({ categoryName: 'Ăn uống', deltaAmount: 800_000, deltaPct: 40 });

    const found = searchTransactionsMultiMonth(
      txs,
      { keyword: 'lau nuong', kind: 'expense', minAmount: 1_000_000 },
      walletMap,
      catMap,
    );
    expect(found.map((t) => t.id)).toEqual(['4']);
  });
});

describe('Features 5 & 6: Web Share Target, Onboarding Profiles & Monthly Report Text', () => {
  it('configures PWA share_target in manifest.webmanifest and /share-receipt handler in sw.js', () => {
    const rootDir = path.resolve(__dirname, '..');
    const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'public/manifest.webmanifest'), 'utf8')) as {
      share_target?: { action: string; method: string; enctype: string };
    };
    expect(manifest.share_target?.action).toBe('/share-receipt');
    expect(manifest.share_target?.method).toBe('POST');
    expect(manifest.share_target?.enctype).toBe('multipart/form-data');

    const swSrc = fs.readFileSync(path.join(rootDir, 'public/sw.js'), 'utf8');
    expect(swSrc).toContain('/share-receipt');
    expect(swSrc).toContain('/finance?action=shared-receipt');
  });

  it('provides 3 starter onboarding profiles and masks currency in monthly summary text when hideAmounts is on', () => {
    expect(ONBOARDING_PROFILES.map((p) => p.id)).toEqual(['student', 'office', 'freelancer']);
    for (const p of ONBOARDING_PROFILES) {
      expect(p.habits).toHaveLength(3);
      expect(p.tasks).toHaveLength(3);
    }

    const maskedText = buildMonthlyReportText({
      monthKey: '2026-12',
      monthData: {
        month_key: '2026-12',
        prev_month_key: '2026-11',
        tasks_planned: 20,
        tasks_completed: 16,
        task_completion_pct: 80,
        prev_task_completion_pct: 70,
        delta_task_completion_pct: 10,
        focus_minutes_total: 600,
        prev_focus_minutes_total: 400,
        delta_focus_minutes: 200,
        habits_completed_count: 30,
        prev_habits_completed_count: 25,
        delta_habits_completed: 5,
        streak_days_preserved: 18,
        prev_streak_days_preserved: 15,
        delta_streak_days: 3,
        total_income: 15_000_000,
        total_expense: 5_000_000,
        prev_total_expense: 6_000_000,
        delta_expense: -1_000_000,
        net_savings: 10_000_000,
        prev_net_savings: 8_000_000,
        delta_net_savings: 2_000_000,
      },
      weekly: {
        thisWeekDisciplinePct: 85,
        prevWeekDisciplinePct: 75,
        deltaDisciplinePct: 10,
        focusMinutes30d: 600,
        streakDays84d: 40,
        activeDays84d: 50,
      },
      hideAmounts: true,
    });
    expect(maskedText).toContain('*** đ');
    expect(maskedText).not.toContain('15.000.000');
  });
});
