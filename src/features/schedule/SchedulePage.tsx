import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { autoPlaceTasksInDay, shiftDateKey } from '../../lib/schedule';
import { useTodayKey } from '../../lib/useTodayKey';
import type { TaskRecord } from '../../lib/types';
import { useAuth } from '../auth/AuthContext';
import { startFocusSession } from '../focus/focusService';
import { MonthlyCalendar } from './MonthlyCalendar';
import { TaskQuickAddForm } from './TaskQuickAddForm';
import { TaskRowItem } from './TaskRowItem';
import {
  applySchedulePlacements,
  carryOverTask,
  createTask,
  deleteTask,
  fetchUserScheduleConfig,
  listBacklogTasks,
  listTasksByDate,
  listTaskStatsForMonth,
  toggleTaskDone,
  type CreateTaskInput,
} from './taskService';

export function SchedulePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const todayKey = useTodayKey();

  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [visibleMonth, setVisibleMonth] = useState(todayKey.slice(0, 7));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const monthStatsQuery = useQuery({
    queryKey: ['tasks', 'month-stats', user?.id, visibleMonth],
    queryFn: () => (user ? listTaskStatsForMonth(user.id, visibleMonth) : Promise.resolve({})),
    enabled: Boolean(user),
  });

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

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
  };

  const handleSelectDate = (dateKey: string) => {
    setSelectedDate(dateKey);
    const nextMonth = dateKey.slice(0, 7);
    if (nextMonth !== visibleMonth) {
      setVisibleMonth(nextMonth);
    }
  };

  const handleJumpToday = () => {
    setSelectedDate(todayKey);
    setVisibleMonth(todayKey.slice(0, 7));
  };

  const handleCreate = async (input: CreateTaskInput): Promise<boolean> => {
    if (!user) return false;
    setErrorMsg(null);
    setFeedback(null);
    setBusy(true);
    try {
      await createTask(user.id, input);
      await refresh();
      setFeedback('Đã thêm nhiệm vụ mới.');
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thêm được nhiệm vụ.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const runSafeAction = async (action: () => Promise<void>, fallbackError: string) => {
    setErrorMsg(null);
    try {
      await action();
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : fallbackError);
    }
  };

  const handleAutoSchedule = async () => {
    if (!user) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusy(true);
    try {
      const cfg = await fetchUserScheduleConfig(user.id);
      const dayTasks = dayTasksQuery.data ?? [];
      const backlog = backlogQuery.data ?? [];

      const fixedBlocks = dayTasks.filter((t) => t.scheduled_start && t.scheduled_end);
      const unscheduledInDay = dayTasks.filter((t) => !t.scheduled_start && t.status !== 'done');
      const seen = new Set<string>();
      const candidates = [...unscheduledInDay, ...backlog].filter((t) => {
        if (seen.has(t.id)) return false;
        seen.add(t.id);
        return true;
      });

      if (candidates.length === 0) {
        setFeedback('Không có việc chờ xếp giờ nào để tự động phân bổ.');
        return;
      }

      const plan = autoPlaceTasksInDay(candidates, fixedBlocks, {
        dateKey: selectedDate,
        workStartTime: cfg.workStartTime,
        workEndTime: cfg.workEndTime,
        timeZone: cfg.timezone,
        bufferMinutes: 5,
      });

      if (plan.placed.length === 0) {
        setFeedback('Không còn khung giờ trống đủ dài trong ngày đã chọn.');
        return;
      }

      await applySchedulePlacements(plan.placed);
      await refresh();
      setFeedback(
        `Đã tự động xếp ${plan.placed.length} nhiệm vụ vào các khung giờ trống` +
          (plan.unplacedIds.length > 0
            ? ` (${plan.unplacedIds.length} việc giữ lại trong Backlog vì kín lịch).`
            : '.'),
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi khi tự động xếp lịch.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartFocus = async (task: TaskRecord) => {
    if (!user) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await startFocusSession(user.id, task.id, Math.min(60, Math.max(15, task.estimated_minutes)));
      await queryClient.invalidateQueries({ queryKey: ['focus'] });
      await refresh();
      navigate('/focus');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không mở được phiên tập trung.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <MonthlyCalendar
        monthKey={visibleMonth}
        selectedDate={selectedDate}
        todayKey={todayKey}
        dayStats={monthStatsQuery.data ?? {}}
        onMonthChange={setVisibleMonth}
        onSelectDate={handleSelectDate}
        onJumpToday={handleJumpToday}
      />

      {errorMsg && (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </p>
      )}
      {feedback && (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          {feedback}
        </p>
      )}

      <TaskQuickAddForm selectedDate={selectedDate} busy={busy} onCreate={handleCreate} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="glass-panel rounded-2xl p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Lịch trình ngày {selectedDate} ({dayTasksQuery.data?.length ?? 0})
            </h2>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAutoSchedule()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 active:scale-95 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950 dark:hover:bg-amber-300"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tự động xếp lịch ngày này</span>
            </button>
          </div>

          {!dayTasksQuery.data?.length ? (
            <p className="mt-4 text-xs text-slate-500">
              Chưa có nhiệm vụ nào cho ngày {selectedDate}. Thêm việc mới ở trên hoặc bấm Tự động xếp lịch từ Backlog.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {dayTasksQuery.data.map((task) => (
                <TaskRowItem
                  key={task.id}
                  task={task}
                  busy={busy}
                  allowCarryOver
                  onToggleDone={(t) =>
                    void runSafeAction(() => toggleTaskDone(t), 'Không cập nhật được trạng thái.')
                  }
                  onStartFocus={(t) => void handleStartFocus(t)}
                  onCarryOver={(t) =>
                    void runSafeAction(
                      () => carryOverTask(t, shiftDateKey(selectedDate, 1)),
                      'Không dời được nhiệm vụ sang ngày mai.',
                    )
                  }
                  onDelete={(id) =>
                    void runSafeAction(() => deleteTask(id), 'Không xóa được nhiệm vụ.')
                  }
                />
              ))}
            </ul>
          )}
        </section>

        <section className="glass-panel rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Backlog chờ xếp giờ ({backlogQuery.data?.length ?? 0})
          </h2>
          {!backlogQuery.data?.length ? (
            <p className="mt-4 text-xs text-slate-500">Backlog đang trống.</p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {backlogQuery.data.map((task) => (
                <TaskRowItem
                  key={task.id}
                  task={task}
                  busy={busy}
                  allowCarryOver={false}
                  onToggleDone={(t) =>
                    void runSafeAction(() => toggleTaskDone(t), 'Không cập nhật được trạng thái.')
                  }
                  onStartFocus={(t) => void handleStartFocus(t)}
                  onDelete={(id) =>
                    void runSafeAction(() => deleteTask(id), 'Không xóa được nhiệm vụ.')
                  }
                />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
