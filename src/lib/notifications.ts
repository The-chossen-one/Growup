import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

const FOCUS_NOTIFICATION_ID = 1001;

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
