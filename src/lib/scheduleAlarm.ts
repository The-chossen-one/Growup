import type { TaskRecord } from './types';

export type AlarmTone = 'soft' | 'standard' | 'urgent';

export interface AlarmPreferences {
  enabled: boolean;
  soundEnabled: boolean;
  vibrateEnabled: boolean;
  autoMissEnabled: boolean;
  tone: AlarmTone;
  remindBeforeMinutes: 0 | 5 | 10;
}

export const DEFAULT_ALARM_PREFS: AlarmPreferences = {
  enabled: true,
  soundEnabled: true,
  vibrateEnabled: true,
  autoMissEnabled: true,
  tone: 'standard',
  remindBeforeMinutes: 5,
};

const ALARM_PREFS_KEY = 'kychu-alarm-prefs:v1';
export const ALARM_PREFS_EVENT = 'kychu-alarm-prefs-changed';

export function loadAlarmPreferences(): AlarmPreferences {
  if (typeof window === 'undefined') return DEFAULT_ALARM_PREFS;
  try {
    const raw = window.localStorage.getItem(ALARM_PREFS_KEY);
    if (!raw) return DEFAULT_ALARM_PREFS;
    const parsed = JSON.parse(raw) as Partial<AlarmPreferences>;
    const tone: AlarmTone =
      parsed.tone === 'soft' || parsed.tone === 'urgent' ? parsed.tone : 'standard';
    const remindBeforeMinutes: 0 | 5 | 10 =
      parsed.remindBeforeMinutes === 0 || parsed.remindBeforeMinutes === 10
        ? parsed.remindBeforeMinutes
        : 5;
    return {
      enabled: parsed.enabled !== false,
      soundEnabled: parsed.soundEnabled !== false,
      vibrateEnabled: parsed.vibrateEnabled !== false,
      autoMissEnabled: parsed.autoMissEnabled !== false,
      tone,
      remindBeforeMinutes,
    };
  } catch {
    return DEFAULT_ALARM_PREFS;
  }
}

export function saveAlarmPreferences(prefs: AlarmPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ALARM_PREFS_KEY, JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent(ALARM_PREFS_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function getTaskStartMs(task: Pick<TaskRecord, 'scheduled_start'>): number | null {
  if (!task.scheduled_start) return null;
  const ms = Date.parse(task.scheduled_start);
  return Number.isNaN(ms) ? null : ms;
}

export function getTaskDeadlineMs(
  task: Pick<TaskRecord, 'scheduled_start' | 'scheduled_end' | 'estimated_minutes'>,
): number | null {
  if (task.scheduled_end) {
    const endMs = Date.parse(task.scheduled_end);
    if (!Number.isNaN(endMs)) return endMs;
  }
  const startMs = getTaskStartMs(task);
  if (startMs === null) return null;
  const mins = Math.max(5, Math.round(task.estimated_minutes || 30));
  return startMs + mins * 60_000;
}

export function findOverdueUnfinishedTasks<
  T extends Pick<TaskRecord, 'id' | 'status' | 'scheduled_start' | 'scheduled_end' | 'estimated_minutes'>,
>(tasks: T[], nowMs: number): T[] {
  return tasks.filter((task) => {
    if (task.status === 'done' || task.status === 'missed') return false;
    const deadlineMs = getTaskDeadlineMs(task);
    return deadlineMs !== null && nowMs >= deadlineMs;
  });
}

export function findDueStartReminders<
  T extends Pick<TaskRecord, 'id' | 'status' | 'scheduled_start' | 'scheduled_end' | 'estimated_minutes'>,
>(tasks: T[], nowMs: number, remindBeforeMinutes: number, windowMs: number = 90_000): T[] {
  const leadMs = Math.max(0, remindBeforeMinutes) * 60_000;
  return tasks.filter((task) => {
    if (task.status === 'done' || task.status === 'missed') return false;
    const startMs = getTaskStartMs(task);
    if (startMs === null) return false;
    const triggerMs = startMs - leadMs;
    return nowMs >= triggerMs && nowMs < triggerMs + windowMs;
  });
}

export function triggerDeviceVibration(kind: 'reminder' | 'overdue'): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
  try {
    const pattern = kind === 'overdue' ? [300, 120, 300, 120, 450] : [180, 100, 180];
    return navigator.vibrate(pattern);
  } catch {
    return false;
  }
}

export function playAlarmTone(tone: AlarmTone = 'standard'): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const notes: [number, number, number][] =
      tone === 'soft'
        ? [
            [523.25, 0, 0.25],
            [659.25, 0.28, 0.3],
          ]
        : tone === 'urgent'
          ? [
              [880, 0, 0.16],
              [660, 0.2, 0.16],
              [880, 0.4, 0.16],
              [660, 0.6, 0.16],
              [987.77, 0.82, 0.3],
            ]
          : [
              [587.33, 0, 0.18],
              [783.99, 0.22, 0.18],
              [1046.5, 0.44, 0.28],
            ];

    const now = ctx.currentTime;
    const gainMaster = ctx.createGain();
    gainMaster.gain.value = tone === 'soft' ? 0.14 : tone === 'urgent' ? 0.24 : 0.18;
    gainMaster.connect(ctx.destination);

    for (const [freq, startOffset, duration] of notes) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = tone === 'urgent' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      env.gain.setValueAtTime(0.001, now + startOffset);
      env.gain.exponentialRampToValueAtTime(1, now + startOffset + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(env);
      env.connect(gainMaster);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 1500);
  } catch {
    // Ignore autoplay restriction errors before first user gesture
  }
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    if (Notification.permission === 'granted') return 'granted';
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function showSystemNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body, icon: '/icon.svg', tag: `kychu-${title}` });
  } catch {
    // Ignore notification display errors on restricted WebViews
  }
}

function toIcsUtcStamp(isoOrMs: number): string {
  const dt = new Date(isoOrMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}` +
    `T${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}${pad(dt.getUTCSeconds())}Z`
  );
}

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function buildIcsForDayTasks(tasks: TaskRecord[], dateKey: string): string {
  const timed = tasks.filter((t) => getTaskStartMs(t) !== null);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ky Chu OS//Schedule Alarm//VI',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:Ky Chu OS ${dateKey}`,
  ];
  const stamp = toIcsUtcStamp(Date.now());
  for (const task of timed) {
    const startMs = getTaskStartMs(task);
    const endMs = getTaskDeadlineMs(task);
    if (startMs === null || endMs === null) continue;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${task.id}@kychu.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${toIcsUtcStamp(startMs)}`,
      `DTEND:${toIcsUtcStamp(endMs)}`,
      `SUMMARY:${escapeIcsText(`[P${task.priority}] ${task.title}`)}`,
      `DESCRIPTION:${escapeIcsText(task.description || 'Nhiệm vụ từ Ky Chu OS')}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT5M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`Sắp đến giờ: ${task.title}`)}`,
      'END:VALARM',
      'BEGIN:VALARM',
      'TRIGGER;RELATED=END:PT0M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`Hạn chót hoàn thành: ${task.title}`)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export function downloadIcsFile(filename: string, content: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
