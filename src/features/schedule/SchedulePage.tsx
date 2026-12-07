import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { autoPlaceTasksInDay, shiftDateKey } from '../../lib/schedule';
import { formatLocalDateKey } from '../../lib/timezone';
import type { TaskRecord } from '../../lib/types';
import { useAuth } from '../auth/AuthContext';
import { startFocusSession } from '../focus/focusService';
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
  toggleTaskDone,
  type CreateTaskInput,
} from './taskService';

export function SchedulePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const todayKey = formatLocalDateKey(new Date());

  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  const handleCreate = async (input: CreateTaskInput) => {
    if (!user) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusy(true);
    try {
      await createTask(user.id, input);
      await refresh();
      setFeedback('Đã thêm nhiệm vụ mới.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thêm được nhiệm vụ.');
    } finally {
      setBusy(false);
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Ngày trước"
            onClick={() => setSelectedDate((d) => shiftDateKey(d, -1))}
            className="rounded-lg border border-slate-300 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input
            aria-label="Chọn ngày xem lịch"
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="num-tabular rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="button"
            aria-label="Ngày sau"
            onClick={() => setSelectedDate((d) => shiftDateKey(d, 1))}
            className="rounded-lg border border-slate-300 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(todayKey)}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Hôm nay
          </button>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleAutoSchedule()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Tự động xếp lịch vào slot trống</span>
        </button>
      </div>

      {errorMsg && (
        <p role="alert" className="rounded-lg bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </p>
      )}
      {feedback && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          {feedback}
        </p>
      )}

      <TaskQuickAddForm selectedDate={selectedDate} busy={busy} onCreate={handleCreate} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Lịch trình ngày {selectedDate} ({dayTasksQuery.data?.length ?? 0})
          </h2>
          {!dayTasksQuery.data?.length ? (
            <p className="mt-4 text-xs text-slate-500">
              Chưa có nhiệm vụ nào cho ngày này. Thêm việc mới hoặc bấm Tự động xếp lịch từ Backlog.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {dayTasksQuery.data.map((task) => (
                <TaskRowItem
                  key={task.id}
                  task={task}
                  busy={busy}
                  allowCarryOver
                  onToggleDone={(t) => void toggleTaskDone(t).then(refresh)}
                  onStartFocus={(t) => void handleStartFocus(t)}
                  onCarryOver={(t) => void carryOverTask(t, shiftDateKey(selectedDate, 1)).then(refresh)}
                  onDelete={(id) => void deleteTask(id).then(refresh)}
                />
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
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
                  onToggleDone={(t) => void toggleTaskDone(t).then(refresh)}
                  onStartFocus={(t) => void handleStartFocus(t)}
                  onDelete={(id) => void deleteTask(id).then(refresh)}
                />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
