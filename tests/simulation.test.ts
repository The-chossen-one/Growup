import { describe, expect, it } from 'vitest';
import { isSafeHttpUrl, pickDailyFallbackQuote } from '../src/features/ai/aiService';
import {
  buildMonthCalendarCells,
  getMonthDateRange,
  shiftMonthKey,
} from '../src/lib/calendar';
import { computeBudgetProgress, summarizeCashflow } from '../src/lib/finance';
import { computeElapsedMinutes, computeRemainingSeconds, formatClock } from '../src/lib/focus';
import { computeGoalProgress, computeHabitStreak } from '../src/lib/habits';
import { buildFocusEndScheduleDate } from '../src/lib/notifications';
import { computeDisciplineScore, formatSignedDelta } from '../src/lib/review';
import { autoPlaceTasksInDay, buildIsoWithOffset } from '../src/lib/schedule';
import { formatLocalDateKey, getPreviousMonthKey } from '../src/lib/timezone';

describe('end-to-end simulated personal system workflows', () => {
  it('simulates full daily loop: auto-schedule -> focus -> habit -> finance -> daily review', () => {
    const todayKey = formatLocalDateKey(new Date('2026-12-08T01:00:00.000Z'), 'Asia/Ho_Chi_Minh');
    expect(todayKey).toBe('2026-12-08');

    // 1. Auto-schedule 2 backlog tasks around a fixed gym block (17:00-18:00)
    const schedule = autoPlaceTasksInDay(
      [
        { id: 't-calisthenics', priority: 1, estimated_minutes: 45 },
        { id: 't-read', priority: 2, estimated_minutes: 30 },
      ],
      [
        {
          scheduled_start: buildIsoWithOffset(todayKey, 8 * 60),
          scheduled_end: buildIsoWithOffset(todayKey, 9 * 60),
        },
      ],
      { dateKey: todayKey, workStartTime: '08:00', workEndTime: '22:00', bufferMinutes: 5 },
    );
    expect(schedule.unplacedIds).toEqual([]);
    expect(schedule.placed[0].startMinutes).toBe(9 * 60 + 5);

    // 2. Focus session starts and syncs countdown + notification schedule
    const startIso = '2026-12-08T02:05:00.000Z';
    const notifAt = buildFocusEndScheduleDate(startIso, 45);
    expect(notifAt?.toISOString()).toBe('2026-12-08T02:50:00.000Z');
    const midRemaining = computeRemainingSeconds(startIso, 45, Date.parse('2026-12-08T02:20:00.000Z'));
    expect(formatClock(midRemaining)).toBe('30:00');
    expect(computeElapsedMinutes(startIso, '2026-12-08T02:50:00.000Z')).toBe(45);

    // 3. Habit streak self-corrects when accidental check is reverted
    const afterCheck = computeHabitStreak(['2026-12-06', '2026-12-07', '2026-12-08'], todayKey);
    expect(afterCheck).toEqual({ currentStreak: 3, bestStreak: 3 });
    const afterRevert = computeHabitStreak(['2026-12-06', '2026-12-07'], todayKey);
    expect(afterRevert).toEqual({ currentStreak: 2, bestStreak: 2 });

    // 4. Finance cashflow + budget alert
    const cash = summarizeCashflow([
      { kind: 'income', amount: 12_000_000 },
      { kind: 'expense', amount: 450_000 },
    ]);
    expect(cash.netCashflow).toBe(11_550_000);
    const budgets = computeBudgetProgress(
      [{ id: 'b1', category_id: 'food', limit_amount: 400_000 }],
      [{ category_id: 'food', kind: 'expense', amount: 450_000 }],
    );
    expect(budgets[0].isExceeded).toBe(true);

    // 5. Daily review discipline score & monthly comparison helpers
    const score = computeDisciplineScore({
      tasksPlanned: 2,
      tasksCompleted: 2,
      habitsTotal: 2,
      habitsCompleted: 1,
    });
    expect(score).toBe(80);
    expect(score >= 70).toBe(true);
    expect(formatSignedDelta(15.5, '%')).toBe('+15.50%');
    expect(getPreviousMonthKey('2026-01')).toBe('2025-12');
  });

  it('blocks XSS and non-HTTP citation URLs from AI grounding results', () => {
    expect(isSafeHttpUrl('https://developer.mozilla.org/en-US/')).toBe(true);
    expect(isSafeHttpUrl('http://127.0.0.1:5173')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeHttpUrl('')).toBe(false);
  });

  it('verifies full 12-month calendar integrity and goal linking', () => {
    let month = '2026-01';
    for (let i = 0; i < 12; i += 1) {
      const cells = buildMonthCalendarCells(month);
      const range = getMonthDateRange(month);
      const inMonth = cells.filter((c) => c.inCurrentMonth);
      expect(inMonth[0].dateKey).toBe(range.startDate);
      expect(inMonth[inMonth.length - 1].dateKey).toBe(range.endDate);
      expect(cells.length % 7).toBe(0);
      month = shiftMonthKey(month, 1);
    }
    expect(month).toBe('2027-01');

    expect(
      computeGoalProgress('goal-calisthenics', [
        { goal_id: 'goal-calisthenics', status: 'done' },
        { goal_id: 'goal-calisthenics', status: 'in_progress' },
      ]),
    ).toEqual({ total: 2, completed: 1, pct: 50 });
  });

  it('produces distinct daily quotes across 31 consecutive calendar days including year rollover', () => {
    const seenQuotes = new Set<string>();
    const startMs = Date.UTC(2026, 11, 20);
    for (let i = 0; i < 31; i += 1) {
      const d = new Date(startMs + i * 86_400_000);
      const dateKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
      const q = pickDailyFallbackQuote(dateKey);
      expect(q.quote_date).toBe(dateKey);
      expect(q.quote_text.length).toBeGreaterThan(10);
      seenQuotes.add(q.quote_text);
    }
    expect(seenQuotes.size).toBe(31);
  });
});
