import { memo, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Clock, Flame, Gauge, Lock, Plus, Shield, Target, Trash2 } from 'lucide-react';
import { pushToast } from '../../components/ToastHost';
import { encodeGoalTier, parseGoalTier, type GoalTier } from '../../lib/calendar';
import type { GoalStatus } from '../../lib/domainTypes';
import {
  buildRecentDateGrid, canCheckInHabitDate, computeFlexibleHabitStreak, computeGoalProgress,
  formatRemainingUntilMidnight, getStreakBadgeInfo, type StreakTierColor,
} from '../../lib/habits';
import {
  HABIT_SCHEDULES_CHANGE_EVENT,
  applyStreakFreezeForDate, describeHabitSchedule, getHabitScheduleRule, getMonthlyFreezeUsage,
  isHabitDueOnDate, loadHabitScheduleStore, setHabitScheduleRule, syncHabitScheduleStore,
  type HabitFrequencyMode, type HabitScheduleStore,
} from '../../lib/habitSchedules';
import { shiftDateKey } from '../../lib/schedule';
import {
  computeGoalMetricPct, loadAllGoalMetrics, removeGoalMetric, saveGoalMetric, syncGoalMetrics,
  type GoalMetricConfig,
} from '../../lib/subtasksAndMetrics';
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

const WEEKDAY_CHIPS: { day: number; label: string }[] = [
  { day: 1, label: 'T2' }, { day: 2, label: 'T3' }, { day: 3, label: 'T4' },
  { day: 4, label: 'T5' }, { day: 5, label: 'T6' }, { day: 6, label: 'T7' }, { day: 7, label: 'CN' },
];

export const TodayHabitsGoalsWidget = memo(function TodayHabitsGoalsWidget({ todayKey }: { todayKey: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const gridDays = useMemo(() => buildRecentDateGrid(todayKey, 14), [todayKey]);
  const yesterdayKey = useMemo(() => shiftDateKey(todayKey, -1), [todayKey]);
  const currentMonthKey = todayKey.slice(0, 7);

  const [tab, setTab] = useState<'habits' | 'goals'>('habits');
  const [habitTitle, setHabitTitle] = useState('');
  const [newHabitMode, setNewHabitMode] = useState<HabitFrequencyMode>('daily');
  const [newHabitDays, setNewHabitDays] = useState<number[]>([1, 3, 5]);
  const [newHabitWeeklyTarget, setNewHabitWeeklyTarget] = useState(4);
  const [scheduleStore, setScheduleStore] = useState<HabitScheduleStore>(() =>
    user ? loadHabitScheduleStore(user.id) : { rules: {}, freezeDatesByHabit: {} },
  );
  const [editingHabitRuleId, setEditingHabitRuleId] = useState<string | null>(null);

  const [goalTitle, setGoalTitle] = useState('');
  const [goalTier, setGoalTier] = useState<GoalTier>('main');
  const [goalDate, setGoalDate] = useState(todayKey);
  const [goalTargetValue, setGoalTargetValue] = useState('');
  const [goalUnit, setGoalUnit] = useState('');
  const [goalMetrics, setGoalMetrics] = useState<Record<string, GoalMetricConfig>>(() =>
    user ? loadAllGoalMetrics(user.id) : {},
  );
  const [editingMetricGoalId, setEditingMetricGoalId] = useState<string | null>(null);
  const [metricDraft, setMetricDraft] = useState({ current: '0', target: '100', unit: 'trang' });

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAllGoals, setShowAllGoals] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(() => formatRemainingUntilMidnight());

  useEffect(() => {
    const id = window.setInterval(() => setCountdown(formatRemainingUntilMidnight()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!user) return;
    let mounted = true;
    const syncLocal = () => setScheduleStore(loadHabitScheduleStore(user.id));
    syncLocal();
    setGoalMetrics(loadAllGoalMetrics(user.id));
    void syncHabitScheduleStore(user.id).then((merged) => { if (mounted) setScheduleStore(merged); });
    void syncGoalMetrics(user.id).then((merged) => { if (mounted) setGoalMetrics(merged); });
    window.addEventListener(HABIT_SCHEDULES_CHANGE_EVENT, syncLocal);
    return () => {
      mounted = false;
      window.removeEventListener(HABIT_SCHEDULES_CHANGE_EVENT, syncLocal);
    };
  }, [user]);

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

  const runAction = async (fn: () => Promise<unknown>, fallback: string): Promise<boolean> => {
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
    let createdId: string | undefined;
    const ok = await runAction(async () => {
      createdId = await createHabit(user.id, habitTitle);
    }, 'Không thêm được thói quen.');
    if (ok) {
      if (createdId && newHabitMode !== 'daily') {
        const nextStore = setHabitScheduleRule(user.id, scheduleStore, createdId, {
          mode: newHabitMode,
          daysOfWeek: newHabitDays,
          weeklyTarget: newHabitWeeklyTarget,
        });
        setScheduleStore(nextStore);
      }
      setHabitTitle('');
      setNewHabitMode('daily');
    }
  };

  const handleAddGoal = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    let createdId: string | undefined;
    const ok = await runAction(async () => {
      createdId = await createGoal(user.id, goalTitle, encodeGoalTier(goalTier), goalDate || null);
    }, 'Không thêm được mục tiêu.');
    if (ok) {
      const targetNum = Number(goalTargetValue);
      if (createdId && Number.isFinite(targetNum) && targetNum > 0) {
        setGoalMetrics(
          saveGoalMetric(user.id, createdId, {
            current: 0,
            target: targetNum,
            unit: goalUnit.trim() || 'đơn vị',
          }),
        );
      }
      setGoalTitle('');
      setGoalTargetValue('');
      setGoalUnit('');
    }
  };

  const handleUseFreeze = (habitId: string, habitName: string) => {
    if (!user) return;
    const res = applyStreakFreezeForDate(user.id, scheduleStore, habitId, yesterdayKey);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Không áp dụng được Khiên giữ chuỗi.');
      return;
    }
    setErrorMsg(null);
    setScheduleStore(res.nextStore);
    pushToast(`Đã dùng Khiên bảo vệ chuỗi cho "${habitName}" ngày hôm qua.`, 'success', true);
  };

  const freezeUsage = useMemo(
    () => getMonthlyFreezeUsage(scheduleStore, currentMonthKey),
    [scheduleStore, currentMonthKey],
  );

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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/35 bg-sky-500/8 px-3 py-1.5 text-[11px] text-sky-800 dark:text-sky-200">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Shield className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
              <span>Khiên giữ chuỗi tháng {currentMonthKey}:</span>
              <strong className="num-tabular">{freezeUsage.remaining}/{freezeUsage.limit} lượt còn lại</strong>
            </span>
            <span className="text-[10px] opacity-80">Bảo vệ chuỗi khi lỡ 1 ngày bất khả kháng</span>
          </div>

          <form onSubmit={handleAddHabit} className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <input
                aria-label="Tên thói quen mới"
                type="text"
                required
                value={habitTitle}
                onChange={(e) => setHabitTitle(e.target.value)}
                placeholder="Thêm thói quen mới..."
                className="min-w-[160px] flex-1 rounded-xl border border-stone-300 bg-white/85 px-3 py-1.5 text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/85"
              />
              <select
                aria-label="Tần suất thói quen mới"
                value={newHabitMode}
                onChange={(e) => setNewHabitMode(e.target.value as HabitFrequencyMode)}
                className="rounded-xl border border-stone-300 bg-white/85 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950/85"
              >
                <option value="daily">Mỗi ngày</option>
                <option value="weekdays">Theo thứ trong tuần</option>
                <option value="weekly_target">Số buổi / tuần</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm</span>
              </button>
            </div>
            {newHabitMode === 'weekdays' && (
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                <span className="text-slate-500">Chọn thứ:</span>
                {WEEKDAY_CHIPS.map((c) => {
                  const active = newHabitDays.includes(c.day);
                  return (
                    <button
                      key={c.day}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setNewHabitDays((prev) =>
                          prev.includes(c.day)
                            ? prev.length > 1 ? prev.filter((d) => d !== c.day) : prev
                            : [...prev, c.day].sort((a, b) => a - b),
                        )
                      }
                      className={`rounded-lg border px-2 py-0.5 font-semibold ${active ? 'border-amber-500 bg-amber-500 text-white dark:text-slate-950' : 'border-stone-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            )}
            {newHabitMode === 'weekly_target' && (
              <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                <span>Mục tiêu mỗi tuần:</span>
                <input
                  type="number"
                  min={1}
                  max={7}
                  value={newHabitWeeklyTarget}
                  onChange={(e) => setNewHabitWeeklyTarget(Math.max(1, Math.min(7, Number(e.target.value) || 1)))}
                  className="num-tabular w-14 rounded-lg border border-stone-300 bg-white px-2 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <span>buổi</span>
              </label>
            )}
          </form>

          {!habits.length ? (
            <p className="text-xs text-slate-500">Chưa có thói quen nào.</p>
          ) : (
            <ul className="space-y-2.5">
              {habits.map((h) => {
                const doneSet = logsByHabit.get(h.id) ?? new Set<string>();
                const rule = getHabitScheduleRule(scheduleStore, h.id);
                const freezeDates = scheduleStore.freezeDatesByHabit[h.id] ?? [];
                const freezeSet = new Set(freezeDates);
                const doneToday = doneSet.has(todayKey);
                const dueToday = isHabitDueOnDate(rule, todayKey);
                const canCheckToday = canCheckInHabitDate(todayKey, todayKey, doneToday);
                const computedStreak = computeFlexibleHabitStreak(Array.from(doneSet), todayKey, { rule, freezeDates });
                const liveStreak = doneSet.size > 0 ? computedStreak.currentStreak : 0;
                const liveBest = Math.max(h.best_streak, computedStreak.bestStreak);
                const badge = getStreakBadgeInfo(liveStreak, doneToday);
                const missedYesterday =
                  isHabitDueOnDate(rule, yesterdayKey) &&
                  !doneSet.has(yesterdayKey) &&
                  !freezeSet.has(yesterdayKey) &&
                  doneSet.size > 0;
                const doneLast7 = gridDays.slice(-7).filter((d) => doneSet.has(d)).length;
                const editingRule = editingHabitRuleId === h.id;
                const delKey = `habit:${h.id}`;
                const confirmingDel = confirmDeleteKey === delKey;
                return (
                  <li key={h.id} className={`rounded-xl border p-3 transition-colors ${badge.status === 'at_risk' && dueToday ? 'border-amber-400/70 bg-amber-50/50 dark:border-amber-500/40 dark:bg-amber-950/15' : 'border-stone-200/80 bg-white/50 dark:border-slate-800 dark:bg-slate-950/40'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className={`flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-xl ${doneToday ? FLAME_STYLE[badge.tierColor] : badge.status === 'at_risk' && dueToday ? 'animate-pulse bg-amber-500/15 text-amber-600 dark:text-amber-300' : FLAME_STYLE.slate}`}>
                          <Flame className="h-4 w-4" aria-hidden="true" />
                          <span className="num-tabular text-[10px] leading-none font-bold">{liveStreak}</span>
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">{h.title}</p>
                            <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${FLAME_STYLE[badge.tierColor]}`}>
                              {badge.milestoneLabel}
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditingHabitRuleId(editingRule ? null : h.id)}
                              title="Chỉnh lịch lặp của thói quen"
                              className="inline-flex items-center gap-0.5 rounded-full border border-stone-300/80 px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <CalendarDays className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>{describeHabitSchedule(rule)}</span>
                            </button>
                          </div>
                          <p className="num-tabular mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                            <span>Kỷ lục: <strong>{liveBest}</strong> ngày</span>
                            {rule.mode === 'weekly_target' && (
                              <span className="text-sky-700 dark:text-sky-300">7 ngày qua: {doneLast7}/{rule.weeklyTarget} buổi</span>
                            )}
                            {!dueToday && !doneToday && (
                              <span className="font-medium text-sky-600 dark:text-sky-300">Ngày nghỉ theo lịch (vẫn giữ chuỗi)</span>
                            )}
                            {dueToday && badge.status === 'at_risk' && (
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
                        {missedYesterday && freezeUsage.remaining > 0 && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleUseFreeze(h.id, h.title)}
                            title="Dùng 1 Khiên đóng băng ngày hôm qua để không đứt chuỗi"
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-400/70 bg-sky-500/15 px-2 py-1 text-[10px] font-semibold text-sky-700 hover:bg-sky-500/25 dark:text-sky-200"
                          >
                            <Shield className="h-3 w-3" aria-hidden="true" />
                            <span>Khiên</span>
                          </button>
                        )}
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

                    {editingRule && user && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-stone-200 bg-stone-50/80 p-2 text-[11px] dark:border-slate-800 dark:bg-slate-900/60">
                        <select
                          aria-label={`Chọn lịch lặp cho ${h.title}`}
                          value={rule.mode}
                          onChange={(e) => {
                            const nextMode = e.target.value as HabitFrequencyMode;
                            setScheduleStore(setHabitScheduleRule(user.id, scheduleStore, h.id, { ...rule, mode: nextMode }));
                          }}
                          className="rounded-md border border-stone-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                        >
                          <option value="daily">Mỗi ngày</option>
                          <option value="weekdays">Theo thứ</option>
                          <option value="weekly_target">Số buổi / tuần</option>
                        </select>
                        {rule.mode === 'weekdays' && WEEKDAY_CHIPS.map((c) => {
                          const active = rule.daysOfWeek.includes(c.day);
                          return (
                            <button
                              key={c.day}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                const nextDays = active
                                  ? rule.daysOfWeek.length > 1 ? rule.daysOfWeek.filter((d) => d !== c.day) : rule.daysOfWeek
                                  : [...rule.daysOfWeek, c.day].sort((a, b) => a - b);
                                setScheduleStore(setHabitScheduleRule(user.id, scheduleStore, h.id, { ...rule, daysOfWeek: nextDays }));
                              }}
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${active ? 'border-amber-500 bg-amber-500 text-white dark:text-slate-950' : 'border-stone-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}
                            >
                              {c.label}
                            </button>
                          );
                        })}
                        {rule.mode === 'weekly_target' && (
                          <input
                            type="number"
                            min={1}
                            max={7}
                            aria-label="Số buổi mỗi tuần"
                            value={rule.weeklyTarget}
                            onChange={(e) =>
                              setScheduleStore(
                                setHabitScheduleRule(user.id, scheduleStore, h.id, {
                                  ...rule,
                                  weeklyTarget: Math.max(1, Math.min(7, Number(e.target.value) || 1)),
                                }),
                              )
                            }
                            className="num-tabular w-14 rounded-md border border-stone-300 bg-white px-2 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                          />
                        )}
                        <button type="button" onClick={() => setEditingHabitRuleId(null)} className="ml-auto text-[10px] font-semibold text-amber-700 hover:underline dark:text-amber-300">
                          Xong
                        </button>
                      </div>
                    )}

                    {/* Read-only 14-day streak strip including Freeze & Rest days */}
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1" aria-label="Lịch sử giữ lửa 14 ngày gần nhất">
                        {gridDays.map((day) => {
                          const lit = doneSet.has(day);
                          const frozen = freezeSet.has(day);
                          const scheduledDay = isHabitDueOnDate(rule, day);
                          const isToday = day === todayKey;
                          return (
                            <span
                              key={day}
                              title={`${day}: ${lit ? 'Đã giữ lửa' : frozen ? 'Được bảo vệ bằng Khiên' : !scheduledDay ? 'Ngày nghỉ theo lịch' : isToday ? 'Hôm nay chưa đốt lửa' : 'Bỏ lỡ'}`}
                              className={`h-3.5 w-3.5 rounded-xs border ${
                                lit
                                  ? 'border-orange-600 bg-orange-500'
                                  : frozen
                                    ? 'border-sky-500 bg-sky-400/75'
                                    : !scheduledDay
                                      ? 'border-dashed border-stone-300 bg-transparent opacity-50 dark:border-slate-700'
                                      : isToday
                                        ? 'border-amber-500 bg-amber-500/20'
                                        : 'border-stone-200 bg-stone-100 opacity-60 dark:border-slate-700 dark:bg-slate-800'
                              }`}
                            />
                          );
                        })}
                      </div>
                      <span className="text-[10px] text-slate-400">Cam: Đạt • Xanh: Khiên</span>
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
            <input aria-label="Tên mục tiêu" type="text" required value={goalTitle} onChange={(e) => setGoalTitle(e.target.value)} placeholder="Thêm mục tiêu mới (VD: Đọc 300 trang sách)..." className="rounded-xl border border-stone-300 bg-white/85 px-2.5 py-1.5 text-xs sm:col-span-5 dark:border-slate-700 dark:bg-slate-950/85" />
            <input aria-label="Ngày hạn" type="date" value={goalDate} onChange={(e) => setGoalDate(e.target.value)} className="num-tabular rounded-xl border border-stone-300 bg-white/85 px-2 py-1.5 text-xs sm:col-span-4 dark:border-slate-700 dark:bg-slate-950/85" />
            <input aria-label="Chỉ tiêu định lượng (tùy chọn)" type="number" min={1} value={goalTargetValue} onChange={(e) => setGoalTargetValue(e.target.value)} placeholder="Đích số (VD: 300, tùy chọn)" className="num-tabular rounded-xl border border-stone-300 bg-white/85 px-2.5 py-1.5 text-xs sm:col-span-5 dark:border-slate-700 dark:bg-slate-950/85" />
            <input aria-label="Đơn vị đo (tùy chọn)" type="text" maxLength={20} value={goalUnit} onChange={(e) => setGoalUnit(e.target.value)} placeholder="Đơn vị (trang, km, bài...)" className="rounded-xl border border-stone-300 bg-white/85 px-2.5 py-1.5 text-xs sm:col-span-4 dark:border-slate-700 dark:bg-slate-950/85" />
            <button type="submit" disabled={busy} className="rounded-xl bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-3 dark:bg-amber-400 dark:text-slate-950">
              Thêm mục tiêu
            </button>
          </form>

          {!goals.length ? (
            <p className="text-xs text-slate-500">Chưa có mục tiêu nào.</p>
          ) : (
            <>
              <ul className="space-y-2">
                {(showAllGoals ? goals : goals.slice(0, 8)).map((goal) => {
                  const progress = computeGoalProgress(goal.id, linkedTasks);
                  const metric = goalMetrics[goal.id];
                  const { tier } = parseGoalTier(goal.description);
                  const pct = goal.status === 'completed' ? 100 : metric ? computeGoalMetricPct(metric) : progress.pct;
                  const editingMetric = editingMetricGoalId === goal.id;
                  const delKey = `goal:${goal.id}`;
                  const confirmingDel = confirmDeleteKey === delKey;
                  return (
                    <li key={goal.id} className="rounded-xl border border-stone-200/80 bg-white/50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          [{tier === 'main' ? 'Chính' : 'Phụ'}] {goal.title}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            title="Cài đặt / cập nhật chỉ tiêu định lượng"
                            onClick={() => {
                              if (editingMetric) {
                                setEditingMetricGoalId(null);
                              } else {
                                setEditingMetricGoalId(goal.id);
                                setMetricDraft({
                                  current: String(metric?.current ?? 0),
                                  target: String(metric?.target ?? 100),
                                  unit: metric?.unit ?? 'trang',
                                });
                              }
                            }}
                            className={`inline-flex items-center gap-0.5 rounded-lg border px-1.5 py-0.5 text-[10px] font-medium ${metric ? 'border-emerald-400/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'border-stone-300 text-slate-500 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300'}`}
                          >
                            <Gauge className="h-3 w-3" aria-hidden="true" />
                            <span>Định lượng</span>
                          </button>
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
                              if (user) setGoalMetrics(removeGoalMetric(user.id, goal.id));
                              void runAction(() => deleteGoal(goal.id, user?.id), 'Không xóa được mục tiêu.');
                            }}
                            className={confirmingDel ? 'rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white' : 'rounded p-1 text-slate-400 hover:text-rose-500'}
                          >
                            {confirmingDel ? 'Xóa?' : <Trash2 className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <div className="h-1.5 min-w-[100px] flex-1 overflow-hidden rounded-full bg-stone-200/80 dark:bg-slate-800">
                          <div className="h-full bg-emerald-500 md:transition-[width]" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="num-tabular shrink-0 text-[10px] text-slate-500 dark:text-slate-400">
                          {metric
                            ? `${metric.current}/${metric.target} ${metric.unit} (${pct}%)`
                            : progress.total > 0
                              ? `${progress.completed}/${progress.total} việc (${pct}%)`
                              : `${pct}%`}
                        </span>
                        {metric && user && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Tăng thêm 1"
                              onClick={() => setGoalMetrics(saveGoalMetric(user.id, goal.id, { ...metric, current: metric.current + 1 }))}
                              className="rounded border border-emerald-400/60 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                            >
                              +1
                            </button>
                            <button
                              type="button"
                              aria-label="Tăng thêm 5"
                              onClick={() => setGoalMetrics(saveGoalMetric(user.id, goal.id, { ...metric, current: metric.current + 5 }))}
                              className="rounded border border-emerald-400/60 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                            >
                              +5
                            </button>
                          </div>
                        )}
                      </div>

                      {editingMetric && user && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50/80 p-2 text-[11px] dark:border-slate-800 dark:bg-slate-900/60">
                          <input
                            type="number"
                            min={0}
                            aria-label="Giá trị hiện tại"
                            value={metricDraft.current}
                            onChange={(e) => setMetricDraft((p) => ({ ...p, current: e.target.value }))}
                            className="num-tabular w-16 rounded border border-stone-300 bg-white px-2 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                          />
                          <span>/</span>
                          <input
                            type="number"
                            min={1}
                            aria-label="Giá trị mục tiêu"
                            value={metricDraft.target}
                            onChange={(e) => setMetricDraft((p) => ({ ...p, target: e.target.value }))}
                            className="num-tabular w-16 rounded border border-stone-300 bg-white px-2 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                          />
                          <input
                            type="text"
                            maxLength={20}
                            aria-label="Đơn vị đo"
                            value={metricDraft.unit}
                            onChange={(e) => setMetricDraft((p) => ({ ...p, unit: e.target.value }))}
                            placeholder="trang, km..."
                            className="w-20 rounded border border-stone-300 bg-white px-2 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setGoalMetrics(
                                saveGoalMetric(user.id, goal.id, {
                                  current: Math.max(0, Number(metricDraft.current) || 0),
                                  target: Math.max(1, Number(metricDraft.target) || 1),
                                  unit: metricDraft.unit,
                                }),
                              );
                              setEditingMetricGoalId(null);
                            }}
                            className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white dark:bg-amber-400 dark:text-slate-950"
                          >
                            Lưu
                          </button>
                          {metric && (
                            <button
                              type="button"
                              onClick={() => {
                                setGoalMetrics(removeGoalMetric(user.id, goal.id));
                                setEditingMetricGoalId(null);
                              }}
                              className="text-[10px] text-rose-600 hover:underline dark:text-rose-400"
                            >
                              Gỡ đo
                            </button>
                          )}
                        </div>
                      )}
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
