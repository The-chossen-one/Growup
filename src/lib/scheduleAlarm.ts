import type { TaskRecord } from './types';

export type BuiltinAlarmTone =
  | 'soft'
  | 'standard'
  | 'urgent'
  | 'zen-bell'
  | 'crystal'
  | 'marimba'
  | 'digital'
  | 'sunrise'
  | 'radar';

export type AlarmTone = BuiltinAlarmTone | 'custom';

export interface BuiltinAlarmToneMeta {
  id: BuiltinAlarmTone;
  name: string;
  description: string;
}

export const BUILTIN_ALARM_TONES: readonly BuiltinAlarmToneMeta[] = [
  { id: 'soft', name: 'Nhẹ nhàng', description: '2 nốt sine êm dịu, không giật mình' },
  { id: 'standard', name: 'Tiêu chuẩn', description: '3 nốt rõ ràng, cân bằng nhắc việc' },
  { id: 'urgent', name: 'Báo thức mạnh', description: '5 nhịp dứt khoát chống trì hoãn' },
  { id: 'zen-bell', name: 'Chuông thiền', description: 'Chuông đồng ngân vang sâu lắng kiểu Zen' },
  { id: 'crystal', name: 'Pha lê lấp lánh', description: 'Chuỗi arpeggio 5 nốt cao trong trẻo' },
  { id: 'marimba', name: 'Marimba gỗ ấm', description: 'Nhịp gỗ vui tươi hiện đại kiểu điện thoại' },
  { id: 'digital', name: 'Đồng hồ điện tử', description: 'Tiếng bíp đôi sắc nét kiểu Casio cổ điển' },
  { id: 'sunrise', name: 'Bình minh Piano', description: 'Hợp âm ấm áp tăng dần đánh thức nhẹ nhàng' },
  { id: 'radar', name: 'Radar tập trung', description: 'Tín hiệu sonar 2 nhịp gọn cho phiên Focus' },
];

export interface AlarmPreferences {
  enabled: boolean;
  soundEnabled: boolean;
  vibrateEnabled: boolean;
  autoMissEnabled: boolean;
  tone: AlarmTone;
  customSoundId: string | null;
  volumePct: number;
  remindBeforeMinutes: 0 | 5 | 10;
}

export interface StoredAlarmSoundMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface StoredAlarmSoundRecord extends StoredAlarmSoundMeta {
  blob: Blob;
}

export const DEFAULT_ALARM_PREFS: AlarmPreferences = {
  enabled: true,
  soundEnabled: true,
  vibrateEnabled: true,
  autoMissEnabled: true,
  tone: 'standard',
  customSoundId: null,
  volumePct: 80,
  remindBeforeMinutes: 5,
};

const VALID_BUILTIN_TONES = new Set<string>(BUILTIN_ALARM_TONES.map((t) => t.id));
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/webm',
]);
const ALLOWED_AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|aac|webm)$/i;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const ALARM_PREFS_KEY = 'novalife-alarm-prefs:v1';
const AUDIO_DB_NAME = 'kychu-alarm-sounds-db';
const AUDIO_STORE_NAME = 'sounds';

export const ALARM_PREFS_EVENT = 'novalife-alarm-prefs-changed';
export const ACCEPTED_ALARM_AUDIO_ATTR =
  'audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/x-m4a,audio/aac,audio/webm,.mp3,.wav,.ogg,.m4a,.aac,.webm';

export function isBuiltinAlarmTone(raw: unknown): raw is BuiltinAlarmTone {
  return typeof raw === 'string' && VALID_BUILTIN_TONES.has(raw);
}

export function validateAlarmAudioFile(file: {
  name: string;
  type: string;
  size: number;
}): { ok: true; mimeType: string } | { ok: false; error: string } {
  const mime = (file.type || '').toLowerCase().trim();
  const hasAllowedMime = mime ? ALLOWED_AUDIO_MIMES.has(mime) : false;
  const hasAllowedExt = !mime && ALLOWED_AUDIO_EXT_RE.test(file.name.trim());
  if (!hasAllowedMime && !hasAllowedExt) {
    return {
      ok: false,
      error: 'Chỉ hỗ trợ tệp âm thanh MP3, WAV, OGG, M4A, AAC hoặc WebM (không nhận tệp khác).',
    };
  }
  if (file.size <= 0 || file.size > MAX_AUDIO_BYTES) {
    return { ok: false, error: 'Tệp âm thanh chuông phải nhỏ hơn 10 MB.' };
  }
  return { ok: true, mimeType: mime || 'audio/mpeg' };
}

export function sanitizeAlarmPreferences(raw: unknown): AlarmPreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_ALARM_PREFS };
  const parsed = raw as Partial<AlarmPreferences>;
  const customSoundId =
    typeof parsed.customSoundId === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(parsed.customSoundId)
      ? parsed.customSoundId
      : null;
  let tone: AlarmTone = isBuiltinAlarmTone(parsed.tone)
    ? parsed.tone
    : parsed.tone === 'custom' && customSoundId
      ? 'custom'
      : 'standard';
  if (tone === 'custom' && !customSoundId) tone = 'standard';

  const remindBeforeMinutes: 0 | 5 | 10 =
    parsed.remindBeforeMinutes === 0 || parsed.remindBeforeMinutes === 10
      ? parsed.remindBeforeMinutes
      : 5;
  const rawVol = Number(parsed.volumePct);
  const volumePct = Number.isFinite(rawVol) ? Math.min(100, Math.max(10, Math.round(rawVol))) : 80;

  return {
    enabled: parsed.enabled !== false,
    soundEnabled: parsed.soundEnabled !== false,
    vibrateEnabled: parsed.vibrateEnabled !== false,
    autoMissEnabled: parsed.autoMissEnabled !== false,
    tone,
    customSoundId,
    volumePct,
    remindBeforeMinutes,
  };
}

export function loadAlarmPreferences(): AlarmPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_ALARM_PREFS };
  try {
    const raw = window.localStorage.getItem(ALARM_PREFS_KEY);
    return raw ? sanitizeAlarmPreferences(JSON.parse(raw)) : { ...DEFAULT_ALARM_PREFS };
  } catch {
    return { ...DEFAULT_ALARM_PREFS };
  }
}

export function saveAlarmPreferences(prefs: AlarmPreferences): void {
  const safe = sanitizeAlarmPreferences(prefs);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ALARM_PREFS_KEY, JSON.stringify(safe));
    window.dispatchEvent(new CustomEvent(ALARM_PREFS_EVENT));
  } catch { /* ignore storage quota */ }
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

type SynthNote = [freq: number, startSec: number, durSec: number, wave?: OscillatorType, gainMul?: number];

const TONE_RECIPES: Record<BuiltinAlarmTone, { gain: number; closeMs: number; notes: SynthNote[] }> = {
  soft: { gain: 0.16, closeMs: 1100, notes: [[523.25, 0, 0.28, 'sine'], [659.25, 0.3, 0.36, 'sine']] },
  standard: { gain: 0.2, closeMs: 1200, notes: [[587.33, 0, 0.18, 'sine'], [783.99, 0.22, 0.18, 'sine'], [1046.5, 0.44, 0.32, 'sine']] },
  urgent: { gain: 0.26, closeMs: 1500, notes: [[880, 0, 0.15, 'triangle'], [660, 0.19, 0.15, 'triangle'], [880, 0.38, 0.15, 'triangle'], [660, 0.57, 0.15, 'triangle'], [987.77, 0.78, 0.34, 'triangle']] },
  'zen-bell': { gain: 0.22, closeMs: 2600, notes: [[220, 0, 1.9, 'sine', 1], [440, 0, 1.4, 'sine', 0.45], [659.25, 0.02, 1.1, 'sine', 0.25]] },
  crystal: { gain: 0.18, closeMs: 1600, notes: [[523.25, 0, 0.2, 'sine'], [659.25, 0.14, 0.2, 'sine'], [783.99, 0.28, 0.22, 'sine'], [987.77, 0.42, 0.24, 'sine'], [1046.5, 0.56, 0.48, 'sine']] },
  marimba: { gain: 0.24, closeMs: 1400, notes: [[392, 0, 0.14, 'triangle'], [523.25, 0.16, 0.14, 'triangle'], [659.25, 0.32, 0.16, 'triangle'], [523.25, 0.5, 0.14, 'triangle'], [783.99, 0.66, 0.28, 'triangle']] },
  digital: { gain: 0.18, closeMs: 1500, notes: [[1200, 0, 0.09, 'square'], [1200, 0.14, 0.09, 'square'], [1200, 0.44, 0.09, 'square'], [1200, 0.58, 0.09, 'square'], [1200, 0.88, 0.12, 'square']] },
  sunrise: { gain: 0.18, closeMs: 2100, notes: [[349.23, 0, 0.9, 'sine', 0.8], [440, 0.22, 0.9, 'sine', 0.75], [523.25, 0.44, 0.95, 'sine', 0.7], [659.25, 0.66, 1.05, 'sine', 0.65]] },
  radar: { gain: 0.22, closeMs: 1500, notes: [[1046.5, 0, 0.12, 'sine'], [1396.91, 0.16, 0.22, 'sine'], [1046.5, 0.56, 0.12, 'sine'], [1396.91, 0.72, 0.28, 'sine']] },
};

let activeAudioEl: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeAudioStopTimer: number | null = null;
let activeAudioCtx: AudioContext | null = null;
let activeCtxCloseTimer: number | null = null;

export function stopActiveAlarmAudio(): void {
  if (activeAudioStopTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(activeAudioStopTimer);
    activeAudioStopTimer = null;
  }
  if (activeCtxCloseTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(activeCtxCloseTimer);
    activeCtxCloseTimer = null;
  }
  if (activeAudioCtx) {
    const ctx = activeAudioCtx;
    activeAudioCtx = null;
    void ctx.close().catch(() => undefined);
  }
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl.currentTime = 0;
    activeAudioEl = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
}

export function playAlarmTone(tone: BuiltinAlarmTone = 'standard', volumePct: number = 80): void {
  if (typeof window === 'undefined') return;
  stopActiveAlarmAudio();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const recipe = TONE_RECIPES[tone] ?? TONE_RECIPES.standard;
    const volScale = Math.min(1, Math.max(0.1, volumePct / 100));
    const ctx = new AudioCtx();
    activeAudioCtx = ctx;
    const now = ctx.currentTime;
    const gainMaster = ctx.createGain();
    gainMaster.gain.value = recipe.gain * volScale;
    gainMaster.connect(ctx.destination);

    for (const [freq, startOffset, duration, wave = 'sine', gainMul = 1] of recipe.notes) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      env.gain.setValueAtTime(0.001, now + startOffset);
      env.gain.exponentialRampToValueAtTime(gainMul, now + startOffset + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(env);
      env.connect(gainMaster);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.03);
    }

    activeCtxCloseTimer = window.setTimeout(() => {
      activeCtxCloseTimer = null;
      if (activeAudioCtx === ctx) {
        activeAudioCtx = null;
      }
      void ctx.close().catch(() => undefined);
    }, recipe.closeMs);
  } catch { /* ignore autoplay restriction */ }
}

function openAlarmAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Trình duyệt không hỗ trợ lưu âm thanh cục bộ (IndexedDB).'));
      return;
    }
    const req = indexedDB.open(AUDIO_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(AUDIO_STORE_NAME)) {
        req.result.createObjectStore(AUDIO_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error('Không mở được kho lưu âm thanh chuông.'));
  });
}

export async function addCustomAlarmSound(file: File): Promise<StoredAlarmSoundMeta> {
  const check = validateAlarmAudioFile(file);
  if (!check.ok) throw new Error(check.error);
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `snd_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
      : `snd_${Date.now().toString(36)}`;
  const record: StoredAlarmSoundRecord = {
    id,
    name: file.name.trim().slice(0, 80) || 'Nhạc chuông cá nhân',
    mimeType: check.mimeType,
    sizeBytes: file.size,
    createdAt: new Date().toISOString(),
    blob: file,
  };
  const db = await openAlarmAudioDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error('Không lưu được tệp âm thanh.'));
    });
  } finally {
    db.close();
  }
  return { id: record.id, name: record.name, mimeType: record.mimeType, sizeBytes: record.sizeBytes, createdAt: record.createdAt };
}

export async function listCustomAlarmSounds(): Promise<StoredAlarmSoundMeta[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openAlarmAudioDb();
  try {
    return await new Promise<StoredAlarmSoundMeta[]>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
      const req = tx.objectStore(AUDIO_STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = ((req.result as StoredAlarmSoundRecord[]) ?? []).map((r) => ({
          id: r.id, name: r.name, mimeType: r.mimeType, sizeBytes: r.sizeBytes, createdAt: r.createdAt,
        }));
        rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        resolve(rows);
      };
      req.onerror = () => reject(new Error('Không tải được danh sách âm thanh.'));
    });
  } finally {
    db.close();
  }
}

export async function getCustomAlarmSoundById(id: string): Promise<StoredAlarmSoundRecord | null> {
  if (typeof indexedDB === 'undefined' || !id) return null;
  const db = await openAlarmAudioDb();
  try {
    return await new Promise<StoredAlarmSoundRecord | null>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
      const req = tx.objectStore(AUDIO_STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredAlarmSoundRecord | undefined) ?? null);
      req.onerror = () => reject(new Error('Không đọc được tệp âm thanh.'));
    });
  } finally {
    db.close();
  }
}

export async function deleteCustomAlarmSound(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openAlarmAudioDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error('Không xóa được âm thanh.'));
    });
  } finally {
    db.close();
  }
  const current = loadAlarmPreferences();
  if (current.customSoundId === id) {
    saveAlarmPreferences({ ...current, tone: 'standard', customSoundId: null });
  }
}

export async function previewCustomAlarmSound(soundId: string, volumePct: number = 80): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  stopActiveAlarmAudio();
  try {
    const rec = await getCustomAlarmSoundById(soundId);
    if (!rec) return false;
    const url = URL.createObjectURL(rec.blob);
    const audio = new Audio(url);
    audio.volume = Math.min(1, Math.max(0.1, volumePct / 100));
    activeAudioEl = audio;
    activeAudioUrl = url;
    audio.onended = () => stopActiveAlarmAudio();
    await audio.play();
    activeAudioStopTimer = window.setTimeout(() => stopActiveAlarmAudio(), 20_000);
    return true;
  } catch {
    stopActiveAlarmAudio();
    return false;
  }
}

export async function playConfiguredAlarm(
  prefs: AlarmPreferences,
  fallbackTone: BuiltinAlarmTone = 'standard',
): Promise<void> {
  if (!prefs.soundEnabled) return;
  if (prefs.tone === 'custom' && prefs.customSoundId) {
    const ok = await previewCustomAlarmSound(prefs.customSoundId, prefs.volumePct);
    if (ok) return;
  }
  const builtin: BuiltinAlarmTone = isBuiltinAlarmTone(prefs.tone) ? prefs.tone : fallbackTone;
  playAlarmTone(builtin, prefs.volumePct);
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

export function showSystemNotification(title: string, body: string, tag?: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body, icon: '/icon.svg', tag: tag ?? `novalife-${title}` });
  } catch { /* ignore WebView notification errors */ }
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
  return raw.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

export function buildIcsForDayTasks(tasks: TaskRecord[], dateKey: string): string {
  const timed = tasks.filter((t) => getTaskStartMs(t) !== null);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NovaLife//Schedule Alarm//VI',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:NovaLife ${dateKey}`,
  ];
  const stamp = toIcsUtcStamp(Date.now());
  for (const task of timed) {
    const startMs = getTaskStartMs(task);
    const endMs = getTaskDeadlineMs(task);
    if (startMs === null || endMs === null) continue;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${task.id}@novalife.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${toIcsUtcStamp(startMs)}`,
      `DTEND:${toIcsUtcStamp(endMs)}`,
      `SUMMARY:${escapeIcsText(`[P${task.priority}] ${task.title}`)}`,
      `DESCRIPTION:${escapeIcsText(task.description || 'Nhiệm vụ từ NovaLife')}`,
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
