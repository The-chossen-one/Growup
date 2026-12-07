import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Square, Timer } from 'lucide-react';
import { formatClock } from '../../lib/focus';
import { formatLocalDateKey } from '../../lib/timezone';
import type { FocusMode } from '../../lib/types';
import { useAuth } from '../auth/AuthContext';
import { listBacklogTasks, listTasksByDate } from '../schedule/taskService';
import { FocusHistoryTable } from './FocusHistoryTable';
import { FocusStartForm } from './FocusStartForm';
import {
  abortFocusSession,
  completeFocusSession,
  listRecentFocusSessions,
  startFocusSession,
} from './focusService';
import { useRealtimeFocus } from './useRealtimeFocus';

const ABORT_REASONS = [
  'Bị gián đoạn bên ngoài',
  'Mất tập trung / trì hoãn',
  'Đổi sang việc gấp hơn',
  'Mệt mỏi cần nghỉ',
];

export function FocusPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const todayKey = formatLocalDateKey(new Date());
  const { activeSession, remainingSeconds } = useRealtimeFocus();

  const [markTaskDone, setMarkTaskDone] = useState(false);
  const [abortReason, setAbortReason] = useState(ABORT_REASONS[0]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const tasksQuery = useQuery({
    queryKey: ['tasks', 'focus-candidates', user?.id, todayKey],
    queryFn: async () => {
      if (!user) return [];
      const [todayTasks, backlog] = await Promise.all([
        listTasksByDate(user.id, todayKey),
        listBacklogTasks(user.id),
      ]);
      const seen = new Set<string>();
      return [...todayTasks, ...backlog].filter((t) => {
        if (t.status === 'done' || seen.has(t.id)) return false;
        seen.add(t.id);
        return true;
      });
    },
    enabled: Boolean(user),
  });

  const historyQuery = useQuery({
    queryKey: ['focus', 'recent', user?.id],
    queryFn: () => (user ? listRecentFocusSessions(user.id, 10) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['focus'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
    ]);
  };

  const handleStart = async (taskId: string, minutes: number, mode: FocusMode) => {
    if (!user) return;
    if (!taskId) {
      setErrorMsg('Hãy tạo ít nhất 1 nhiệm vụ ở mục Lịch & Nhiệm vụ trước khi bắt đầu.');
      return;
    }

    setErrorMsg(null);
    setBusy(true);
    try {
      await startFocusSession(user.id, taskId, minutes, mode);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể bắt đầu phiên tập trung.');
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async () => {
    if (!activeSession) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await completeFocusSession(activeSession, markTaskDone);
      setMarkTaskDone(false);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể hoàn tất phiên.');
    } finally {
      setBusy(false);
    }
  };

  const handleAbort = async () => {
    if (!activeSession) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await abortFocusSession(activeSession, abortReason);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể hủy phiên.');
    } finally {
      setBusy(false);
    }
  };

  const totalSec = activeSession ? activeSession.planned_minutes * 60 : 1;
  const progressPct = activeSession
    ? Math.min(100, Math.max(0, Math.round(((totalSec - remainingSeconds) / totalSec) * 100)))
    : 0;

  return (
    <div className="space-y-6">
      {errorMsg && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      {activeSession ? (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
              <Timer className="h-3.5 w-3.5" aria-hidden="true" />
              Phiên đang đồng bộ thời gian thực
            </span>
            <span className="num-tabular text-xs text-slate-500">
              Kế hoạch: {activeSession.planned_minutes} phút
            </span>
          </div>

          <h2 className="mt-2 text-lg font-semibold text-slate-900 dark:text-slate-100">
            {activeSession.task_title}
          </h2>

          <div className="my-6 text-center">
            <p className="num-tabular font-mono text-5xl font-semibold tracking-tight text-slate-900 sm:text-6xl dark:text-slate-100">
              {formatClock(remainingSeconds)}
            </p>
            <div className="mx-auto mt-4 h-2 max-w-md overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full bg-slate-900 transition-all dark:bg-slate-100"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="mx-auto max-w-md space-y-4">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={markTaskDone}
                onChange={(e) => setMarkTaskDone(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Đánh dấu hoàn thành luôn nhiệm vụ này khi kết thúc phiên</span>
            </label>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleComplete()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Hoàn tất & ghi nhận thời gian thực</span>
            </button>

            <div className="flex flex-col gap-2 border-t border-slate-200 pt-4 sm:flex-row dark:border-slate-800">
              <label htmlFor="abort-reason" className="sr-only">
                Lý do hủy phiên
              </label>
              <select
                id="abort-reason"
                value={abortReason}
                onChange={(e) => setAbortReason(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {ABORT_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAbort()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hủy phiên</span>
              </button>
            </div>
          </div>
        </section>
      ) : (
        <FocusStartForm tasks={tasksQuery.data ?? []} busy={busy} onStart={handleStart} />
      )}

      <FocusHistoryTable sessions={historyQuery.data ?? []} />
    </div>
  );
}
