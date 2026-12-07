import type {
  DailyReviewRecord,
  MonthlyGrowthRecord,
} from '../../lib/domainTypes';
import { computeDisciplineScore } from '../../lib/review';
import { shiftDateKey } from '../../lib/schedule';
import { supabase } from '../../lib/supabase';
import type { TaskRecord } from '../../lib/types';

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

export async function loadDailyReviewSnapshot(
  userId: string,
  dateKey: string,
): Promise<DailyReviewSnapshot> {
  const client = requireClient();
  const startIso = `${dateKey}T00:00:00+07:00`;
  const endIso = `${shiftDateKey(dateKey, 1)}T00:00:00+07:00`;

  const [tasksRes, habitsRes, logsRes, txRes, reviewRes, settingsRes] = await Promise.all([
    client
      .from('tasks')
      .select('*')
      .eq('user_id', userId)
      .eq('scheduled_date', dateKey)
      .order('priority', { ascending: true }),
    client.from('habits').select('id').eq('user_id', userId).eq('is_active', true),
    client
      .from('habit_logs')
      .select('id')
      .eq('user_id', userId)
      .eq('log_date', dateKey)
      .eq('completed', true),
    client
      .from('transactions')
      .select('amount')
      .eq('user_id', userId)
      .eq('kind', 'expense')
      .gte('occurred_at', startIso)
      .lt('occurred_at', endIso),
    client
      .from('daily_reviews')
      .select('*')
      .eq('user_id', userId)
      .eq('review_date', dateKey)
      .maybeSingle(),
    client
      .from('user_settings')
      .select('daily_discipline_target_pct')
      .eq('user_id', userId)
      .maybeSingle(),
  ]);

  const tasks = (tasksRes.data ?? []) as TaskRecord[];
  const completedTasks = tasks.filter((t) => t.status === 'done');
  const incompleteTasks = tasks.filter((t) => t.status !== 'done');
  const focusMinutesTotal = tasks.reduce((sum, t) => sum + t.actual_focus_minutes, 0);
  const habitsTotal = (habitsRes.data ?? []).length;
  const habitsCompleted = (logsRes.data ?? []).length;
  const dayExpenseTotal = (txRes.data ?? []).reduce((sum, r) => sum + Number(r.amount), 0);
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
}

export async function saveDailyReview(
  userId: string,
  snapshot: DailyReviewSnapshot,
  reflectionNote: string,
): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('daily_reviews').upsert(
    {
      user_id: userId,
      review_date: snapshot.dateKey,
      tasks_planned: snapshot.completedTasks.length + snapshot.incompleteTasks.length,
      tasks_completed: snapshot.completedTasks.length,
      tasks_missed: snapshot.incompleteTasks.length,
      focus_minutes_total: snapshot.focusMinutesTotal,
      habits_completed: snapshot.habitsCompleted,
      habits_total: snapshot.habitsTotal,
      day_expense_total: snapshot.dayExpenseTotal,
      discipline_pct: snapshot.disciplinePct,
      streak_preserved: snapshot.streakPreserved,
      reflection_note: reflectionNote.trim(),
    },
    { onConflict: 'user_id,review_date' },
  );
  if (error) throw new Error('Không lưu được bảng tổng kết cuối ngày.');
}

export async function fetchMonthlyGrowth(monthKey: string): Promise<MonthlyGrowthRecord | null> {
  const client = requireClient();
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
