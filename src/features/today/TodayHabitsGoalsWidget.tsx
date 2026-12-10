import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Flame, Lock, Plus, Target, Trash2 } from 'lucide-react';
import { encodeGoalTier, parseGoalTier, type GoalTier } from '../../lib/calendar';
import type { GoalStatus } from '../../lib/domainTypes';
import { buildRecentDateGrid, canEditHabitLog, computeGoalProgress } from '../../lib/habits';
import { useAuth } from '../auth/AuthContext';
import {
  archiveHabit, createGoal, createHabit, deleteGoal, listGoals, listHabits,
  listRecentHabitLogs, listTasksLinkedToGoals, toggleHabitForDate, updateGoalStatus,
} from '../habits/habitService';

export function TodayHabitsGoalsWidget({ todayKey }: { todayKey: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const gridDays = buildRecentDateGrid(todayKey, 14);

  const [tab, setTab] = useState<'habits' | 'goals'>('habits');
  const [habitTitle, setHabitTitle] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTier, setGoalTier] = useState<GoalTier>('main');
  const [goalDate, setGoalDate] = useState(todayKey);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const habitsQuery = useQuery({
    queryKey: ['habits', 'list', user?.id],
    queryFn: () => (user ? listHabits(user.id) : Promise.resolve([])),
    enabled: Boolean(user),
  });
  const logsQuery = useQuery({
    queryKey: ['habits', 'logs', user?.id, todayKey],
    queryFn: () => (user ? listRecentHabitLogs(user.id, todayKey, 60) : Promise.resolve([])),
    enabled: Boolean(user),
  });
  const goalsQuery = useQuery({
    queryKey: ['goals', 'list', user?.id],
    queryFn: () => (user ? listGoals(user.id) : Promise.resolve([])),
    enabled: Boolean(user),
  });
  const linkedTasksQuery = useQuery({
    queryKey: ['goals', 'tasks', user?.id],
    queryFn: () => (user ? listTasksLinkedToGoals(user.id) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['habits'] }),
      queryClient.invalidateQueries({ queryKey: ['goals'] }),
      queryClient.invalidateQueries({ queryKey: ['review'] }),
    ]);
  };

  const runAction = async (fn: () => Promise<void>, fallback: string): Promise<boolean> => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await fn();
      await refresh();
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleAddHabit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const ok = await runAction(() => createHabit(user.id, habitTitle), 'Không thêm được thói quen.');
    if (ok) setHabitTitle('');
  };

  const handleAddGoal = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const ok = await runAction(
      () => createGoal(user.id, goalTitle, encodeGoalTier(goalTier), goalDate || null),
      'Không thêm được mục tiêu.',
    );
    if (ok) setGoalTitle('');
  };

  const logsByHabit = new Map<string, Set<string>>();
  for (const log of logsQuery.data ?? []) {
    if (!log.completed) continue;
    const s = logsByHabit.get(log.habit_id) ?? new Set<string>();
    s.add(log.log_date);
    logsByHabit.set(log.habit_id, s);
  }

  const habits = habitsQuery.data ?? [];
  const goals = goalsQuery.data ?? [];
  const linkedTasks = linkedTasksQuery.data ?? [];

  return (
    <section id="today-habits" className="glass-panel rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/70 pb-3 dark:border-slate-800">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          {tab === 'habits' ? (
            <Flame className="h-4 w-4 text-amber-500" aria-hidden="true" />
          ) : (
            <Target className="h-4 w-4 text-emerald-500" aria-hidden="true" />
          )}
          <span>Thói quen &amp; Mục tiêu</span>
        </h2>

        <div className="inline-flex rounded-xl border border-stone-200 p-0.5 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setTab('habits')}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              tab === 'habits'
                ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Thói quen ({habits.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('goals')}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              tab === 'goals'
                ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Mục tiêu ({goals.length})
          </button>
        </div>
      </div>

      {errorMsg && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      {tab === 'habits' ? (
        <div className="mt-3 space-y-3">
          <form onSubmit={handleAddHabit} className="flex gap-2">
            <input
              aria-label="Tên thói quen mới"
              type="text"
              required
              value={habitTitle}
              onChange={(e) => setHabitTitle(e.target.value)}
              placeholder="Thêm thói quen hằng ngày..."
              className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white/85 px-3 py-1.5 text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/85"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm</span>
            </button>
          </form>

          {!habits.length ? (
            <p className="text-xs text-slate-500">Chưa có thói quen nào.</p>
          ) : (
            <ul className="space-y-2.5">
              {habits.map((h) => {
                const doneSet = logsByHabit.get(h.id) ?? new Set<string>();
                const doneToday = doneSet.has(todayKey);
                return (
                  <li key={h.id} className="rounded-xl border border-stone-200/80 bg-white/50 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <button
                          type="button"
                          disabled={busy || !user || !canEditHabitLog(doneToday)}
                          title={doneToday ? 'Streak hôm nay đã khóa sau khi hoàn thành' : 'Đánh dấu hoàn thành hôm nay (sẽ khóa sau khi tích)'}
                          onClick={() =>
                            user && canEditHabitLog(doneToday) && void runAction(() => toggleHabitForDate(user.id, h, todayKey, todayKey, doneToday), 'Không cập nhật được thói quen.')
                          }
                          className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                            doneToday
                              ? 'cursor-not-allowed border-emerald-600 bg-emerald-600 text-white opacity-95'
                              : 'border-stone-300 text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                          }`}
                        >
                          {doneToday ? <Lock className="h-3 w-3" aria-hidden="true" /> : <Check className="h-3 w-3" aria-hidden="true" />}
                          <span>{doneToday ? 'Đã khóa' : 'Tích'}</span>
                        </button>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">{h.title}</p>
                          <p className="num-tabular text-[10px] text-slate-500">
                            Streak: <strong>{h.current_streak}</strong> ngày | Kỷ lục: {h.best_streak}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Xóa thói quen"
                        onClick={() => void runAction(() => archiveHabit(h.id), 'Không xóa được thói quen.')}
                        className="rounded p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1" aria-label="14 ngày gần nhất">
                      {gridDays.map((day) => {
                        const active = doneSet.has(day);
                        const editable = canEditHabitLog(active);
                        return (
                          <button
                            key={day}
                            type="button"
                            disabled={busy || !user || !editable}
                            title={`${day}: ${active ? 'Đã hoàn thành (Đã khóa)' : 'Chưa xong — bấm để tích'}`}
                            onClick={() =>
                              user && editable && void runAction(() => toggleHabitForDate(user.id, h, day, todayKey, active), 'Không cập nhật được ngày thói quen.')
                            }
                            className={`h-3.5 w-3.5 rounded-xs border transition ${
                              active
                                ? 'cursor-not-allowed border-emerald-700 bg-emerald-500'
                                : 'border-stone-200 bg-stone-100 hover:border-amber-400 dark:border-slate-700 dark:bg-slate-800'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <form onSubmit={handleAddGoal} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <select aria-label="Cấp mục tiêu" value={goalTier} onChange={(e) => setGoalTier(e.target.value as GoalTier)} className="rounded-xl border border-stone-300 bg-white/85 px-2 py-1.5 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-950/85">
              <option value="main">Mục tiêu chính</option>
              <option value="sub">Mục tiêu phụ</option>
            </select>
            <input aria-label="Tên mục tiêu" type="text" required value={goalTitle} onChange={(e) => setGoalTitle(e.target.value)} placeholder="Thêm mục tiêu mới..." className="rounded-xl border border-stone-300 bg-white/85 px-2.5 py-1.5 text-xs sm:col-span-5 dark:border-slate-700 dark:bg-slate-950/85" />
            <input aria-label="Ngày hạn" type="date" value={goalDate} onChange={(e) => setGoalDate(e.target.value)} className="num-tabular rounded-xl border border-stone-300 bg-white/85 px-2 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950/85" />
            <button type="submit" disabled={busy} className="rounded-xl bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2 dark:bg-amber-400 dark:text-slate-950">
              Thêm
            </button>
          </form>

          {!goals.length ? (
            <p className="text-xs text-slate-500">Chưa có mục tiêu nào.</p>
          ) : (
            <ul className="space-y-2">
              {goals.slice(0, 8).map((goal) => {
                const progress = computeGoalProgress(goal.id, linkedTasks);
                const { tier } = parseGoalTier(goal.description);
                const pct = goal.status === 'completed' ? 100 : progress.pct;
                return (
                  <li key={goal.id} className="rounded-xl border border-stone-200/80 bg-white/50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                        [{tier === 'main' ? 'Chính' : 'Phụ'}] {goal.title}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <select
                          aria-label={`Trạng thái ${goal.title}`}
                          value={goal.status}
                          onChange={(e) => void runAction(() => updateGoalStatus(goal.id, e.target.value as GoalStatus), 'Không cập nhật được mục tiêu.')}
                          className="rounded-lg border border-stone-300 bg-white px-1.5 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                        >
                          <option value="active">Đang làm</option>
                          <option value="paused">Tạm dừng</option>
                          <option value="completed">Hoàn thành</option>
                        </select>
                        <button type="button" aria-label="Xóa mục tiêu" onClick={() => void runAction(() => deleteGoal(goal.id), 'Không xóa được mục tiêu.')} className="text-slate-400 hover:text-rose-500">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200/80 dark:bg-slate-800">
                      <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
