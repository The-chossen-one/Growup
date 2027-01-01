import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, CalendarRange, Clock, Layers } from 'lucide-react';
import { pushToast } from '../../components/ToastHost';
import {
  getMonthDateRange, getWeekDays, type GoalTier,
} from '../../lib/calendar';
import type { GoalRecord } from '../../lib/domainTypes';
import { findLightestFutureDateInWeek } from '../../lib/productivityUtils';
import { autoPlaceTasksInDay, buildIsoWithOffset, parseTimeToMinutes, shiftDateKey } from '../../lib/schedule';
import { useTodayKey } from '../../lib/useTodayKey';
import type { TaskRecord } from '../../lib/types';
import { useAuth } from '../auth/AuthContext';
import { startFocusSession } from '../focus/focusService';
import { deleteGoal } from '../habits/habitService';
import { BulkScheduleView } from './BulkScheduleView';
import { DailyScheduleView } from './DailyScheduleView';
import { MonthlyScheduleView } from './MonthlyScheduleView';
import {
  buildDateStats, bulkCreateGoalsForDates, bulkCreateTasksForDates, bulkDeleteWeekItems,
  bulkEditWeekItems, bulkUpsertDayNotes, createDatedGoal, listDayNotesInRange, listGoalsInRange,
  listTasksInRange, toggleDatedGoalDone, updateGoalTitle, upsertDayNote,
  type BulkEditWeekParams, type BulkTaskPayload, type DayNoteEntry,
} from './schedulePlannerService';
import { MonthlyCalendar } from './MonthlyCalendar';
import { RecurringTasksPanel } from './RecurringTasksPanel';
import {
  applySchedulePlacements, carryOverTask, createTask, deleteTask,
  fetchUserScheduleConfig, listBacklogTasks, listTasksByDate, toggleTaskDone,
  type CreateTaskInput,
} from './taskService';
import { WeeklyScheduleView } from './WeeklyScheduleView';

type ScheduleTab = 'day' | 'week' | 'month' | 'bulk';

const SCHEDULE_TABS: { key: ScheduleTab; label: string; icon: typeof Clock }[] = [
  { key: 'day', label: 'Lịch ngày', icon: Clock },
  { key: 'week', label: 'Lịch tuần', icon: CalendarRange },
  { key: 'month', label: 'Lịch tháng', icon: CalendarDays },
  { key: 'bulk', label: 'Xếp lịch chung', icon: Layers },
];

export function SchedulePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const todayKey = useTodayKey();

  const [tab, setTab] = useState<ScheduleTab>('day');
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [visibleMonth, setVisibleMonth] = useState(todayKey.slice(0, 7));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const weekDays = useMemo(() => getWeekDays(selectedDate), [selectedDate]);
  const weekStart = weekDays[0]?.dateKey ?? selectedDate;
  const weekEnd = weekDays[6]?.dateKey ?? selectedDate;
  const monthRange = useMemo(() => getMonthDateRange(visibleMonth), [visibleMonth]);

  const rangeStart = weekStart < monthRange.startDate ? weekStart : monthRange.startDate;
  const rangeEnd = weekEnd > monthRange.endDate ? weekEnd : monthRange.endDate;

  const dayTasksQuery = useQuery({
    queryKey: ['tasks', 'day', user?.id, selectedDate],
    queryFn: () => (user ? listTasksByDate(user.id, selectedDate) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const backlogQuery = useQuery({
    queryKey: ['tasks', 'backlog', user?.id],
    queryFn: () => (user ? listBacklogTasks(user.id) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const rangeTasksQuery = useQuery({
    queryKey: ['tasks', 'range', user?.id, rangeStart, rangeEnd],
    queryFn: () => (user ? listTasksInRange(user.id, rangeStart, rangeEnd) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const rangeGoalsQuery = useQuery({
    queryKey: ['goals', 'range', user?.id, rangeStart, rangeEnd],
    queryFn: () => (user ? listGoalsInRange(user.id, rangeStart, rangeEnd) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const dayNotesQuery = useQuery({
    queryKey: ['day-notes', user?.id, rangeStart, rangeEnd],
    queryFn: () =>
      user ? listDayNotesInRange(user.id, rangeStart, rangeEnd) : Promise.resolve({} as Record<string, DayNoteEntry>),
    enabled: Boolean(user),
  });

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['goals'] }),
      queryClient.invalidateQueries({ queryKey: ['day-notes'] }),
      queryClient.invalidateQueries({ queryKey: ['review'] }),
    ]);
  };

  const handleSelectDate = (dateKey: string) => {
    setSelectedDate(dateKey);
    const nextMonth = dateKey.slice(0, 7);
    if (nextMonth !== visibleMonth) setVisibleMonth(nextMonth);
  };

  const handleJumpToday = () => {
    setSelectedDate(todayKey);
    setVisibleMonth(todayKey.slice(0, 7));
  };

  const runBusy = async (action: () => Promise<string | void>, fallbackError: string): Promise<boolean> => {
    setErrorMsg(null);
    setFeedback(null);
    setBusy(true);
    try {
      const msg = await action();
      await refreshAll();
      if (msg) {
        setFeedback(msg);
        pushToast(msg, 'success', true);
      }
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : fallbackError);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTask = (input: CreateTaskInput) =>
    user ? runBusy(async () => { await createTask(user.id, input); return 'Đã thêm nhiệm vụ mới.'; }, 'Không thêm được nhiệm vụ.') : Promise.resolve(false);

  const handleCreateGoal = (title: string, tier: GoalTier, targetDate = selectedDate) =>
    user ? runBusy(async () => { await createDatedGoal(user.id, title, tier, targetDate); return `Đã thêm mục tiêu ${tier === 'main' ? 'chính' : 'phụ'} cho ngày ${targetDate}.`; }, 'Không thêm được mục tiêu.') : Promise.resolve(false);

  const handleUpdateGoalTitle = (goalId: string, title: string) =>
    runBusy(async () => { await updateGoalTitle(goalId, title, user?.id); return 'Đã cập nhật tên mục tiêu.'; }, 'Không cập nhật được mục tiêu.');

  const handleSaveDayNote = (dateKey: string, text: string) =>
    user ? runBusy(async () => {
      await upsertDayNote(user.id, dateKey, text, dayNotesQuery.data?.[dateKey]?.id);
      return text.trim() ? `Đã lưu lưu ý nhỏ cho ngày ${dateKey}.` : `Đã xóa lưu ý ngày ${dateKey}.`;
    }, 'Không lưu được lưu ý ngày.') : Promise.resolve(false);

  const handleAutoSchedule = () => {
    if (!user) return;
    void runBusy(async () => {
      const cfg = await fetchUserScheduleConfig(user.id);
      const dayTasks = dayTasksQuery.data ?? [];
      const backlog = backlogQuery.data ?? [];
      const fixedBlocks = dayTasks.filter((t) => t.scheduled_start && t.scheduled_end);
      const unscheduled = dayTasks.filter((t) => !t.scheduled_start && t.status !== 'done');
      const seen = new Set<string>();
      const candidates = [...unscheduled, ...backlog].filter((t) => {
        if (seen.has(t.id)) return false;
        seen.add(t.id);
        return true;
      });
      if (!candidates.length) return 'Không có việc chờ xếp giờ nào để tự động phân bổ.';

      let minStartMinutes: number | undefined;
      if (selectedDate === todayKey) {
        const nowParts = new Intl.DateTimeFormat('en-GB', {
          timeZone: cfg.timezone,
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).formatToParts(new Date());
        const nowH = Number(nowParts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
        const nowM = Number(nowParts.find((p) => p.type === 'minute')?.value ?? '0');
        minStartMinutes = Math.ceil((nowH * 60 + nowM) / 5) * 5;
      }

      const plan = autoPlaceTasksInDay(candidates, fixedBlocks, {
        dateKey: selectedDate,
        workStartTime: cfg.workStartTime,
        workEndTime: cfg.workEndTime,
        timeZone: cfg.timezone,
        bufferMinutes: 5,
        minStartMinutes,
      });
      if (!plan.placed.length) return 'Không còn khung giờ trống đủ dài trong ngày đã chọn.';

      await applySchedulePlacements(plan.placed, user.id);
      return `Đã tự động xếp ${plan.placed.length} nhiệm vụ vào khung giờ trống` +
        (plan.unplacedIds.length ? ` (${plan.unplacedIds.length} việc giữ lại trong Backlog).` : '.');
    }, 'Lỗi khi tự động xếp lịch.');
  };

  const handleStartFocus = (task: TaskRecord) => {
    if (!user) return;
    void runBusy(async () => {
      await startFocusSession(
        user.id,
        task.id,
        Math.min(60, Math.max(15, task.estimated_minutes)),
        'pomodoro',
        task.title,
      );
      await queryClient.invalidateQueries({ queryKey: ['focus'] });
      navigate('/focus');
    }, 'Không mở được phiên tập trung.');
  };

  const allRangeTasks = useMemo(() => rangeTasksQuery.data ?? [], [rangeTasksQuery.data]);
  const allRangeGoals = useMemo(() => rangeGoalsQuery.data ?? [], [rangeGoalsQuery.data]);
  const dayNotes = useMemo(() => dayNotesQuery.data ?? {}, [dayNotesQuery.data]);
  const dayGoals = useMemo(
    () => allRangeGoals.filter((g) => g.target_date === selectedDate),
    [allRangeGoals, selectedDate],
  );
  const weekTasks = useMemo(
    () => allRangeTasks.filter((t) => t.scheduled_date && t.scheduled_date >= weekStart && t.scheduled_date <= weekEnd),
    [allRangeTasks, weekStart, weekEnd],
  );
  const weekGoals = useMemo(
    () => allRangeGoals.filter((g) => g.target_date && g.target_date >= weekStart && g.target_date <= weekEnd),
    [allRangeGoals, weekStart, weekEnd],
  );
  const monthTasks = useMemo(
    () => allRangeTasks.filter((t) => t.scheduled_date && t.scheduled_date >= monthRange.startDate && t.scheduled_date <= monthRange.endDate),
    [allRangeTasks, monthRange.startDate, monthRange.endDate],
  );
  const monthGoals = useMemo(
    () => allRangeGoals.filter((g) => g.target_date && g.target_date >= monthRange.startDate && g.target_date <= monthRange.endDate),
    [allRangeGoals, monthRange.startDate, monthRange.endDate],
  );
  const monthTaskStats = useMemo(
    () => buildDateStats(monthTasks.map((t) => ({ date: t.scheduled_date, done: t.status === 'done' }))),
    [monthTasks],
  );
  const monthGoalStats = useMemo(
    () => buildDateStats(monthGoals.map((g) => ({ date: g.target_date, done: g.status === 'completed' }))),
    [monthGoals],
  );

  const handleBulkCreateTasks = (dates: string[], payload: BulkTaskPayload) =>
    user ? runBusy(async () => `Đã thêm đồng loạt nhiệm vụ cho ${await bulkCreateTasksForDates(user.id, dates, payload)} ngày.`, 'Không thêm đồng loạt được nhiệm vụ.') : Promise.resolve(false);
  const handleBulkCreateGoals = (dates: string[], title: string, tier: GoalTier) =>
    user ? runBusy(async () => `Đã thêm đồng loạt mục tiêu cho ${await bulkCreateGoalsForDates(user.id, dates, title, tier)} ngày.`, 'Không thêm đồng loạt được mục tiêu.') : Promise.resolve(false);
  const handleBulkSaveNotes = (dates: string[], text: string) =>
    user ? runBusy(async () => {
      const n = await bulkUpsertDayNotes(user.id, dates, text, dayNotes);
      return text.trim() ? `Đã gắn lưu ý nhanh cho ${n} ngày.` : `Đã xóa lưu ý cho ${n} ngày.`;
    }, 'Không gắn lưu ý hàng loạt được.') : Promise.resolve(false);
  const handleBulkEditWeek = (params: BulkEditWeekParams) =>
    runBusy(async () => `Đã sửa hàng loạt ${await bulkEditWeekItems(params, user?.id)} mục.`, 'Không sửa hàng loạt được.');
  const handleBulkDeleteWeek = (taskIds: string[], goalIds: string[]) =>
    runBusy(async () => `Đã xóa hàng loạt ${await bulkDeleteWeekItems(taskIds, goalIds, user?.id)} mục.`, 'Không xóa hàng loạt được.');

  const lightestNextDate = useMemo(
    () =>
      findLightestFutureDateInWeek(
        weekTasks,
        selectedDate,
        weekDays.map((d) => d.dateKey),
      ),
    [weekTasks, selectedDate, weekDays],
  );
  const handleDeferLowPriority = (tasksToDefer: TaskRecord[], targetDate: string) => {
    void runBusy(async () => {
      for (const t of tasksToDefer) {
        await carryOverTask(t, targetDate);
      }
      return `Đã đẩy ${tasksToDefer.length} việc P3–P4 sang ngày ${targetDate} để tránh quá tải.`;
    }, 'Không dời được nhiệm vụ.');
  };

  const handleAssignTaskToSlot = (task: TaskRecord, startHm: string) => {
    if (!user) return;
    void runBusy(async () => {
      const startMin = parseTimeToMinutes(startHm, 8 * 60);
      const duration = Math.max(15, Math.min(360, Number(task.estimated_minutes) || 30));
      const endMin = Math.min(23 * 60 + 55, startMin + duration);
      await applySchedulePlacements(
        [{
          taskId: task.id,
          scheduledDate: selectedDate,
          scheduledStart: buildIsoWithOffset(selectedDate, startMin),
          scheduledEnd: buildIsoWithOffset(selectedDate, endMin),
          startMinutes: startMin,
          endMinutes: endMin,
        }],
        user.id,
      );
      return `Đã xếp "${task.title}" vào khung ${startHm} ngày ${selectedDate}.`;
    }, 'Không gắn được nhiệm vụ vào khung giờ.');
  };

  return (
    <div className="space-y-5">
      <div className="glass-panel flex flex-wrap items-center gap-1.5 rounded-2xl p-2" role="tablist" aria-label="Phân hệ con Lịch và Nhiệm vụ">
        {SCHEDULE_TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button key={item.key} type="button" role="tab" aria-selected={active} onClick={() => setTab(item.key)} className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition sm:flex-none ${active ? 'theme-accent-btn shadow-xs' : 'text-slate-600 hover:bg-stone-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70'}`}>
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {errorMsg && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{errorMsg}</p>}
      {feedback && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{feedback}</p>}

      {user && (
        <RecurringTasksPanel
          userId={user.id}
          selectedDate={selectedDate}
          existingTasksForDate={dayTasksQuery.data ?? []}
          busy={busy}
          onCreateTask={handleCreateTask}
        />
      )}

      {(tab === 'day' || tab === 'week') && (
        <MonthlyCalendar monthKey={visibleMonth} selectedDate={selectedDate} todayKey={todayKey} dayStats={monthTaskStats} goalStats={monthGoalStats} dayNotes={dayNotes} busy={busy} onMonthChange={setVisibleMonth} onSelectDate={handleSelectDate} onJumpToday={handleJumpToday} onSaveDayNote={handleSaveDayNote} />
      )}

      {tab === 'day' && (
        <DailyScheduleView userId={user?.id} selectedDate={selectedDate} todayKey={todayKey} dayTasks={dayTasksQuery.data ?? []} backlogTasks={backlogQuery.data ?? []} dayGoals={dayGoals} dayNote={dayNotes[selectedDate]} lightestNextDate={lightestNextDate} busy={busy} onSelectDate={handleSelectDate} onJumpToday={handleJumpToday} onCreateTask={handleCreateTask} onAutoSchedule={handleAutoSchedule} onAssignTaskToSlot={handleAssignTaskToSlot} onToggleTaskDone={(t) => void runBusy(() => toggleTaskDone(t), 'Không cập nhật được trạng thái.')} onStartFocus={handleStartFocus} onCarryOver={(t) => void runBusy(() => carryOverTask(t, shiftDateKey(selectedDate, 1)), 'Không dời được nhiệm vụ.')} onDeferTasks={handleDeferLowPriority} onDeleteTask={(id) => void runBusy(() => deleteTask(id, user?.id), 'Không xóa được nhiệm vụ.')} onCreateGoal={(title, tier) => handleCreateGoal(title, tier)} onUpdateGoalTitle={handleUpdateGoalTitle} onToggleGoalDone={(g: GoalRecord) => void runBusy(() => toggleDatedGoalDone(g), 'Không cập nhật được mục tiêu.')} onDeleteGoal={(id) => void runBusy(() => deleteGoal(id, user?.id), 'Không xóa được mục tiêu.')} onSaveDayNote={handleSaveDayNote} />
      )}

      {tab === 'week' && (
        <WeeklyScheduleView monthKey={visibleMonth} weekDays={weekDays} todayKey={todayKey} selectedDate={selectedDate} weekTasks={weekTasks} weekGoals={weekGoals} dayNotes={dayNotes} busy={busy} onSelectDate={handleSelectDate} onJumpThisWeek={handleJumpToday} onToggleTaskDone={(t) => void runBusy(() => toggleTaskDone(t), 'Không cập nhật được nhiệm vụ.')} onDeleteTask={(id) => void runBusy(() => deleteTask(id, user?.id), 'Không xóa được nhiệm vụ.')} onCreateTaskForDate={handleCreateTask} onCreateGoalForDate={(dateKey, title, tier) => handleCreateGoal(title, tier, dateKey)} onToggleGoalDone={(g) => void runBusy(() => toggleDatedGoalDone(g), 'Không cập nhật được mục tiêu.')} onDeleteGoal={(id) => void runBusy(() => deleteGoal(id, user?.id), 'Không xóa được mục tiêu.')} onSaveDayNote={handleSaveDayNote} onBulkAddTasks={handleBulkCreateTasks} onBulkAddGoals={handleBulkCreateGoals} onBulkAddNotes={handleBulkSaveNotes} onBulkEditItems={handleBulkEditWeek} onBulkDeleteItems={handleBulkDeleteWeek} />
      )}

      {tab === 'month' && (
        <MonthlyScheduleView monthKey={visibleMonth} selectedDate={selectedDate} todayKey={todayKey} monthTasks={monthTasks} monthGoals={monthGoals} dayNotes={dayNotes} busy={busy} onMonthChange={setVisibleMonth} onSelectDate={handleSelectDate} onJumpToday={handleJumpToday} onOpenDayDetail={(dateKey) => { handleSelectDate(dateKey); setTab('day'); }} onSaveDayNote={handleSaveDayNote} />
      )}

      {tab === 'bulk' && (
        <BulkScheduleView userId={user?.id} monthKey={visibleMonth} todayKey={todayKey} busy={busy} onMonthChange={setVisibleMonth} onBulkCreateTasks={handleBulkCreateTasks} onBulkCreateGoals={handleBulkCreateGoals} onBulkSaveNotes={handleBulkSaveNotes} />
      )}
    </div>
  );
}
