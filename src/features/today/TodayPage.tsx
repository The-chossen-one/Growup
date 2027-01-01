import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, CheckSquare, Play, Square, Target, Wallet } from 'lucide-react';
import { usePrivacy } from '../../components/PrivacyContext';
import { SwipeableTaskRow } from '../../components/SwipeableTaskRow';
import { pushToast } from '../../components/ToastHost';
import {
  formatDateDmy, getMonthDateRange, getPriorityTier, parseGoalTier, sortTasksByImportance,
} from '../../lib/calendar';
import type { GoalRecord } from '../../lib/domainTypes';
import { summarizeCashflow } from '../../lib/finance';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { formatTimeHm, shiftDateKey } from '../../lib/schedule';
import { useTodayKey } from '../../lib/useTodayKey';
import type { TaskRecord } from '../../lib/types';
import { getOrSyncDailyQuote } from '../ai/aiService';
import { useAuth } from '../auth/AuthContext';
import { listTransactionsForMonth, listWallets } from '../finance/financeService';
import { startFocusSession } from '../focus/focusService';
import { listHabits, listRecentHabitLogs } from '../habits/habitService';
import { MonthlyCalendar } from '../schedule/MonthlyCalendar';
import {
  listDayNotesInRange, listGoalsInRange, listTasksInRange, toggleDatedGoalDone, upsertDayNote,
  type DayNoteEntry,
} from '../schedule/schedulePlannerService';
import { listBacklogTasks, carryOverTask, toggleTaskDone } from '../schedule/taskService';
import { ChallengeSprintCard } from './ChallengeSprintCard';
import { DailyRitualBanner } from './DailyRitualBanner';
import { FinanceDueRemindersBanner } from './FinanceDueRemindersBanner';
import { LifeRpgStatusCard } from './LifeRpgStatusCard';
import { MilestoneCountdownWidget } from './MilestoneCountdownWidget';
import { OnboardingStarterCard } from './OnboardingStarterCard';
import { TodayHabitsGoalsWidget } from './TodayHabitsGoalsWidget';
import { TodayHeroCard } from './TodayHeroCard';
import { TodayQuickNotesWidget } from './TodayQuickNotesWidget';
import { TodaySidebarColumn } from './TodaySidebarColumn';
import { WorkoutTrackerCard } from './WorkoutTrackerCard';

const TIER_RAIL = { urgent: 'border-l-rose-500', main: 'border-l-amber-500', sub: 'border-l-slate-400' };
const TIER_LABEL = { urgent: 'Ưu tiên', main: 'Chính', sub: 'Phụ' };
const TIER_BADGE = {
  urgent: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  main: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  sub: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

export function TodayPage() {
  const { user } = useAuth();
  const { hideAmounts } = usePrivacy();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const todayKey = useTodayKey();
  const currentMonthKey = todayKey.slice(0, 7);

  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [visibleMonth, setVisibleMonth] = useState(todayKey.slice(0, 7));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [belowFoldReady, setBelowFoldReady] = useState(false);
  const monthRange = useMemo(() => getMonthDateRange(visibleMonth), [visibleMonth]);
  const yesterdayKey = useMemo(() => shiftDateKey(todayKey, -1), [todayKey]);

  const recentTwoDaysQuery = useQuery({
    queryKey: ['tasks', 'range', user?.id, yesterdayKey, todayKey],
    queryFn: () => (user ? listTasksInRange(user.id, yesterdayKey, todayKey) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  useEffect(() => {
    let rafId = 0;
    let timerId = 0;
    rafId = window.requestAnimationFrame(() => {
      timerId = window.setTimeout(() => setBelowFoldReady(true), 60);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, []);

  const monthTasksQuery = useQuery({
    queryKey: ['tasks', 'range', user?.id, monthRange.startDate, monthRange.endDate],
    queryFn: () => (user ? listTasksInRange(user.id, monthRange.startDate, monthRange.endDate) : Promise.resolve([])),
    enabled: Boolean(user),
  });
  const monthGoalsQuery = useQuery({
    queryKey: ['goals', 'range', user?.id, monthRange.startDate, monthRange.endDate],
    queryFn: () => (user ? listGoalsInRange(user.id, monthRange.startDate, monthRange.endDate) : Promise.resolve([])),
    enabled: Boolean(user),
  });
  const dayNotesQuery = useQuery({
    queryKey: ['day-notes', user?.id, monthRange.startDate, monthRange.endDate],
    queryFn: () =>
      user ? listDayNotesInRange(user.id, monthRange.startDate, monthRange.endDate) : Promise.resolve({} as Record<string, DayNoteEntry>),
    enabled: Boolean(user),
  });
  const backlogQuery = useQuery({
    queryKey: ['tasks', 'backlog', user?.id],
    queryFn: () => (user ? listBacklogTasks(user.id) : Promise.resolve([])),
    enabled: Boolean(user),
  });
  const habitsQuery = useQuery({
    queryKey: ['habits', 'list', user?.id],
    queryFn: () => (user ? listHabits(user.id) : Promise.resolve([])),
    enabled: Boolean(user),
  });
  const recentHabitLogsQuery = useQuery({
    queryKey: ['habits', 'logs', user?.id, todayKey],
    queryFn: () => (user ? listRecentHabitLogs(user.id, todayKey, 60) : Promise.resolve([])),
    enabled: Boolean(user),
  });
  const quoteQuery = useQuery({
    queryKey: ['quote', 'daily', user?.id, todayKey],
    queryFn: () => (user ? getOrSyncDailyQuote(user.id, todayKey) : Promise.resolve(null)),
    enabled: Boolean(user),
    staleTime: 60 * 60 * 1000,
    retry: 0,
  });
  const walletsQuery = useQuery({
    queryKey: ['finance', 'wallets', user?.id],
    queryFn: () => (user ? listWallets(user.id) : Promise.resolve([])),
    enabled: Boolean(user),
  });
  const monthTxQuery = useQuery({
    queryKey: ['finance', 'transactions', user?.id, currentMonthKey],
    queryFn: () => (user ? listTransactionsForMonth(user.id, currentMonthKey) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const monthTasks = Array.isArray(monthTasksQuery.data) ? monthTasksQuery.data : [];
  const recentTwoDaysTasks = Array.isArray(recentTwoDaysQuery.data) ? recentTwoDaysQuery.data : monthTasks;
  const todayTasks = useMemo(
    () => sortTasksByImportance(recentTwoDaysTasks.filter((t) => t.scheduled_date === todayKey)),
    [recentTwoDaysTasks, todayKey],
  );
  const monthGoals = Array.isArray(monthGoalsQuery.data) ? monthGoalsQuery.data : [];
  const dayNotes = dayNotesQuery.data && typeof dayNotesQuery.data === 'object' ? dayNotesQuery.data : {};
  const walletsList = Array.isArray(walletsQuery.data) ? walletsQuery.data : [];
  const monthTxList = Array.isArray(monthTxQuery.data) ? monthTxQuery.data : [];
  const habitsList = Array.isArray(habitsQuery.data) ? habitsQuery.data : [];
  const backlogList = Array.isArray(backlogQuery.data) ? backlogQuery.data : [];
  const totalWalletBalance = useMemo(
    () => walletsList.reduce((sum, w) => sum + (Number(w.balance) || 0), 0),
    [walletsList],
  );
  const monthCashflow = useMemo(
    () => summarizeCashflow(monthTxList),
    [monthTxList],
  );

  const dayStats = useMemo(() => {
    const stats: Record<string, { total: number; done: number }> = {};
    for (const t of monthTasks) {
      if (!t.scheduled_date) continue;
      const e = stats[t.scheduled_date] ?? { total: 0, done: 0 };
      e.total += 1;
      if (t.status === 'done') e.done += 1;
      stats[t.scheduled_date] = e;
    }
    return stats;
  }, [monthTasks]);

  const goalStats = useMemo(() => {
    const stats: Record<string, { total: number; done: number }> = {};
    for (const g of monthGoals) {
      if (!g.target_date) continue;
      const e = stats[g.target_date] ?? { total: 0, done: 0 };
      e.total += 1;
      if (g.status === 'completed') e.done += 1;
      stats[g.target_date] = e;
    }
    return stats;
  }, [monthGoals]);

  const selectedTasks = useMemo(
    () => sortTasksByImportance(monthTasks.filter((t) => t.scheduled_date === selectedDate)),
    [monthTasks, selectedDate],
  );
  const selectedGoals = useMemo(
    () => monthGoals.filter((g) => g.target_date === selectedDate),
    [monthGoals, selectedDate],
  );
  const doneCount = todayTasks.filter((t) => t.status === 'done').length;
  const totalCount = todayTasks.length;
  const completionPct = totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100);
  const focusTotal = todayTasks.reduce((sum, t) => sum + t.actual_focus_minutes, 0);
  const bestCurrentStreak = habitsList.reduce((max, h) => Math.max(max, Number(h.current_streak) || 0), 0);
  const nextPriorityTask =
    todayTasks.find((t) => t.status !== 'done' && t.status !== 'missed') ??
    todayTasks.find((t) => t.status !== 'done') ??
    null;
  const todayRemainingCount = useMemo(
    () => todayTasks.filter((t) => t.status !== 'done').length,
    [todayTasks],
  );

  const handleToggleTask = async (task: TaskRecord) => {
    setErrorMsg(null);
    const becomingDone = task.status !== 'done';
    try {
      await toggleTaskDone(task);
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      await queryClient.invalidateQueries({ queryKey: ['review'] });
      pushToast(
        becomingDone ? `Đã hoàn thành: ${task.title}` : `Đã mở lại: ${task.title}`,
        'success',
        becomingDone,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không cập nhật được trạng thái nhiệm vụ.');
    }
  };

  const handleToggleGoal = async (goal: GoalRecord) => {
    setErrorMsg(null);
    const becomingDone = goal.status !== 'completed';
    try {
      await toggleDatedGoalDone(goal);
      await queryClient.invalidateQueries({ queryKey: ['goals'] });
      pushToast(
        becomingDone ? `Đã chốt mục tiêu: ${goal.title}` : `Đã mở lại mục tiêu: ${goal.title}`,
        'success',
        becomingDone,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không cập nhật được mục tiêu.');
    }
  };

  const handleSaveDayNote = useCallback(async (dateKey: string, text: string): Promise<boolean> => {
    if (!user) return false;
    setErrorMsg(null);
    try {
      await upsertDayNote(user.id, dateKey, text, dayNotes[dateKey]?.id);
      await queryClient.invalidateQueries({ queryKey: ['day-notes'] });
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không lưu được lưu ý ngày.');
      return false;
    }
  }, [dayNotes, queryClient, user]);

  const handleFocus = useCallback(async (task: TaskRecord) => {
    if (!user) return;
    setErrorMsg(null);
    try {
      await startFocusSession(user.id, task.id, Math.min(60, Math.max(15, task.estimated_minutes)), 'pomodoro', task.title);
      await queryClient.invalidateQueries({ queryKey: ['focus'] });
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      navigate('/focus');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không khởi tạo được phiên Focus.');
    }
  }, [navigate, queryClient, user]);

  const handleSelectDate = useCallback((dateKey: string) => {
    setSelectedDate(dateKey);
    const nextMonth = dateKey.slice(0, 7);
    setVisibleMonth((prev) => (prev === nextMonth ? prev : nextMonth));
  }, []);

  const handleJumpToday = useCallback(() => {
    handleSelectDate(todayKey);
  }, [handleSelectDate, todayKey]);

  const handleStartNextFocus = useCallback((task: TaskRecord) => {
    void handleFocus(task);
  }, [handleFocus]);

  const handleCarryOverYesterday = async (tasks: TaskRecord[]) => {
    setErrorMsg(null);
    try {
      for (const task of tasks) {
        await carryOverTask(task, todayKey);
      }
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      await queryClient.invalidateQueries({ queryKey: ['review'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không dời được nhiệm vụ hôm qua.');
    }
  };

  const handleDeferSingleTask = async (task: TaskRecord) => {
    setErrorMsg(null);
    const tomorrow = shiftDateKey(selectedDate, 1);
    try {
      await carryOverTask(task, tomorrow);
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      await queryClient.invalidateQueries({ queryKey: ['review'] });
      pushToast(`Đã dời "${task.title}" sang ngày ${formatDateDmy(tomorrow)}`, 'info');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không dời được nhiệm vụ.');
    }
  };

  return (
    <div className="space-y-5">
      {errorMsg && (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <TodayHeroCard
            doneCount={doneCount}
            totalCount={totalCount}
            completionPct={completionPct}
            bestCurrentStreak={bestCurrentStreak}
            nextPriorityTask={nextPriorityTask}
            onStartNextFocus={handleStartNextFocus}
          />
        </div>

        <section className="glass-panel motion-card animate-fade-up stagger-1 flex flex-col justify-between rounded-2xl p-5 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Wallet className="h-3.5 w-3.5" style={{ color: 'var(--accent-ring)' }} aria-hidden="true" />
              <span>Tài chính nhanh</span>
            </span>
            <Link
              to="/finance"
              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-600 hover:underline dark:text-slate-300"
            >
              <span>Chi tiết</span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>

          <div className="my-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Tổng số dư các ví</p>
            <p className="num-tabular mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {formatMaskedCurrency(totalWalletBalance, hideAmounts)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 border-t border-stone-200/70 pt-3 text-xs dark:border-slate-800">
            <div>
              <p className="text-[10px] text-slate-500">Thu ({currentMonthKey})</p>
              <p className="num-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                +{formatMaskedCurrency(monthCashflow.totalIncome, hideAmounts)}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-slate-500">Chi ({currentMonthKey})</p>
              <p className="num-tabular font-semibold text-rose-700 dark:text-rose-400">
                -{formatMaskedCurrency(monthCashflow.totalExpense, hideAmounts)}
              </p>
            </div>
          </div>
        </section>
      </div>

      <DailyRitualBanner
        todayKey={todayKey}
        monthTasks={recentTwoDaysTasks}
        todayRemainingCount={todayRemainingCount}
        onCarryOverYesterday={handleCarryOverYesterday}
      />

      {user && (
        <OnboardingStarterCard
          key={`onboard-${user.id}`}
          userId={user.id}
          todayKey={todayKey}
          hasAnyHabits={habitsList.length > 0 || habitsQuery.isLoading}
          hasAnyTodayTasks={todayTasks.length > 0 || recentTwoDaysQuery.isLoading}
          hasAnyWallets={walletsList.length > 0}
          onApplied={async () => {
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ['tasks'] }),
              queryClient.invalidateQueries({ queryKey: ['habits'] }),
              queryClient.invalidateQueries({ queryKey: ['finance'] }),
            ]);
          }}
        />
      )}

      {user && (
        <FinanceDueRemindersBanner
          key={`due-${user.id}`}
          userId={user.id}
          todayKey={todayKey}
          wallets={walletsList}
          hideAmounts={hideAmounts}
          onSettled={async () => {
            await queryClient.invalidateQueries({ queryKey: ['finance'] });
          }}
        />
      )}

      {user && (
        <LifeRpgStatusCard
          key={`rpg-${user.id}`}
          userId={user.id}
          todayKey={todayKey}
          tasks={monthTasks}
          habits={habitsList}
          habitLogs={Array.isArray(recentHabitLogsQuery.data) ? recentHabitLogsQuery.data : []}
          transactions={monthTxList}
        />
      )}

      {user && <MilestoneCountdownWidget key={user.id} userId={user.id} todayKey={todayKey} />}

      {/* Direct Calendar Board on Main Dashboard */}
      <MonthlyCalendar
        monthKey={visibleMonth}
        selectedDate={selectedDate}
        todayKey={todayKey}
        dayStats={dayStats}
        goalStats={goalStats}
        dayNotes={dayNotes}
        onMonthChange={setVisibleMonth}
        onSelectDate={handleSelectDate}
        onJumpToday={handleJumpToday}
        onSaveDayNote={handleSaveDayNote}
      />

      {/* Selected Day Main/Sub Goals + Main/Sub Tasks + Quote/Stats */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="glass-panel animate-fade-up stagger-1 rounded-2xl p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3 dark:border-slate-800/80">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Mục tiêu &amp; Nhiệm vụ ngày {formatDateDmy(selectedDate)}
              </h2>
              <p className="text-[11px] text-slate-500">
                Thứ tự ưu tiên: Ưu tiên (P1) &gt; Chính (P2) &gt; Phụ (P3–P4)
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-medium">
              <Link to="/schedule" className="text-amber-700 hover:underline dark:text-amber-300">Mở Xếp lịch</Link>
              <Link to="/review" className="text-emerald-700 hover:underline dark:text-emerald-300">Xem tăng trưởng</Link>
            </div>
          </div>

          {selectedGoals.length > 0 && (
            <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-500/8 p-3">
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                <Target className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mục tiêu Chính / Phụ ({selectedGoals.length})</span>
              </p>
              <ul className="space-y-1">
                {selectedGoals.map((g) => {
                  const done = g.status === 'completed';
                  const { tier } = parseGoalTier(g.description);
                  return (
                    <li key={g.id}>
                      <button type="button" onClick={() => void handleToggleGoal(g)} className="flex w-full items-center gap-2 text-left text-xs">
                        {done ? <CheckSquare className="h-3.5 w-3.5 text-emerald-500" /> : <Square className="h-3.5 w-3.5 text-amber-600" />}
                        <span className={done ? 'text-slate-400 line-through' : 'font-medium text-slate-800 dark:text-slate-200'}>
                          [{tier === 'main' ? 'Chính' : 'Phụ'}] {g.title}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {!selectedTasks.length ? (
            <div className="mt-4 rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-5 text-center dark:border-slate-700 dark:bg-slate-950/50">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Ngày {formatDateDmy(selectedDate)} chưa có nhiệm vụ nào.
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Link to="/schedule" className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white dark:bg-amber-400 dark:text-slate-950">Thêm nhiệm vụ</Link>
                <Link to="/ai" className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700">Nhờ Gemini Pro</Link>
              </div>
            </div>
          ) : (
            <ul className="mt-3.5 space-y-2.5">
              {selectedTasks.map((task) => {
                const isDone = task.status === 'done';
                const isMissed = task.status === 'missed';
                const tier = getPriorityTier(task.priority);
                return (
                  <li key={task.id}>
                    <SwipeableTaskRow
                      rightLabel={isDone ? 'Mở lại' : 'Hoàn thành'}
                      leftLabel="Dời ngày mai"
                      onSwipeRight={() => void handleToggleTask(task)}
                      onSwipeLeft={!isDone ? () => void handleDeferSingleTask(task) : undefined}
                    >
                      <div className={`motion-card flex items-center justify-between gap-3 rounded-xl border border-l-4 p-3 ${isMissed ? 'border-rose-400/70 bg-rose-50/70 dark:border-rose-500/40 dark:bg-rose-950/30' : 'border-stone-200/80 bg-white/85 dark:border-slate-800/80 dark:bg-slate-950/80'} ${TIER_RAIL[tier]}`}>
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          <button type="button" aria-label={isDone ? 'Bỏ hoàn thành' : 'Hoàn thành'} onClick={() => void handleToggleTask(task)} className="mt-0.5 text-slate-500 hover:text-slate-900 dark:text-slate-400">
                            {isDone ? <CheckSquare className="h-4 w-4 text-emerald-500" /> : <Square className="h-4 w-4" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${TIER_BADGE[tier]}`}>{TIER_LABEL[tier]}</span>
                              {isMissed && (
                                <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                                  Quá giờ
                                </span>
                              )}
                              <p className={`truncate text-sm font-medium ${isDone ? 'text-slate-400 line-through' : isMissed ? 'text-rose-800 dark:text-rose-200' : 'text-slate-900 dark:text-slate-100'}`}>{task.title}</p>
                            </div>
                            <p className="num-tabular mt-0.5 text-[11px] text-slate-500">
                              {task.scheduled_start ? `${formatTimeHm(task.scheduled_start)} - ${formatTimeHm(task.scheduled_end)}` : 'Chưa gắn giờ'} • {task.actual_focus_minutes}/{task.estimated_minutes} phút
                            </p>
                          </div>
                        </div>
                        {!isDone && (
                          <button type="button" onClick={() => void handleFocus(task)} className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white dark:bg-amber-400/15 dark:text-amber-300">
                            <Play className="h-3 w-3" aria-hidden="true" />
                            <span>Focus</span>
                          </button>
                        )}
                      </div>
                    </SwipeableTaskRow>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <TodaySidebarColumn
          quote={quoteQuery.data ?? null}
          todayKey={todayKey}
          focusTotal={focusTotal}
          bestCurrentStreak={bestCurrentStreak}
          backlogCount={backlogList.length}
        />
      </div>

      {/* Embedded Workout + Challenge Sprints + Habits/Goals + Quick Notes deferred past first paint */}
      {belowFoldReady && user && (
        <div className="perf-section grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
          <WorkoutTrackerCard key={`wk-${user.id}`} userId={user.id} todayKey={todayKey} />
          <ChallengeSprintCard key={`chg-${user.id}`} userId={user.id} todayKey={todayKey} />
        </div>
      )}

      <div className="perf-section grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        {belowFoldReady ? (
          <>
            <TodayHabitsGoalsWidget todayKey={todayKey} />
            <TodayQuickNotesWidget todayKey={todayKey} />
          </>
        ) : (
          <>
            <div className="glass-panel h-48 rounded-2xl p-5" aria-hidden="true" />
            <div className="glass-panel h-48 rounded-2xl p-5" aria-hidden="true" />
          </>
        )}
      </div>
    </div>
  );
}
