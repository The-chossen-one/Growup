import { isCloudSyncDirty, pullCloudSyncBlob, pushCloudSyncBlob } from './cloudSyncStore';

export const WORKOUT_CHANGE_EVENT = 'novalife-workout-changed';

export type WorkoutSplit =
  | 'push' | 'pull' | 'leg' | 'upper' | 'lower' | 'calisthenics' | 'cardio' | 'rest';

export const WORKOUT_SPLIT_LABELS: Record<WorkoutSplit, string> = {
  push: 'Push', pull: 'Pull', leg: 'Leg', upper: 'Upper',
  lower: 'Lower', calisthenics: 'Calisthenics', cardio: 'Cardio', rest: 'Rest (Nghỉ)',
};

export const DEFAULT_EXERCISES_BY_SPLIT: Record<WorkoutSplit, string[]> = {
  push: ['Hít đất (Push-up)', 'Dips xà kép', 'Đẩy ngực tạ đơn', 'Pike Push-up'],
  pull: ['Kéo xà đơn (Pull-up)', 'Chin-up', 'Australian Row', 'Gập tay tạ đơn'],
  leg: ['Squat', 'Bulgarian Split Squat', 'Lunges', 'Nhón bắp chân'],
  upper: ['Hít đất (Push-up)', 'Kéo xà đơn (Pull-up)', 'Dips xà kép', 'Plank'],
  lower: ['Squat', 'Romanian Deadlift', 'Glute Bridge', 'Wall Sit'],
  calisthenics: ['Pull-up', 'Push-up', 'L-Sit Hold', 'Plank', 'Muscle-up'],
  cardio: ['Chạy bộ (km)', 'Nhảy dây', 'Burpees', 'Đạp xe'],
  rest: ['Giãn cơ nhẹ (Stretching)', 'Đi bộ hồi phục'],
};

export interface WorkoutSetEntry {
  id: string; exercise: string; sets: number; reps: number;
  weightKg: number; holdSeconds: number; isPr: boolean; createdAt: string;
}

export interface WorkoutSessionLog {
  dateKey: string; split: WorkoutSplit; entries: WorkoutSetEntry[]; note?: string;
}

export interface WorkoutStore { sessionsByDate: Record<string, WorkoutSessionLog> }

export interface WorkoutStatsSummary {
  totalSessions: number; totalSets: number; totalPrs: number; activeDays: string[];
}

export interface LogWorkoutSetInput {
  split?: WorkoutSplit; exercise: string; sets: number; reps: number;
  weightKg?: number; holdSeconds?: number;
}

const STORAGE_PREFIX = 'novalife-workout-logs:v1:';
const VALID_SPLITS = new Set<string>(Object.keys(WORKOUT_SPLIT_LABELS));

const createEmptyStore = (): WorkoutStore => ({ sessionsByDate: {} });
const normalizeExerciseKey = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, ' ');

function normalizeStore(raw: Partial<WorkoutStore> | null | undefined): WorkoutStore {
  if (!raw || typeof raw !== 'object' || !raw.sessionsByDate || typeof raw.sessionsByDate !== 'object') {
    return createEmptyStore();
  }
  const sessionsByDate: Record<string, WorkoutSessionLog> = {};
  for (const [dateKey, session] of Object.entries(raw.sessionsByDate)) {
    if (!session || typeof session !== 'object') continue;
    const split: WorkoutSplit = VALID_SPLITS.has(session.split) ? session.split : 'upper';
    const entries: WorkoutSetEntry[] = Array.isArray(session.entries)
      ? session.entries
          .filter((e): e is WorkoutSetEntry => Boolean(e && typeof e.id === 'string' && typeof e.exercise === 'string'))
          .map((e) => ({
            id: e.id,
            exercise: e.exercise.trim().slice(0, 80),
            sets: Math.max(1, Math.min(50, Math.round(Number(e.sets) || 1))),
            reps: Math.max(0, Math.min(500, Math.round(Number(e.reps) || 0))),
            weightKg: Math.max(0, Math.min(500, Number(e.weightKg) || 0)),
            holdSeconds: Math.max(0, Math.min(3600, Math.round(Number(e.holdSeconds) || 0))),
            isPr: Boolean(e.isPr),
            createdAt: typeof e.createdAt === 'string' ? e.createdAt : new Date().toISOString(),
          }))
      : [];
    sessionsByDate[dateKey] = {
      dateKey, split, entries,
      note: typeof session.note === 'string' ? session.note.slice(0, 200) : undefined,
    };
  }
  return { sessionsByDate };
}

export function computeExerciseIntensityScore(reps: number, weightKg: number, holdSeconds: number): number {
  const safeReps = Math.max(0, Number(reps) || 0);
  const safeWeight = Math.max(0, Number(weightKg) || 0);
  const safeHold = Math.max(0, Number(holdSeconds) || 0);
  const base = safeHold > 0 ? safeHold : safeReps;
  return Number((base * (1 + safeWeight * 0.05)).toFixed(2));
}

export function getHistoricalBestScore(
  store: WorkoutStore, exerciseName: string, excludeDateKey?: string,
): number {
  const key = normalizeExerciseKey(exerciseName);
  if (!key) return 0;
  let best = 0;
  for (const [dateKey, session] of Object.entries(store.sessionsByDate)) {
    if (excludeDateKey && dateKey === excludeDateKey) continue;
    for (const entry of session.entries) {
      if (normalizeExerciseKey(entry.exercise) !== key) continue;
      const score = computeExerciseIntensityScore(entry.reps, entry.weightKg, entry.holdSeconds);
      if (score > best) best = score;
    }
  }
  return best;
}

export function loadWorkoutStore(userId: string): WorkoutStore {
  if (typeof window === 'undefined' || !userId) return createEmptyStore();
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    return raw ? normalizeStore(JSON.parse(raw) as Partial<WorkoutStore>) : createEmptyStore();
  } catch { return createEmptyStore(); }
}

export function saveWorkoutStore(userId: string, store: WorkoutStore): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(store));
    window.dispatchEvent(new CustomEvent(WORKOUT_CHANGE_EVENT));
  } catch { /* ignore storage restrictions */ }
  void pushCloudSyncBlob(userId, 'workout-logs', store);
}

export async function syncWorkoutStore(userId: string): Promise<WorkoutStore> {
  const local = loadWorkoutStore(userId);
  if (isCloudSyncDirty(userId, 'workout-logs')) {
    void pushCloudSyncBlob(userId, 'workout-logs', local);
    return local;
  }
  const remote = await pullCloudSyncBlob<WorkoutStore>(userId, 'workout-logs');
  const latest = loadWorkoutStore(userId);
  if (!remote?.data || typeof remote.data !== 'object') {
    if (Object.keys(latest.sessionsByDate).length > 0) void pushCloudSyncBlob(userId, 'workout-logs', latest);
    return latest;
  }
  const r = normalizeStore(remote.data);
  const mergedSessions: Record<string, WorkoutSessionLog> = { ...r.sessionsByDate };
  for (const [dateKey, localSess] of Object.entries(latest.sessionsByDate)) {
    const remoteSess = mergedSessions[dateKey];
    if (!remoteSess || localSess.entries.length >= remoteSess.entries.length) {
      mergedSessions[dateKey] = localSess;
    }
  }
  const merged: WorkoutStore = { sessionsByDate: mergedSessions };
  if (typeof window !== 'undefined') {
    try { window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(merged)); } catch { /* ignore */ }
  }
  return merged;
}

export function setWorkoutDaySplit(
  userId: string, store: WorkoutStore, dateKey: string, split: WorkoutSplit,
): WorkoutStore {
  const existing = store.sessionsByDate[dateKey];
  const nextSession: WorkoutSessionLog = existing ? { ...existing, split } : { dateKey, split, entries: [] };
  const nextStore: WorkoutStore = { sessionsByDate: { ...store.sessionsByDate, [dateKey]: nextSession } };
  saveWorkoutStore(userId, nextStore);
  return nextStore;
}

export function logWorkoutSet(
  userId: string, store: WorkoutStore, dateKey: string, input: LogWorkoutSetInput,
): { nextStore: WorkoutStore; entry: WorkoutSetEntry; isPr: boolean } {
  const cleanExercise = input.exercise.trim().slice(0, 80);
  const sets = Math.max(1, Math.min(50, Math.round(Number(input.sets) || 1)));
  const reps = Math.max(0, Math.min(500, Math.round(Number(input.reps) || 0)));
  const weightKg = Math.max(0, Math.min(500, Number(input.weightKg) || 0));
  const holdSeconds = Math.max(0, Math.min(3600, Math.round(Number(input.holdSeconds) || 0)));

  const prevBest = getHistoricalBestScore(store, cleanExercise);
  const currentScore = computeExerciseIntensityScore(reps, weightKg, holdSeconds);
  const isPr = prevBest > 0 && currentScore > prevBest;

  const entry: WorkoutSetEntry = {
    id: `wk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    exercise: cleanExercise, sets, reps, weightKg, holdSeconds, isPr,
    createdAt: new Date().toISOString(),
  };

  const existing = store.sessionsByDate[dateKey];
  const split: WorkoutSplit = input.split ?? existing?.split ?? 'upper';
  const nextSession: WorkoutSessionLog = {
    dateKey, split, entries: [...(existing?.entries ?? []), entry], note: existing?.note,
  };
  const nextStore: WorkoutStore = { sessionsByDate: { ...store.sessionsByDate, [dateKey]: nextSession } };
  saveWorkoutStore(userId, nextStore);
  return { nextStore, entry, isPr };
}

export function removeWorkoutSet(
  userId: string, store: WorkoutStore, dateKey: string, entryId: string,
): WorkoutStore {
  const existing = store.sessionsByDate[dateKey];
  if (!existing) return store;
  const nextStore: WorkoutStore = {
    sessionsByDate: {
      ...store.sessionsByDate,
      [dateKey]: { ...existing, entries: existing.entries.filter((e) => e.id !== entryId) },
    },
  };
  saveWorkoutStore(userId, nextStore);
  return nextStore;
}

export function summarizeWorkoutStats(store: WorkoutStore): WorkoutStatsSummary {
  let totalSessions = 0, totalSets = 0, totalPrs = 0;
  const activeDays: string[] = [];
  for (const [dateKey, session] of Object.entries(store.sessionsByDate)) {
    if (session.entries.length === 0) continue;
    totalSessions += 1;
    activeDays.push(dateKey);
    for (const e of session.entries) {
      totalSets += e.sets;
      if (e.isPr) totalPrs += 1;
    }
  }
  activeDays.sort();
  return { totalSessions, totalSets, totalPrs, activeDays };
}

export function playRestTimerBeep(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [880, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.14, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.15);
    });
    window.setTimeout(() => { void ctx.close(); }, 600);
  } catch { /* ignore autoplay/audio restrictions */ }
}
