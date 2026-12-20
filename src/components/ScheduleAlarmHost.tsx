import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, BellRing, Check, Play, X } from 'lucide-react';
import { useAuth } from '../features/auth/AuthContext';
import { startFocusSession } from '../features/focus/focusService';
import { listTasksByDate, markTaskMissed, toggleTaskDone } from '../features/schedule/taskService';
import { syncTodayTaskNotifications } from '../lib/notifications';
import {
  ALARM_PREFS_EVENT,
  findDueStartReminders,
  findOverdueUnfinishedTasks,
  loadAlarmPreferences,
  playConfiguredAlarm,
  showSystemNotification,
  stopActiveAlarmAudio,
  triggerDeviceVibration,
  type AlarmPreferences,
} from '../lib/scheduleAlarm';
import type { TaskRecord } from '../lib/types';
import { useTodayKey } from '../lib/useTodayKey';

interface ActiveAlarmAlert {
  id: string;
  kind: 'reminder' | 'overdue';
  task: TaskRecord;
  message: string;
}

export const ScheduleAlarmHost = memo(function ScheduleAlarmHost() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const todayKey = useTodayKey();

  const [prefs, setPrefs] = useState<AlarmPreferences>(() => loadAlarmPreferences());
  const [alerts, setAlerts] = useState<ActiveAlarmAlert[]>([]);
  const [busyAlertId, setBusyAlertId] = useState<string | null>(null);
  const firedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const reload = () => setPrefs(loadAlarmPreferences());
    window.addEventListener(ALARM_PREFS_EVENT, reload);
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener(ALARM_PREFS_EVENT, reload);
      window.removeEventListener('storage', reload);
    };
  }, []);

  const todayTasksQuery = useQuery({
    queryKey: ['tasks', 'day', user?.id, todayKey],
    queryFn: () => (user ? listTasksByDate(user.id, todayKey) : Promise.resolve([])),
    enabled: Boolean(user),
    staleTime: 2 * 60_000,
  });

  const tasks = useMemo(() => todayTasksQuery.data ?? [], [todayTasksQuery.data]);

  useEffect(() => {
    if (!user) return;
    void syncTodayTaskNotifications(tasks, prefs);
  }, [user, tasks, prefs]);

  useEffect(() => {
    if (!user || !prefs.enabled || !tasks.length) return;

    const evaluateClock = async () => {
      const nowMs = Date.now();
      const dueReminders = findDueStartReminders(tasks, nowMs, prefs.remindBeforeMinutes);
      for (const task of dueReminders) {
        const key = `rem:${task.id}:${task.scheduled_start ?? ''}`;
        if (firedRef.current.has(key)) continue;
        firedRef.current.add(key);

        if (prefs.soundEnabled) void playConfiguredAlarm(prefs);
        if (prefs.vibrateEnabled) triggerDeviceVibration('reminder');
        showSystemNotification('Đến giờ thực hiện nhiệm vụ', `[P${task.priority}] ${task.title}`);
        setAlerts((prev) => [
          {
            id: key,
            kind: 'reminder',
            task,
            message: `Đã đến khung giờ thực hiện: ${task.title}`,
          },
          ...prev.filter((a) => a.id !== key).slice(0, 2),
        ]);
      }

      const overdue = findOverdueUnfinishedTasks(tasks, nowMs);
      for (const task of overdue) {
        const key = `over:${task.id}:${task.scheduled_end ?? task.scheduled_start ?? ''}`;
        if (firedRef.current.has(key)) continue;
        firedRef.current.add(key);

        if (prefs.autoMissEnabled) {
          try {
            await markTaskMissed(task);
            void queryClient.invalidateQueries({ queryKey: ['tasks'] });
            void queryClient.invalidateQueries({ queryKey: ['review'] });
          } catch {
            // Non-blocking: still surface overdue alert
          }
        }
        if (prefs.soundEnabled) {
          void playConfiguredAlarm(
            prefs.tone === 'custom' ? prefs : { ...prefs, tone: 'urgent' },
            'urgent',
          );
        }
        if (prefs.vibrateEnabled) triggerDeviceVibration('overdue');
        showSystemNotification(
          'Quá giờ — Không hoàn thành nhiệm vụ',
          `${task.title} đã quá hạn giờ đặt trước.`,
        );
        setAlerts((prev) => [
          {
            id: key,
            kind: 'overdue',
            task,
            message: prefs.autoMissEnabled
              ? `Quá giờ chưa hoàn thành (đã tính Không hoàn thành): ${task.title}`
              : `Đã quá giờ dự kiến: ${task.title}`,
          },
          ...prev.filter((a) => a.id !== key).slice(0, 2),
        ]);
      }
    };

    void evaluateClock();
    const timerId = window.setInterval(() => {
      void evaluateClock();
    }, 15_000);
    return () => window.clearInterval(timerId);
  }, [prefs, queryClient, tasks, user]);

  if (!alerts.length) return null;

  const dismiss = (id: string) => {
    setAlerts((prev) => {
      const next = prev.filter((a) => a.id !== id);
      if (next.length === 0) stopActiveAlarmAudio();
      return next;
    });
  };

  const handleMarkDone = async (alert: ActiveAlarmAlert) => {
    if (busyAlertId) return;
    setBusyAlertId(alert.id);
    try {
      await toggleTaskDone(alert.task);
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      await queryClient.invalidateQueries({ queryKey: ['review'] });
      dismiss(alert.id);
    } catch {
      dismiss(alert.id);
    } finally {
      setBusyAlertId(null);
    }
  };

  const handleStartFocus = async (alert: ActiveAlarmAlert) => {
    if (!user || busyAlertId) return;
    setBusyAlertId(alert.id);
    try {
      await startFocusSession(
        user.id,
        alert.task.id,
        Math.min(60, Math.max(15, alert.task.estimated_minutes)),
        'pomodoro',
        alert.task.title,
      );
      await queryClient.invalidateQueries({ queryKey: ['focus'] });
      dismiss(alert.id);
      navigate('/focus');
    } catch {
      // Keep alert visible so user can retry or dismiss
    } finally {
      setBusyAlertId(null);
    }
  };

  return (
    <div
      aria-live="assertive"
      className="fixed right-4 bottom-24 z-[60] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 md:bottom-5"
    >
      {alerts.map((alert) => {
        const isOverdue = alert.kind === 'overdue';
        const isBusy = busyAlertId === alert.id;
        return (
          <div
            key={alert.id}
            role="alert"
            className={`animate-fade-up rounded-2xl border p-3.5 shadow-xl md:backdrop-blur-md ${
              isOverdue
                ? 'border-rose-500/50 bg-rose-950/92 text-rose-50'
                : 'border-amber-400/50 bg-slate-900/95 text-slate-50'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                {isOverdue ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
                ) : (
                  <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold">
                    {isOverdue ? 'Cảnh báo quá giờ nhiệm vụ' : 'Chuông nhắc lịch đồng hồ'}
                  </p>
                  <p className="mt-0.5 text-[11px] opacity-90">{alert.message}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tắt thông báo chuông"
                onClick={() => dismiss(alert.id)}
                className="rounded-lg p-1 text-white/70 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {!isOverdue && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleStartFocus(alert)}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                >
                  <Play className="h-3 w-3" aria-hidden="true" />
                  <span>Vào Focus</span>
                </button>
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleMarkDone(alert)}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                <span>{isOverdue ? 'Hoàn thành bù' : 'Đánh dấu xong'}</span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
});
