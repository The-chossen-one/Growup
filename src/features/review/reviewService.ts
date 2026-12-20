import { shiftMonthKey } from '../../lib/calendar';
import type {
  DailyReviewRecord,
  HabitLogRecord,
  HabitRecord,
  MonthlyGrowthRecord,
  TransactionRecord,
} from '../../lib/domainTypes';
import { isTransferTransaction } from '../../lib/finance';
import { getOfflineQueryClient, loadLocalSettings, patchOfflineQueries } from '../../lib/offlineCache';
import { enqueueOfflineAction, isLikelyOfflineError, isNavigatorOnline } from '../../lib/offlineSync';
import {
  buildAutoMonthlyGrowth,
  computeDisciplineScore,
  synthesizeAutoDailyReviews,
} from '../../lib/review';
import { shiftDateKey } from '../../lib/schedule';
import { supabase } from '../../lib/supabase';
import type { TaskRecord, UserSettings } from '../../lib/types';

function requireClient() {
  if (!supabase) throw new Error('Chưa cấu hình kết nối Supabase.');
  return supabase;
}

export interface DailyReviewSnapshot {
  dateKey: string;
  completedTasks: TaskRecord[];
  incompleteTasks: TaskRecord[];
  focusMinutesTotal: number;
  habitsCompleted: number;
  habitsTotal: number;
  dayExpenseTotal: number;
  disciplinePct: number;
  targetPct: number;
  streakPreserved: boolean;
  existingReview: DailyReviewRecord | null;
}

function buildOfflineDailySnapshot(userId: string, dateKey: string): DailyReviewSnapshot {
  const qc = getOfflineQueryClient();
  const taskMap = new Map<string, TaskRecord>();
  if (qc) {
    for (const q of qc.getQueriesData<TaskRecord[]>({ queryKey: ['tasks'] })) {
      for (const t of q[1] ?? []) {
        if (t.scheduled_date === dateKey) taskMap.set(t.id, t);
      }
    }
  }
  const tasks = Array.from(taskMap.values()).sort((a, b) => a.priority - b.priority);
  const completedTasks = tasks.filter((t) => t.status === 'done');
  const incompleteTasks = tasks.filter((t) => t.status !== 'done');
  const focusMinutesTotal = tasks.reduce((sum, t) => sum + t.actual_focus_minutes, 0);

  const habits = qc?.getQueryData<HabitRecord[]>(['habits', 'list', userId]) ?? [];
  const logs = qc?.getQueryData<HabitLogRecord[]>(['habits', 'logs', userId, dateKey]) ?? [];
  const habitsTotal = habits.length;
  const habitsCompleted = logs.filter((l) => l.log_date === dateKey && l.completed).length;

  const monthKey = dateKey.slice(0, 7);
  const txs = qc?.getQueryData<TransactionRecord[]>(['finance', 'transactions', userId, monthKey]) ?? [];
  const dayExpenseTotal = txs
    .filter(
      (tx) =>
        tx.kind === 'expense' &&
        !isTransferTransaction(tx) &&
        tx.occurred_at.slice(0, 10) === dateKey,
    )
    .reduce((sum, tx) => sum + Number(tx.amount), 0);

  const settings = loadLocalSettings<UserSettings>(userId);
  const targetPct = Number(settings?.daily_discipline_target_pct ?? 70);
  const disciplinePct = computeDisciplineScore({
    tasksPlanned: tasks.length,
    tasksCompleted: completedTasks.length,
    habitsTotal,
    habitsCompleted,
  });

  return {
    dateKey,
    completedTasks,
    incompleteTasks,
    focusMinutesTotal,
    habitsCompleted,
    habitsTotal,
    dayExpenseTotal,
    disciplinePct,
    targetPct,
    streakPreserved: disciplinePct >= targetPct && (tasks.length > 0 || habitsTotal > 0),
    existingReview: null,
  };
}

export async function loadDailyReviewSnapshot(
  userId: string,
  dateKey: string,
): Promise<DailyReviewSnapshot> {
  if (!isNavigatorOnline()) {
    return buildOfflineDailySnapshot(userId, dateKey);
  }
  const client = requireClient();
  const startIso = `${dateKey}T00:00:00+07:00`;
  const endIso = `${shiftDateKey(dateKey, 1)}T00:00:00+07:00`;

  try {
    const [tasksRes, habitsRes, logsRes, txRes, reviewRes, settingsRes] = await Promise.all([
      client.from('tasks').select('*').eq('user_id', userId).eq('scheduled_date', dateKey).order('priority', { ascending: true }),
      client.from('habits').select('id').eq('user_id', userId).eq('is_active', true),
      client.from('habit_logs').select('habit_id').eq('user_id', userId).eq('log_date', dateKey).eq('completed', true),
      client.from('transactions').select('amount, note').eq('user_id', userId).eq('kind', 'expense').gte('occurred_at', startIso).lt('occurred_at', endIso),
      client.from('daily_reviews').select('*').eq('user_id', userId).eq('review_date', dateKey).maybeSingle(),
      client.from('user_settings').select('daily_discipline_target_pct').eq('user_id', userId).maybeSingle(),
    ]);

    const firstError = [tasksRes, habitsRes, logsRes, txRes, reviewRes, settingsRes].find((r) => r.error)?.error;
    if (firstError) throw firstError;

    const tasks = (tasksRes.data ?? []) as TaskRecord[];
    const completedTasks = tasks.filter((t) => t.status === 'done');
    const incompleteTasks = tasks.filter((t) => t.status !== 'done');
    const focusMinutesTotal = tasks.reduce((sum, t) => sum + t.actual_focus_minutes, 0);
    const activeHabitIds = new Set((habitsRes.data ?? []).map((h) => String((h as { id: unknown }).id)));
    const habitsTotal = activeHabitIds.size;
    const habitsCompleted = (logsRes.data ?? []).filter((l) =>
      activeHabitIds.has(String((l as { habit_id: unknown }).habit_id)),
    ).length;
    const dayExpenseTotal = (txRes.data ?? [])
      .filter((r) => !isTransferTransaction(r))
      .reduce((sum, r) => sum + Number(r.amount), 0);
    const targetPct = Number(settingsRes.data?.daily_discipline_target_pct ?? 70);

    const disciplinePct = computeDisciplineScore({
      tasksPlanned: tasks.length,
      tasksCompleted: completedTasks.length,
      habitsTotal,
      habitsCompleted,
    });

    return {
      dateKey,
      completedTasks,
      incompleteTasks,
      focusMinutesTotal,
      habitsCompleted,
      habitsTotal,
      dayExpenseTotal,
      disciplinePct,
      targetPct,
      streakPreserved: disciplinePct >= targetPct && (tasks.length > 0 || habitsTotal > 0),
      existingReview: (reviewRes.data as DailyReviewRecord | null) ?? null,
    };
  } catch (err) {
    if (isLikelyOfflineError(err)) return buildOfflineDailySnapshot(userId, dateKey);
    throw err;
  }
}

export async function saveDailyReview(
  userId: string,
  snapshot: DailyReviewSnapshot,
  reflectionNote: string,
): Promise<void> {
  const payload = {
    userId,
    reviewDate: snapshot.dateKey,
    tasksPlanned: snapshot.completedTasks.length + snapshot.incompleteTasks.length,
    tasksCompleted: snapshot.completedTasks.length,
    tasksMissed: snapshot.incompleteTasks.length,
    focusMinutesTotal: snapshot.focusMinutesTotal,
    habitsCompleted: snapshot.habitsCompleted,
    habitsTotal: snapshot.habitsTotal,
    dayExpenseTotal: snapshot.dayExpenseTotal,
    disciplinePct: snapshot.disciplinePct,
    streakPreserved: snapshot.streakPreserved,
    reflectionNote: reflectionNote.trim(),
  };
  const saveOffline = () => {
    const queued = enqueueOfflineAction(
      userId,
      { type: 'save_daily_review', payload },
      `Chốt sổ ngày ${snapshot.dateKey}`,
    );
    const nowIso = new Date().toISOString();
    const localReview: DailyReviewRecord = {
      id: snapshot.existingReview?.id ?? queued.id,
      user_id: userId,
      review_date: snapshot.dateKey,
      tasks_planned: payload.tasksPlanned,
      tasks_completed: payload.tasksCompleted,
      tasks_missed: payload.tasksMissed,
      focus_minutes_total: payload.focusMinutesTotal,
      habits_completed: payload.habitsCompleted,
      habits_total: payload.habitsTotal,
      day_expense_total: payload.dayExpenseTotal,
      discipline_pct: payload.disciplinePct,
      streak_preserved: payload.streakPreserved,
      reflection_note: payload.reflectionNote,
      created_at: nowIso,
      updated_at: nowIso,
    };
    patchOfflineQueries<DailyReviewSnapshot | null>(['review', 'daily', userId, snapshot.dateKey], (old) =>
      old ? { ...old, existingReview: localReview } : old,
    );
    patchOfflineQueries<DailyReviewRecord[]>(['review', 'history'], (old) => [
      ...old.filter((r) => r.review_date !== snapshot.dateKey),
      localReview,
    ]);
  };
  if (!isNavigatorOnline()) { saveOffline(); return; }
  const client = requireClient();
  const { error } = await client.from('daily_reviews').upsert(
    {
      user_id: userId,
      review_date: snapshot.dateKey,
      tasks_planned: payload.tasksPlanned,
      tasks_completed: payload.tasksCompleted,
      tasks_missed: payload.tasksMissed,
      focus_minutes_total: payload.focusMinutesTotal,
      habits_completed: payload.habitsCompleted,
      habits_total: payload.habitsTotal,
      day_expense_total: payload.dayExpenseTotal,
      discipline_pct: payload.disciplinePct,
      streak_preserved: payload.streakPreserved,
      reflection_note: payload.reflectionNote,
    },
    { onConflict: 'user_id,review_date' },
  );
  if (error) {
    if (isLikelyOfflineError(error)) { saveOffline(); return; }
    throw new Error('Không lưu được bảng tổng kết cuối ngày.');
  }
}

function collectOfflineAutoReviews(userId: string, startDate: string): DailyReviewRecord[] {
  const qc = getOfflineQueryClient();
  const taskMap = new Map<string, TaskRecord>();
  const txMap = new Map<string, TransactionRecord>();
  const logMap = new Map<string, HabitLogRecord>();
  let savedReviews: DailyReviewRecord[] = [];

  if (qc) {
    for (const q of qc.getQueriesData<TaskRecord[]>({ queryKey: ['tasks'] })) {
      for (const t of q[1] ?? []) {
        if (t?.id && t.scheduled_date && t.scheduled_date >= startDate) taskMap.set(t.id, t);
      }
    }
    for (const q of qc.getQueriesData<TransactionRecord[]>({ queryKey: ['finance', 'transactions'] })) {
      for (const tx of q[1] ?? []) {
        if (tx?.id && String(tx.occurred_at).slice(0, 10) >= startDate) txMap.set(tx.id, tx);
      }
    }
    for (const q of qc.getQueriesData<HabitLogRecord[]>({ queryKey: ['habits', 'logs'] })) {
      for (const l of q[1] ?? []) {
        if (l?.id && l.log_date >= startDate) logMap.set(l.id, l);
      }
    }
    for (const q of qc.getQueriesData<DailyReviewRecord[]>({ queryKey: ['review', 'history'] })) {
      if (Array.isArray(q[1]) && q[1].length > savedReviews.length) savedReviews = q[1];
    }
  }

  const habits = qc?.getQueryData<HabitRecord[]>(['habits', 'list', userId]) ?? [];
  const settings = loadLocalSettings<UserSettings>(userId);
  const targetPct = Number(settings?.daily_discipline_target_pct ?? 70);

  return synthesizeAutoDailyReviews({
    userId,
    tasks: Array.from(taskMap.values()),
    activeHabitCount: habits.length,
    habitLogs: Array.from(logMap.values()),
    transactions: Array.from(txMap.values()),
    savedReviews,
    targetPct,
  });
}

export async function listRecentDailyReviews(
  userId: string,
  endDateKey: string,
  days: number = 90,
): Promise<DailyReviewRecord[]> {
  const startDate = shiftDateKey(endDateKey, -days);
  if (!isNavigatorOnline()) {
    return collectOfflineAutoReviews(userId, startDate);
  }
  const client = requireClient();
  const startIso = `${startDate}T00:00:00+07:00`;

  try {
    const [tasksRes, habitsRes, logsRes, txRes, reviewsRes, settingsRes] = await Promise.all([
      client
        .from('tasks')
        .select('scheduled_date, status, actual_focus_minutes')
        .eq('user_id', userId)
        .gte('scheduled_date', startDate)
        .lte('scheduled_date', endDateKey),
      client.from('habits').select('id').eq('user_id', userId).eq('is_active', true),
      client
        .from('habit_logs')
        .select('habit_id, log_date, completed')
        .eq('user_id', userId)
        .gte('log_date', startDate)
        .lte('log_date', endDateKey)
        .eq('completed', true),
      client
        .from('transactions')
        .select('kind, amount, occurred_at, note')
        .eq('user_id', userId)
        .gte('occurred_at', startIso),
      client
        .from('daily_reviews')
        .select('*')
        .eq('user_id', userId)
        .gte('review_date', startDate)
        .order('review_date', { ascending: true }),
      client
        .from('user_settings')
        .select('daily_discipline_target_pct')
        .eq('user_id', userId)
        .maybeSingle(),
    ]);

    const firstErr =
      tasksRes.error ?? habitsRes.error ?? logsRes.error ?? txRes.error ?? reviewsRes.error ?? settingsRes.error;
    if (firstErr) {
      throw firstErr;
    }

    const activeHabitIds = new Set(((habitsRes.data ?? []) as { id: string }[]).map((h) => h.id));
    const filteredHabitLogs = ((logsRes.data ?? []) as { habit_id?: string; log_date: string; completed: boolean }[])
      .filter((l) => !l.habit_id || activeHabitIds.has(l.habit_id));

    const targetPct = Number(settingsRes.data?.daily_discipline_target_pct ?? 70);
    return synthesizeAutoDailyReviews({
      userId,
      tasks: (tasksRes.data ?? []) as { scheduled_date: string | null; status: string; actual_focus_minutes: number }[],
      activeHabitCount: activeHabitIds.size,
      habitLogs: filteredHabitLogs,
      transactions: (txRes.data ?? []) as { kind: 'income' | 'expense'; amount: number; occurred_at: string; note?: string | null }[],
      savedReviews: (reviewsRes.data ?? []) as DailyReviewRecord[],
      targetPct,
    });
  } catch (err) {
    if (isLikelyOfflineError(err)) {
      return collectOfflineAutoReviews(userId, startDate);
    }
    throw new Error('Không tải được dữ liệu kỷ luật tự động.');
  }
}

export async function fetchMonthlyGrowth(
  monthKey: string,
  userId?: string,
): Promise<MonthlyGrowthRecord | null> {
  const prevMonthKey = shiftMonthKey(monthKey, -1);
  const startDate = `${prevMonthKey}-01`;
  const [y, m] = monthKey.split('-').map(Number);
  const nextYear = m === 12 ? y + 1 : y;
  const nextMonth = m === 12 ? 1 : m + 1;
  const endExclusiveDate = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;

  if (!isNavigatorOnline() && userId) {
    const qc = getOfflineQueryClient();
    const txMap = new Map<string, TransactionRecord>();
    if (qc) {
      for (const q of qc.getQueriesData<TransactionRecord[]>({ queryKey: ['finance', 'transactions'] })) {
        for (const tx of q[1] ?? []) {
          if (tx?.id) txMap.set(tx.id, tx);
        }
      }
    }
    const autoReviews = collectOfflineAutoReviews(userId, startDate);
    return buildAutoMonthlyGrowth(monthKey, prevMonthKey, autoReviews, Array.from(txMap.values()));
  }

  const client = requireClient();

  if (userId) {
    try {
      const startIso = `${startDate}T00:00:00+07:00`;
      const endIso = `${endExclusiveDate}T00:00:00+07:00`;
      const [tasksRes, habitsRes, logsRes, txRes, reviewsRes, settingsRes] = await Promise.all([
        client
          .from('tasks')
          .select('scheduled_date, status, actual_focus_minutes')
          .eq('user_id', userId)
          .gte('scheduled_date', startDate)
          .lt('scheduled_date', endExclusiveDate),
        client.from('habits').select('id').eq('user_id', userId).eq('is_active', true),
        client
          .from('habit_logs')
          .select('habit_id, log_date, completed')
          .eq('user_id', userId)
          .gte('log_date', startDate)
          .lt('log_date', endExclusiveDate)
          .eq('completed', true),
        client
          .from('transactions')
          .select('kind, amount, occurred_at, note')
          .eq('user_id', userId)
          .gte('occurred_at', startIso)
          .lt('occurred_at', endIso),
        client
          .from('daily_reviews')
          .select('*')
          .eq('user_id', userId)
          .gte('review_date', startDate)
          .lt('review_date', endExclusiveDate),
        client
          .from('user_settings')
          .select('daily_discipline_target_pct')
          .eq('user_id', userId)
          .maybeSingle(),
      ]);

      const firstErr =
        tasksRes.error ?? habitsRes.error ?? logsRes.error ?? txRes.error ?? reviewsRes.error ?? settingsRes.error;
      if (firstErr) {
        throw firstErr;
      }

      const activeHabitIds = new Set(((habitsRes.data ?? []) as { id: string }[]).map((h) => h.id));
      const filteredHabitLogs = ((logsRes.data ?? []) as { habit_id?: string; log_date: string; completed: boolean }[])
        .filter((l) => !l.habit_id || activeHabitIds.has(l.habit_id));

      const targetPct = Number(settingsRes.data?.daily_discipline_target_pct ?? 70);
      const txs = (txRes.data ?? []) as { kind: 'income' | 'expense'; amount: number; occurred_at: string; note?: string | null }[];
      const autoReviews = synthesizeAutoDailyReviews({
        userId,
        tasks: (tasksRes.data ?? []) as { scheduled_date: string | null; status: string; actual_focus_minutes: number }[],
        activeHabitCount: activeHabitIds.size,
        habitLogs: filteredHabitLogs,
        transactions: txs,
        savedReviews: (reviewsRes.data ?? []) as DailyReviewRecord[],
        targetPct,
      });

      return buildAutoMonthlyGrowth(monthKey, prevMonthKey, autoReviews, txs);
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        const autoReviews = collectOfflineAutoReviews(userId, startDate);
        return buildAutoMonthlyGrowth(monthKey, prevMonthKey, autoReviews, []);
      }
      // Fall through to RPC fallback below
    }
  }

  const { data, error } = await client.rpc('get_monthly_growth', {
    p_month_key: monthKey,
  });

  if (error) {
    throw new Error('Không tải được bảng thống kê tháng. Kiểm tra hàm get_monthly_growth trên Supabase.');
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;

  return {
    month_key: String(row.month_key),
    prev_month_key: String(row.prev_month_key),
    tasks_planned: Number(row.tasks_planned),
    tasks_completed: Number(row.tasks_completed),
    task_completion_pct: Number(row.task_completion_pct),
    prev_task_completion_pct: Number(row.prev_task_completion_pct),
    delta_task_completion_pct: Number(row.delta_task_completion_pct),
    focus_minutes_total: Number(row.focus_minutes_total),
    prev_focus_minutes_total: Number(row.prev_focus_minutes_total),
    delta_focus_minutes: Number(row.delta_focus_minutes),
    habits_completed_count: Number(row.habits_completed_count),
    prev_habits_completed_count: Number(row.prev_habits_completed_count),
    delta_habits_completed: Number(row.delta_habits_completed),
    streak_days_preserved: Number(row.streak_days_preserved),
    prev_streak_days_preserved: Number(row.prev_streak_days_preserved),
    delta_streak_days: Number(row.delta_streak_days),
    total_income: Number(row.total_income),
    total_expense: Number(row.total_expense),
    prev_total_expense: Number(row.prev_total_expense),
    delta_expense: Number(row.delta_expense),
    net_savings: Number(row.net_savings),
    prev_net_savings: Number(row.prev_net_savings),
    delta_net_savings: Number(row.delta_net_savings),
  };
}
