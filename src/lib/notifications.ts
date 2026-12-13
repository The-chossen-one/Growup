import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { getTaskDeadlineMs, getTaskStartMs, type AlarmPreferences } from './scheduleAlarm';
import type { TaskRecord } from './types';

const FOCUS_NOTIFICATION_ID = 1001;
const TASK_NOTIF_BASE_ID = 2000;
const MAX_SCHEDULED_TASK_NOTIFS = 40;

export function buildFocusEndScheduleDate(
  startedAtIso: string,
  plannedMinutes: number,
): Date | null {
  const startMs = Date.parse(startedAtIso);
  if (Number.isNaN(startMs) || !Number.isFinite(plannedMinutes) || plannedMinutes <= 0) {
    return null;
  }
  const endMs = startMs + Math.round(plannedMinutes) * 60_000;
  return new Date(endMs);
}

export async function scheduleFocusEndNotification(
  taskTitle: string,
  startedAtIso: string,
  plannedMinutes: number,
): Promise<void> {
  const endDate = buildFocusEndScheduleDate(startedAtIso, plannedMinutes);
  if (!endDate || endDate.getTime() <= Date.now()) {
    return;
  }

  try {
    if (Capacitor.isNativePlatform()) {
      const perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') return;

      await LocalNotifications.cancel({ notifications: [{ id: FOCUS_NOTIFICATION_ID }] });
      await LocalNotifications.schedule({
        notifications: [
          {
            id: FOCUS_NOTIFICATION_ID,
            title: 'Hoàn tất phiên tập trung',
            body: `Đã hết ${plannedMinutes} phút cho: ${taskTitle}`,
            schedule: { at: endDate },
          },
        ],
      });
      return;
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        await Notification.requestPermission();
      }
    }
  } catch {
    // Non-blocking: focus session must continue even if OS denies notification permissions
  }
}

export async function cancelFocusEndNotification(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await LocalNotifications.cancel({ notifications: [{ id: FOCUS_NOTIFICATION_ID }] });
    }
  } catch {
    // Ignore cancellation failures on unsupported environments
  }
}

export async function syncTodayTaskNotifications(
  tasks: TaskRecord[],
  prefs: AlarmPreferences,
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const cancelIds = Array.from({ length: MAX_SCHEDULED_TASK_NOTIFS * 2 }, (_, idx) => ({
      id: TASK_NOTIF_BASE_ID + idx,
    }));
    await LocalNotifications.cancel({ notifications: cancelIds });

    if (!prefs.enabled) return;
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    const nowMs = Date.now();
    const leadMs = prefs.remindBeforeMinutes * 60_000;
    const pending: { id: number; title: string; body: string; schedule: { at: Date } }[] = [];

    let slot = 0;
    for (const task of tasks) {
      if (slot >= MAX_SCHEDULED_TASK_NOTIFS) break;
      if (task.status === 'done' || task.status === 'missed') continue;
      const startMs = getTaskStartMs(task);
      const endMs = getTaskDeadlineMs(task);

      if (startMs !== null && startMs - leadMs > nowMs + 5_000) {
        pending.push({
          id: TASK_NOTIF_BASE_ID + slot * 2,
          title: 'Đến giờ thực hiện nhiệm vụ',
          body: `[P${task.priority}] ${task.title}`,
          schedule: { at: new Date(startMs - leadMs) },
        });
      }
      if (endMs !== null && endMs > nowMs + 5_000) {
        pending.push({
          id: TASK_NOTIF_BASE_ID + slot * 2 + 1,
          title: 'Hạn chót nhiệm vụ — Kiểm tra hoàn thành',
          body: `Quá giờ sẽ tính Không hoàn thành: ${task.title}`,
          schedule: { at: new Date(endMs) },
        });
      }
      slot += 1;
    }

    if (pending.length > 0) {
      await LocalNotifications.schedule({ notifications: pending });
    }
  } catch {
    // Non-blocking on unsupported devices
  }
}
