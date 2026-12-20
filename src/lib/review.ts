import type { DailyReviewRecord, MonthlyGrowthRecord } from './domainTypes';
import { isTransferTransaction } from './finance';
import { shiftDateKey } from './schedule';
import { formatLocalDateKey } from './timezone';

function resolveLocalDayKey(isoOrDate: string): string {
  const raw = String(isoOrDate ?? '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw.slice(0, 10);
  return formatLocalDateKey(parsed);
}

export interface DisciplineInputs {
  tasksPlanned: number;
  tasksCompleted: number;
  habitsTotal: number;
  habitsCompleted: number;
}

export function computeDisciplineScore(input: DisciplineInputs): number {
  const hasTasks = input.tasksPlanned > 0;
  const hasHabits = input.habitsTotal > 0;

  if (!hasTasks && !hasHabits) return 0;

  const taskPct = hasTasks
    ? Math.min(100, (Math.max(0, input.tasksCompleted) / input.tasksPlanned) * 100)
    : 0;
  const habitPct = hasHabits
    ? Math.min(100, (Math.max(0, input.habitsCompleted) / input.habitsTotal) * 100)
    : 0;

  if (hasTasks && hasHabits) {
    return Math.round((taskPct * 0.6 + habitPct * 0.4) * 100) / 100;
  }
  return Math.round((hasTasks ? taskPct : habitPct) * 100) / 100;
}

export function formatSignedDelta(value: number, suffix: string = ''): string {
  if (!Number.isFinite(value) || value === 0) {
    return `0${suffix}`;
  }
  const sign = value > 0 ? '+' : '';
  const rounded = Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.00$/, '');
  return `${sign}${rounded}${suffix}`;
}

export interface AutoDailySourceData {
  userId: string;
  tasks: {
    scheduled_date: string | null;
    status: string;
    actual_focus_minutes: number;
  }[];
  activeHabitCount: number;
  habitLogs: { log_date: string; completed: boolean }[];
  transactions: {
    kind: 'income' | 'expense';
    amount: number;
    occurred_at: string;
    note?: string | null;
  }[];
  savedReviews?: DailyReviewRecord[];
  targetPct: number;
}

/**
 * Automatically builds daily discipline & activity records directly from tasks,
 * focus minutes, habits, and finance transactions — no manual "Chốt sổ" required.
 */
export function synthesizeAutoDailyReviews(src: AutoDailySourceData): DailyReviewRecord[] {
  const dateSet = new Set<string>();
  const tasksByDate = new Map<string, { planned: number; done: number; focus: number }>();
  const habitsByDate = new Map<string, number>();
  const expenseByDate = new Map<string, number>();
  const savedByDate = new Map<string, DailyReviewRecord>();

  for (const r of src.savedReviews ?? []) {
    savedByDate.set(r.review_date, r);
    dateSet.add(r.review_date);
  }

  for (const t of src.tasks) {
    if (!t.scheduled_date) continue;
    dateSet.add(t.scheduled_date);
    const agg = tasksByDate.get(t.scheduled_date) ?? { planned: 0, done: 0, focus: 0 };
    agg.planned += 1;
    if (t.status === 'done') agg.done += 1;
    agg.focus += Math.max(0, Number(t.actual_focus_minutes) || 0);
    tasksByDate.set(t.scheduled_date, agg);
  }

  for (const l of src.habitLogs) {
    if (!l.completed || !l.log_date) continue;
    dateSet.add(l.log_date);
    habitsByDate.set(l.log_date, (habitsByDate.get(l.log_date) ?? 0) + 1);
  }

  for (const tx of src.transactions) {
    if (tx.kind !== 'expense' || isTransferTransaction(tx)) continue;
    const day = resolveLocalDayKey(tx.occurred_at);
    if (!day) continue;
    dateSet.add(day);
    expenseByDate.set(day, (expenseByDate.get(day) ?? 0) + (Number(tx.amount) || 0));
  }

  const nowIso = new Date().toISOString();
  const sortedDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));

  return sortedDates.map((dateKey) => {
    const tAgg = tasksByDate.get(dateKey) ?? { planned: 0, done: 0, focus: 0 };
    const habitsDone = habitsByDate.get(dateKey) ?? 0;
    const expense = expenseByDate.get(dateKey) ?? 0;
    const saved = savedByDate.get(dateKey);
    const hasActivity = tAgg.planned > 0 || habitsDone > 0;
    const habitsTotal = hasActivity || src.activeHabitCount > 0 ? Math.max(src.activeHabitCount, habitsDone) : 0;

    const liveDiscipline = computeDisciplineScore({
      tasksPlanned: tAgg.planned,
      tasksCompleted: tAgg.done,
      habitsTotal: habitsDone > 0 || tAgg.planned > 0 ? habitsTotal : 0,
      habitsCompleted: habitsDone,
    });

    const disciplinePct = hasActivity
      ? liveDiscipline
      : Number(saved?.discipline_pct ?? 0);
    const streakPreserved = hasActivity
      ? disciplinePct >= src.targetPct
      : Boolean(saved?.streak_preserved);

    return {
      id: saved?.id ?? `auto-${dateKey}`,
      user_id: src.userId,
      review_date: dateKey,
      tasks_planned: tAgg.planned || saved?.tasks_planned || 0,
      tasks_completed: tAgg.done || saved?.tasks_completed || 0,
      tasks_missed: Math.max(0, tAgg.planned - tAgg.done),
      focus_minutes_total: tAgg.focus || saved?.focus_minutes_total || 0,
      habits_completed: habitsDone || saved?.habits_completed || 0,
      habits_total: habitsTotal || saved?.habits_total || 0,
      day_expense_total: expense || saved?.day_expense_total || 0,
      discipline_pct: disciplinePct,
      streak_preserved: streakPreserved,
      reflection_note: saved?.reflection_note ?? '',
      created_at: saved?.created_at ?? nowIso,
      updated_at: saved?.updated_at ?? nowIso,
    };
  });
}

export interface AutoWeeklyGrowthSummary {
  thisWeekDisciplinePct: number;
  prevWeekDisciplinePct: number;
  deltaDisciplinePct: number;
  focusMinutes30d: number;
  streakDays84d: number;
  activeDays84d: number;
}

export function computeAutoWeeklyGrowthSummary(
  reviews: DailyReviewRecord[],
  todayKey: string,
): AutoWeeklyGrowthSummary {
  const startThisWeek = shiftDateKey(todayKey, -6);
  const startPrevWeek = shiftDateKey(todayKey, -13);
  const start30d = shiftDateKey(todayKey, -29);
  const start84d = shiftDateKey(todayKey, -83);

  const avgOf = (rows: DailyReviewRecord[]) => {
    const active = rows.filter((r) => r.tasks_planned > 0 || r.habits_completed > 0 || r.discipline_pct > 0);
    if (!active.length) return 0;
    return Math.round(active.reduce((s, r) => s + Number(r.discipline_pct || 0), 0) / active.length);
  };

  const thisWeekRows = reviews.filter((r) => r.review_date >= startThisWeek && r.review_date <= todayKey);
  const prevWeekRows = reviews.filter((r) => r.review_date >= startPrevWeek && r.review_date < startThisWeek);
  const last30Rows = reviews.filter((r) => r.review_date >= start30d && r.review_date <= todayKey);
  const last84Rows = reviews.filter((r) => r.review_date >= start84d && r.review_date <= todayKey);

  const thisWeekDisciplinePct = avgOf(thisWeekRows);
  const prevWeekDisciplinePct = avgOf(prevWeekRows);

  return {
    thisWeekDisciplinePct,
    prevWeekDisciplinePct,
    deltaDisciplinePct: thisWeekDisciplinePct - prevWeekDisciplinePct,
    focusMinutes30d: last30Rows.reduce((s, r) => s + Number(r.focus_minutes_total || 0), 0),
    streakDays84d: last84Rows.filter((r) => r.streak_preserved).length,
    activeDays84d: last84Rows.filter((r) => r.tasks_planned > 0 || r.habits_completed > 0).length,
  };
}

export function buildAutoMonthlyGrowth(
  monthKey: string,
  prevMonthKey: string,
  allReviews: DailyReviewRecord[],
  allTransactions: { kind: 'income' | 'expense'; amount: number; occurred_at: string; note?: string | null }[],
): MonthlyGrowthRecord {
  const summarizeMonth = (mk: string) => {
    const rows = allReviews.filter((r) => r.review_date.startsWith(mk));
    const planned = rows.reduce((s, r) => s + r.tasks_planned, 0);
    const completed = rows.reduce((s, r) => s + r.tasks_completed, 0);
    const pct = planned > 0 ? Math.round((completed / planned) * 1000) / 10 : 0;
    const focus = rows.reduce((s, r) => s + r.focus_minutes_total, 0);
    const habits = rows.reduce((s, r) => s + r.habits_completed, 0);
    const streakDays = rows.filter((r) => r.streak_preserved).length;

    let income = 0;
    let expense = 0;
    for (const tx of allTransactions) {
      if (isTransferTransaction(tx)) continue;
      if (!resolveLocalDayKey(tx.occurred_at).startsWith(mk)) continue;
      const val = Number(tx.amount) || 0;
      if (tx.kind === 'income') income += val;
      else expense += val;
    }

    return {
      planned,
      completed,
      pct,
      focus,
      habits,
      streakDays,
      income,
      expense,
      netSavings: income - expense,
    };
  };

  const cur = summarizeMonth(monthKey);
  const prev = summarizeMonth(prevMonthKey);

  return {
    month_key: monthKey,
    prev_month_key: prevMonthKey,
    tasks_planned: cur.planned,
    tasks_completed: cur.completed,
    task_completion_pct: cur.pct,
    prev_task_completion_pct: prev.pct,
    delta_task_completion_pct: Math.round((cur.pct - prev.pct) * 10) / 10,
    focus_minutes_total: cur.focus,
    prev_focus_minutes_total: prev.focus,
    delta_focus_minutes: cur.focus - prev.focus,
    habits_completed_count: cur.habits,
    prev_habits_completed_count: prev.habits,
    delta_habits_completed: cur.habits - prev.habits,
    streak_days_preserved: cur.streakDays,
    prev_streak_days_preserved: prev.streakDays,
    delta_streak_days: cur.streakDays - prev.streakDays,
    total_income: cur.income,
    total_expense: cur.expense,
    prev_total_expense: prev.expense,
    delta_expense: cur.expense - prev.expense,
    net_savings: cur.netSavings,
    prev_net_savings: prev.netSavings,
    delta_net_savings: cur.netSavings - prev.netSavings,
  };
}
