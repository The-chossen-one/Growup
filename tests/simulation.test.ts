import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { isSafeHttpUrl, normalizeAiModelId, pickDailyFallbackQuote } from '../src/features/ai/aiService';
import {
  buildMonthCalendarCells,
  getMonthDateRange,
  shiftMonthKey,
} from '../src/lib/calendar';
import { parseBackupJson } from '../src/lib/energyAndBackup';
import {
  buildTransferNote,
  computeBudgetProgress,
  computeSafeToSpendDaily,
  summarizeCashflow,
} from '../src/lib/finance';
import { computeElapsedMinutes, computeRemainingSeconds, formatClock } from '../src/lib/focus';
import { canCheckInHabitDate, computeGoalProgress, computeHabitStreak } from '../src/lib/habits';
import { buildFocusEndScheduleDate } from '../src/lib/notifications';
import {
  getCachedOfflineQuery,
  patchOfflineQueries,
  setOfflineQueryClient,
  type StorageLike,
} from '../src/lib/offlineCache';
import {
  enqueueOfflineAction,
  flushOfflineQueue,
  listOfflineQueue,
} from '../src/lib/offlineSync';
import {
  buildAutoMonthlyGrowth,
  computeAutoWeeklyGrowthSummary,
  computeDisciplineScore,
  formatSignedDelta,
  synthesizeAutoDailyReviews,
} from '../src/lib/review';
import { autoPlaceTasksInDay, buildIsoWithOffset } from '../src/lib/schedule';
import { formatLocalDateKey, getPreviousMonthKey, resolveTimeZone } from '../src/lib/timezone';
import { parseVietnameseFinanceSpeech } from '../src/lib/voiceFinance';

vi.mock('../src/features/auth/AuthContext', () => ({
  useAuth: () => ({
    session: null,
    user: {
      id: 'sim-render-user',
      email: 'sim@local.test',
      app_metadata: {},
      user_metadata: {},
      aud: 'authenticated',
      created_at: '',
    },
    loading: false,
    configured: true,
    mfaRequired: false,
    signIn: async () => null,
    verifyMfaCode: async () => null,
    signUp: async () => ({ error: null, needsEmailConfirmation: false }),
    signOut: async () => undefined,
    signOutAllDevices: async () => undefined,
  }),
}));

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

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

  it('simulates all 7 modules working offline and auto-linking into Growth without manual review', async () => {
    const storage = createMemoryStorage();
    const qc = new QueryClient();
    setOfflineQueryClient(qc);
    const userId = 'sim-user-7';

    // 1. Offline query cache read/patch helper (Today, Habits, Focus, Notes, AI)
    qc.setQueryData(['habits', 'list', userId], [{ id: 'h-1', title: 'Doc sach' }]);
    patchOfflineQueries<{ id: string; title: string }[]>(['habits', 'list'], (old) => [
      ...old,
      { id: 'offline-h-2', title: 'Chay bo' },
    ]);
    const cachedHabits = getCachedOfflineQuery<{ id: string; title: string }[]>(['habits', 'list', userId], []);
    expect(cachedHabits).toHaveLength(2);
    expect(canCheckInHabitDate('2026-12-17', '2026-12-17', false)).toBe(true);
    expect(canCheckInHabitDate('2026-12-16', '2026-12-17', false)).toBe(false);

    // 2. Offline queue handles new habit/goal actions cleanly
    enqueueOfflineAction(
      userId,
      { type: 'create_goal', payload: { userId, title: 'Chay 5km', description: '[MAIN]', targetDate: '2026-12-30' } },
      'Them muc tieu',
      storage,
    );
    enqueueOfflineAction(
      userId,
      { type: 'update_goal_status', payload: { goalId: 'goal-1', status: 'completed' } },
      'Cap nhat muc tieu',
      storage,
    );
    enqueueOfflineAction(
      userId,
      { type: 'archive_habit', payload: { habitId: 'h-1' } },
      'An thoi quen',
      storage,
    );
    expect(listOfflineQueue(userId, storage)).toHaveLength(3);
    const executedTypes: string[] = [];
    const flushRes = await flushOfflineQueue(
      userId,
      async (item) => {
        executedTypes.push(item.action.type);
      },
      storage,
    );
    expect(flushRes.synced).toBe(3);
    expect(executedTypes).toEqual(['create_goal', 'update_goal_status', 'archive_habit']);

    // 3. Finance transfer exclusion + Safe-to-Spend + Vietnamese voice parsing
    const voiceParsed = parseVietnameseFinanceSpeech(
      'chi 45k ăn sáng tiền mặt',
      [{ id: 'food', name: 'Ăn uống', kind: 'expense' }],
      [{ id: 'w-cash', name: 'Tiền mặt', wallet_type: 'cash' }],
    );
    expect(voiceParsed.kind).toBe('expense');
    expect(voiceParsed.amount).toBe(45_000);
    expect(voiceParsed.categoryId).toBe('food');
    expect(voiceParsed.walletId).toBe('w-cash');
    const transferNote = buildTransferNote('tr-99', 'Techcombank', 'Tiết kiệm', 'Chuyển quỹ');
    const txs = [
      { kind: 'income' as const, amount: 15_000_000, occurred_at: '2026-12-01T08:00:00Z', note: 'Luong', category_id: 'inc-1' },
      { kind: 'expense' as const, amount: 1_500_000, occurred_at: '2026-12-10T08:00:00Z', note: 'An uong', category_id: 'food' },
      { kind: 'expense' as const, amount: 3_000_000, occurred_at: '2026-12-12T08:00:00Z', note: transferNote, category_id: null },
      { kind: 'income' as const, amount: 3_000_000, occurred_at: '2026-12-12T08:00:00Z', note: transferNote, category_id: null },
    ];
    const cash = summarizeCashflow(txs);
    expect(cash.totalIncome).toBe(15_000_000);
    expect(cash.totalExpense).toBe(1_500_000);
    const safeSpend = computeSafeToSpendDaily(
      [{ id: 'b-food', category_id: 'food', limit_amount: 3_000_000 }],
      txs,
      '2026-12',
      '2026-12-17',
    );
    expect(safeSpend.remainingBudget).toBe(1_500_000);
    expect(safeSpend.safePerDay).toBeGreaterThan(0);

    // 4. Review module auto-synthesizes growth across Schedule + Focus + Habits + Finance
    const autoReviews = synthesizeAutoDailyReviews({
      userId,
      tasks: [
        { scheduled_date: '2026-12-16', status: 'done', actual_focus_minutes: 60 },
        { scheduled_date: '2026-12-17', status: 'done', actual_focus_minutes: 45 },
      ],
      activeHabitCount: 1,
      habitLogs: [
        { log_date: '2026-12-16', completed: true },
        { log_date: '2026-12-17', completed: true },
      ],
      transactions: txs,
      targetPct: 70,
    });
    const weekly = computeAutoWeeklyGrowthSummary(autoReviews, '2026-12-17');
    expect(weekly.thisWeekDisciplinePct).toBe(100);
    expect(weekly.focusMinutes30d).toBe(105);
    expect(weekly.streakDays84d).toBe(2);
    const monthly = buildAutoMonthlyGrowth('2026-12', '2026-11', autoReviews, txs);
    expect(monthly.net_savings).toBe(13_500_000);
    expect(monthly.total_expense).toBe(1_500_000);

    // 5. AI model normalization + Settings timezone & backup JSON safety
    expect(normalizeAiModelId('gemini-3.1-pro')).toBe('gemini-2.5-flash');
    expect(resolveTimeZone('Invalid/Zone')).toBe('Asia/Ho_Chi_Minh');
    expect(() => parseBackupJson('{"version": 999}')).toThrow();
  });

  it('renders all 7 application module routes cleanly without runtime crashes or ErrorBoundary fallbacks', () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    const uid = 'sim-render-user';
    const today = formatLocalDateKey(new Date());
    const monthKey = today.slice(0, 7);

    qc.setQueryData(['finance', 'wallets', uid], [
      { id: 'w-1', user_id: uid, name: 'Tiền mặt', wallet_type: 'cash', balance: 1_500_000, currency: 'VND', created_at: '', updated_at: '' },
      { id: 'w-2', user_id: uid, name: 'Techcombank', wallet_type: 'bank', balance: 8_500_000, currency: 'VND', created_at: '', updated_at: '' },
    ]);
    qc.setQueryData(['finance', 'categories', uid], [
      { id: 'c-food', user_id: uid, name: 'Ăn uống', kind: 'expense', color_token: 'amber', created_at: '' },
      { id: 'c-sal', user_id: uid, name: 'Lương', kind: 'income', color_token: 'emerald', created_at: '' },
    ]);
    qc.setQueryData(['finance', 'transactions', uid, monthKey], [
      { id: 'tx-1', user_id: uid, wallet_id: 'w-2', category_id: 'c-sal', kind: 'income', amount: 15_000_000, note: 'Lương tháng', occurred_at: `${today}T08:00:00Z`, created_at: '' },
      { id: 'tx-2', user_id: uid, wallet_id: 'w-1', category_id: 'c-food', kind: 'expense', amount: 65_000, note: 'Ăn trưa', occurred_at: `${today}T12:00:00Z`, created_at: '' },
    ]);
    qc.setQueryData(['finance', 'budgets', uid, monthKey], [
      { id: 'b-1', user_id: uid, category_id: 'c-food', month_key: monthKey, limit_amount: 1_000_000, created_at: '', updated_at: '' },
    ]);
    qc.setQueryData(['habits', 'list', uid], [
      { id: 'h-1', user_id: uid, title: 'Đọc sách 20 phút', schedule_days: [1, 2, 3, 4, 5, 6, 7], current_streak: 4, best_streak: 9, is_active: true, created_at: '', updated_at: '' },
    ]);
    qc.setQueryData(['review', 'history', uid, today], [
      {
        id: `auto-${today}`,
        user_id: uid,
        review_date: today,
        tasks_planned: 3,
        tasks_completed: 3,
        tasks_missed: 0,
        focus_minutes_total: 75,
        habits_completed: 1,
        habits_total: 1,
        day_expense_total: 65_000,
        discipline_pct: 100,
        streak_preserved: true,
        reflection_note: '',
        created_at: '',
        updated_at: '',
      },
    ]);

    const routes: { path: string; expectedText: string }[] = [
      { path: '/', expectedText: 'Tài chính nhanh' },
      { path: '/schedule', expectedText: 'Lịch ngày' },
      { path: '/focus', expectedText: 'Focus' },
      { path: '/finance', expectedText: 'Hạn mức chi tiêu' },
      { path: '/ai', expectedText: 'Phiên mới' },
      { path: '/review', expectedText: 'Tăng trưởng Tự động' },
      { path: '/settings', expectedText: 'Cài đặt hệ thống NovaLife' },
    ];

    for (const route of routes) {
      const html = renderToString(
        createElement(
          QueryClientProvider,
          { client: qc },
          createElement(MemoryRouter, { initialEntries: [route.path] }, createElement(App)),
        ),
      );
      expect(html).not.toContain('sự cố hiển thị');
      expect(html).toContain(route.expectedText);
    }
  });
});
