import { memo, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Flame, Lock, Plus, Target, Trash2 } from 'lucide-react';
import { encodeGoalTier, parseGoalTier, type GoalTier } from '../../lib/calendar';
import type { GoalStatus } from '../../lib/domainTypes';
import {
  buildRecentDateGrid, canCheckInHabitDate, computeGoalProgress, computeHabitStreak,
  formatRemainingUntilMidnight, getStreakBadgeInfo, type StreakTierColor,
} from '../../lib/habits';
import { useAuth } from '../auth/AuthContext';
import {
  archiveHabit, createGoal, createHabit, deleteGoal, listGoals, listHabits,
  listRecentHabitLogs, listTasksLinkedToGoals, toggleHabitForDate, updateGoalStatus,
} from '../habits/habitService';

const FLAME_STYLE: Record<StreakTierColor, string> = {
  slate: 'bg-slate-200/80 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
  amber: 'bg-amber-500/15 text-amber-600 dark:text-amber-300',
  orange: 'bg-orange-500/20 text-orange-600 dark:text-orange-300',
  rose: 'bg-rose-500/20 text-rose-600 dark:text-rose-300',
  violet: 'bg-violet-500/20 text-violet-600 dark:text-violet-300',
  gold: 'bg-yellow-400/25 text-yellow-700 dark:text-yellow-300',
};

export const TodayHabitsGoalsWidget = memo(function TodayHabitsGoalsWidget({ todayKey }: { todayKey: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const gridDays = useMemo(() => buildRecentDateGrid(todayKey, 14), [todayKey]);

  const [tab, setTab] = useState<'habits' | 'goals'>('habits');
  const [habitTitle, setHabitTitle] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTier, setGoalTier] = useState<GoalTier>('main');
  const [goalDate, setGoalDate] = useState(todayKey);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAllGoals, setShowAllGoals] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(() => formatRemainingUntilMidnight());

  useEffect(() => {
    const id = window.setInterval(() => setCountdown(formatRemainingUntilMidnight()), 60_000);
    return () => window.clearInterval(id);
  }, []);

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

  const logsByHabit = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const log of logsQuery.data ?? []) {
      if (!log.completed) continue;
      const s = map.get(log.habit_id) ?? new Set<string>();
      s.add(log.log_date);
      map.set(log.habit_id, s);
    }
    return map;
  }, [logsQuery.data]);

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
                const canCheckToday = canCheckInHabitDate(todayKey, todayKey, doneToday);
                const computedStreak = computeHabitStreak(Array.from(doneSet), todayKey);
                const liveStreak = doneSet.size > 0 ? computedStreak.currentStreak : 0;
                const liveBest = Math.max(h.best_streak, computedStreak.bestStreak);
                const badge = getStreakBadgeInfo(liveStreak, doneToday);
                const delKey = `habit:${h.id}`;
                const confirmingDel = confirmDeleteKey === delKey;
                return (
                  <li key={h.id} className={`rounded-xl border p-3 transition-colors ${badge.status === 'at_risk' ? 'border-amber-400/70 bg-amber-50/50 dark:border-amber-500/40 dark:bg-amber-950/15' : 'border-stone-200/80 bg-white/50 dark:border-slate-800 dark:bg-slate-950/40'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className={`flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-xl ${doneToday ? FLAME_STYLE[badge.tierColor] : badge.status === 'at_risk' ? 'animate-pulse bg-amber-500/15 text-amber-600 dark:text-amber-300' : FLAME_STYLE.slate}`}>
                          <Flame className="h-4 w-4" aria-hidden="true" />
                          <span className="num-tabular text-[10px] leading-none font-bold">{liveStreak}</span>
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">{h.title}</p>
                            <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${FLAME_STYLE[badge.tierColor]}`}>
                              {badge.milestoneLabel}
                            </span>
                          </div>
                          <p className="num-tabular mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                            <span>Kỷ lục: <strong>{liveBest}</strong> ngày</span>
                            {badge.status === 'at_risk' && (
                              <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700 dark:text-amber-300">
                                <Clock className="h-3 w-3" aria-hidden="true" /> Sắp mất chuỗi • Còn {countdown}
                              </span>
                            )}
                            {badge.status === 'lit' && (
                              <span className="font-medium text-emerald-700 dark:text-emerald-400">Đã giữ lửa hôm nay</span>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy || !user || !canCheckToday}
                          title={doneToday ? 'Đã chốt Streak hôm nay và khóa tới 00:00 ngày mai' : 'Đốt lửa Streak hôm nay (khóa ngay sau khi tích)'}
                          onClick={() => user && canCheckToday && void runAction(() => toggleHabitForDate(user.id, h, todayKey, todayKey, doneToday), 'Không đốt lửa Streak được.')}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${doneToday ? 'cursor-not-allowed border-emerald-600 bg-emerald-600 text-white' : 'border-orange-500 bg-orange-500 text-white hover:bg-orange-600'}`}
                        >
                          {doneToday ? <Lock className="h-3 w-3" aria-hidden="true" /> : <Flame className="h-3 w-3" aria-hidden="true" />}
                          <span>{doneToday ? 'Đã khóa' : 'Đốt lửa'}</span>
                        </button>
                        {confirmingDel && (
                          <button type="button" onClick={() => setConfirmDeleteKey(null)} className="rounded-lg border border-stone-300 px-1.5 py-1 text-[10px] text-slate-600 dark:border-slate-700 dark:text-slate-300">
                            Hủy
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={confirmingDel ? 'Xác nhận xóa thói quen' : 'Xóa thói quen'}
                          onClick={() => {
                            if (!confirmingDel) { setConfirmDeleteKey(delKey); return; }
                            setConfirmDeleteKey(null);
                            void runAction(() => archiveHabit(h.id, user?.id), 'Không xóa được thói quen.');
                          }}
                          className={confirmingDel ? 'rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white' : 'rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-950/40'}
                        >
                          {confirmingDel ? 'Xóa?' : <Trash2 className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                    {/* Read-only 14-day TikTok-style streak history strip (no past backdating) */}
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1" aria-label="Lịch sử giữ lửa 14 ngày gần nhất (chỉ xem)">
                        {gridDays.map((day) => {
                          const lit = doneSet.has(day);
                          const isToday = day === todayKey;
                          return (
                            <span
                              key={day}
                              title={`${day}: ${lit ? 'Đã giữ lửa (Khóa)' : isToday ? 'Hôm nay chưa đốt lửa' : 'Bỏ lỡ (Đã khóa)'}`}
                              className={`h-3.5 w-3.5 rounded-xs border ${lit ? 'border-orange-600 bg-orange-500' : isToday ? 'border-amber-500 bg-amber-500/20' : 'border-stone-200 bg-stone-100 opacity-60 dark:border-slate-700 dark:bg-slate-800'}`}
                            />
                          );
                        })}
                      </div>
                      <span className="text-[10px] text-slate-400">1 lần/ngày • Khóa lịch sử</span>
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
            <>
              <ul className="space-y-2">
                {(showAllGoals ? goals : goals.slice(0, 8)).map((goal) => {
                  const progress = computeGoalProgress(goal.id, linkedTasks);
                  const { tier } = parseGoalTier(goal.description);
                  const pct = goal.status === 'completed' ? 100 : progress.pct;
                  const delKey = `goal:${goal.id}`;
                  const confirmingDel = confirmDeleteKey === delKey;
                  return (
                    <li key={goal.id} className="rounded-xl border border-stone-200/80 bg-white/50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          [{tier === 'main' ? 'Chính' : 'Phụ'}] {goal.title}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <select
                            aria-label={`Trạng thái ${goal.title}`}
                            disabled={busy}
                            value={goal.status}
                            onChange={(e) => void runAction(() => updateGoalStatus(goal.id, e.target.value as GoalStatus, user?.id), 'Không cập nhật được mục tiêu.')}
                            className="rounded-lg border border-stone-300 bg-white px-1.5 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                          >
                            <option value="active">Đang làm</option>
                            <option value="paused">Tạm dừng</option>
                            <option value="completed">Hoàn thành</option>
                          </select>
                          {confirmingDel && (
                            <button type="button" onClick={() => setConfirmDeleteKey(null)} className="rounded border border-stone-300 px-1.5 py-0.5 text-[10px] text-slate-600 dark:border-slate-700 dark:text-slate-300">
                              Hủy
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={confirmingDel ? 'Xác nhận xóa mục tiêu' : 'Xóa mục tiêu'}
                            onClick={() => {
                              if (!confirmingDel) { setConfirmDeleteKey(delKey); return; }
                              setConfirmDeleteKey(null);
                              void runAction(() => deleteGoal(goal.id, user?.id), 'Không xóa được mục tiêu.');
                            }}
                            className={confirmingDel ? 'rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white' : 'rounded p-1 text-slate-400 hover:text-rose-500'}
                          >
                            {confirmingDel ? 'Xóa?' : <Trash2 className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-200/80 dark:bg-slate-800">
                          <div className="h-full bg-emerald-500 md:transition-[width]" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="num-tabular shrink-0 text-[10px] text-slate-500 dark:text-slate-400">
                          {progress.total > 0 ? `${progress.completed}/${progress.total} việc (${pct}%)` : `${pct}%`}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {goals.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllGoals((prev) => !prev)}
                  className="w-full rounded-xl border border-stone-200 py-1.5 text-xs font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {showAllGoals ? 'Thu gọn danh sách mục tiêu' : `Xem tất cả ${goals.length} mục tiêu`}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
});
