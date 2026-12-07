import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Flame, Trash2 } from 'lucide-react';
import { buildRecentDateGrid } from '../../lib/habits';
import { useTodayKey } from '../../lib/useTodayKey';
import { useAuth } from '../auth/AuthContext';
import { GoalsSection } from './GoalsSection';
import {
  archiveHabit,
  createGoal,
  createHabit,
  deleteGoal,
  listGoals,
  listHabits,
  listRecentHabitLogs,
  listTasksLinkedToGoals,
  toggleHabitForDate,
  updateGoalStatus,
} from './habitService';

export function HabitsGoalsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const todayKey = useTodayKey();
  const gridDays = buildRecentDateGrid(todayKey, 21);

  const [habitTitle, setHabitTitle] = useState('');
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
    ]);
  };

  const runSafeAction = async (action: () => Promise<void>, fallback: string) => {
    setErrorMsg(null);
    try {
      await action();
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : fallback);
    }
  };

  const handleAddHabit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await createHabit(user.id, habitTitle);
      setHabitTitle('');
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thêm được thói quen.');
    } finally {
      setBusy(false);
    }
  };

  const logsByHabit = new Map<string, Set<string>>();
  for (const log of logsQuery.data ?? []) {
    if (!log.completed) continue;
    const set = logsByHabit.get(log.habit_id) ?? new Set<string>();
    set.add(log.log_date);
    logsByHabit.set(log.habit_id, set);
  }

  const habits = habitsQuery.data ?? [];
  const maxActiveStreak = habits.reduce((max, h) => Math.max(max, h.current_streak), 0);

  return (
    <div className="space-y-5">
      {errorMsg && (
        <p role="alert" className="rounded-lg bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      <section className="glass-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Flame className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <span>Thói quen kỷ luật & Streak ({todayKey})</span>
          </h2>
          <span className="num-tabular rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            Streak cao nhất đang giữ: {maxActiveStreak} ngày
          </span>
        </div>

        <form onSubmit={handleAddHabit} className="mt-4 flex gap-2">
          <input
            aria-label="Tên thói quen mới"
            type="text"
            required
            value={habitTitle}
            onChange={(e) => setHabitTitle(e.target.value)}
            placeholder="Ví dụ: Đọc 20 trang sách, Không dùng điện thoại 1h đầu ngày..."
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
          >
            Thêm thói quen
          </button>
        </form>

        {!habits.length ? (
          <p className="mt-4 text-xs text-slate-500">Chưa có thói quen nào.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {habits.map((habit) => {
              const doneSet = logsByHabit.get(habit.id) ?? new Set<string>();
              const doneToday = doneSet.has(todayKey);

              return (
                <li
                  key={habit.id}
                  className="motion-card rounded-xl border border-slate-200/80 p-3.5 dark:border-slate-800"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={busy || !user}
                        onClick={() =>
                          user &&
                          void runSafeAction(
                            () => toggleHabitForDate(user.id, habit, todayKey, todayKey, doneToday),
                            'Không cập nhật được trạng thái thói quen.',
                          )
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                          doneToday
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{doneToday ? 'Đã xong hôm nay' : 'Đánh dấu xong'}</span>
                      </button>
                      <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {habit.title}
                        </p>
                        <p className="num-tabular text-[11px] text-slate-500">
                          Streak hiện tại: <strong>{habit.current_streak}</strong> ngày | Kỷ lục: {habit.best_streak} ngày
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-label="Xóa thói quen"
                      onClick={() =>
                        void runSafeAction(() => archiveHabit(habit.id), 'Không xóa được thói quen.')
                      }
                      className="rounded p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {/* 21-day heatmap */}
                  <div className="mt-3 flex flex-wrap gap-1" aria-label="Biểu đồ 21 ngày gần nhất">
                    {gridDays.map((day) => {
                      const active = doneSet.has(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          title={`${day}: ${active ? 'Hoàn thành' : 'Chưa xong'}`}
                          onClick={() =>
                            user &&
                            void runSafeAction(
                              () => toggleHabitForDate(user.id, habit, day, todayKey, active),
                              'Không cập nhật được lịch sử thói quen.',
                            )
                          }
                          className={`h-4 w-4 rounded-xs border transition ${
                            active
                              ? 'border-emerald-700 bg-emerald-600'
                              : 'border-slate-200 bg-slate-100 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800'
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
      </section>

      <GoalsSection
        goals={goalsQuery.data ?? []}
        linkedTasks={linkedTasksQuery.data ?? []}
        busy={busy}
        onCreate={async (title, desc, target) => {
          if (!user) return false;
          setErrorMsg(null);
          setBusy(true);
          try {
            await createGoal(user.id, title, desc, target);
            await refresh();
            return true;
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Không thêm được mục tiêu.');
            return false;
          } finally {
            setBusy(false);
          }
        }}
        onStatusChange={(id, status) =>
          runSafeAction(() => updateGoalStatus(id, status), 'Không cập nhật được trạng thái mục tiêu.')
        }
        onDelete={(id) => runSafeAction(() => deleteGoal(id), 'Không xóa được mục tiêu.')}
      />
    </div>
  );
}
