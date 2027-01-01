import { isCloudSyncDirty, pullCloudSyncBlob, pushCloudSyncBlob } from './cloudSyncStore';

export type HabitFrequencyMode = 'daily' | 'weekdays' | 'weekly_target';

export interface HabitScheduleRule {
  mode: HabitFrequencyMode;
  /** ISO weekdays: 1 = T2 ... 7 = CN */
  daysOfWeek: number[];
  /** Target completions per week when mode === 'weekly_target' (1..7) */
  weeklyTarget: number;
}

export interface HabitScheduleStore {
  rules: Record<string, HabitScheduleRule>;
  /** habitId -> list of YYYY-MM-DD dates protected by Streak Freeze */
  freezeDatesByHabit: Record<string, string[]>;
  /** YYYY-MM -> bonus Streak Freeze shields earned via Life RPG */
  bonusFreezesByMonth?: Record<string, number>;
}

export const MAX_FREEZES_PER_MONTH = 2;
export const MAX_BONUS_FREEZES_PER_MONTH = 4;
export const HABIT_SCHEDULES_CHANGE_EVENT = 'novalife-habit-schedules-changed';
export const DEFAULT_HABIT_RULE: HabitScheduleRule = {
  mode: 'daily',
  daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
  weeklyTarget: 7,
};

const STORAGE_PREFIX = 'novalife-habit-schedules:v1:';
const DAY_LABELS: Record<number, string> = {
  1: 'T2',
  2: 'T3',
  3: 'T4',
  4: 'T5',
  5: 'T6',
  6: 'T7',
  7: 'CN',
};

export function getIsoWeekdayFromDateKey(dateKey: string): number {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 1;
  const jsDay = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

export function normalizeHabitRule(rule?: Partial<HabitScheduleRule> | null): HabitScheduleRule {
  if (!rule) return { ...DEFAULT_HABIT_RULE, daysOfWeek: [...DEFAULT_HABIT_RULE.daysOfWeek] };
  const mode: HabitFrequencyMode =
    rule.mode === 'weekdays' || rule.mode === 'weekly_target' ? rule.mode : 'daily';
  const rawDays = Array.isArray(rule.daysOfWeek)
    ? Array.from(new Set(rule.daysOfWeek.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))).sort(
        (a, b) => a - b,
      )
    : [1, 3, 5];
  const daysOfWeek = mode === 'weekdays' ? (rawDays.length ? rawDays : [1, 3, 5]) : [1, 2, 3, 4, 5, 6, 7];
  const weeklyTarget = Math.max(1, Math.min(7, Math.round(Number(rule.weeklyTarget) || 4)));
  return { mode, daysOfWeek, weeklyTarget };
}

export function isHabitDueOnDate(rule: HabitScheduleRule | undefined, dateKey: string): boolean {
  const safe = normalizeHabitRule(rule);
  if (safe.mode !== 'weekdays') return true;
  return safe.daysOfWeek.includes(getIsoWeekdayFromDateKey(dateKey));
}

export function describeHabitSchedule(rule?: HabitScheduleRule | null): string {
  const safe = normalizeHabitRule(rule);
  if (safe.mode === 'daily') return 'Mỗi ngày';
  if (safe.mode === 'weekly_target') return `${safe.weeklyTarget} buổi/tuần`;
  return safe.daysOfWeek.map((d) => DAY_LABELS[d] ?? `T${d}`).join('-');
}

export function loadHabitScheduleStore(userId: string): HabitScheduleStore {
  const empty: HabitScheduleStore = { rules: {}, freezeDatesByHabit: {}, bonusFreezesByMonth: {} };
  if (typeof window === 'undefined' || !userId) return empty;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<HabitScheduleStore>;
    return {
      rules: parsed.rules && typeof parsed.rules === 'object' ? parsed.rules : {},
      freezeDatesByHabit:
        parsed.freezeDatesByHabit && typeof parsed.freezeDatesByHabit === 'object'
          ? parsed.freezeDatesByHabit
          : {},
      bonusFreezesByMonth:
        parsed.bonusFreezesByMonth && typeof parsed.bonusFreezesByMonth === 'object'
          ? parsed.bonusFreezesByMonth
          : {},
    };
  } catch {
    return empty;
  }
}

export function saveHabitScheduleStore(userId: string, store: HabitScheduleStore): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(store));
    window.dispatchEvent(new CustomEvent(HABIT_SCHEDULES_CHANGE_EVENT));
  } catch {
    // Ignore storage quota errors
  }
  void pushCloudSyncBlob(userId, 'habit-schedules', store);
}

export async function syncHabitScheduleStore(userId: string): Promise<HabitScheduleStore> {
  const local = loadHabitScheduleStore(userId);
  if (isCloudSyncDirty(userId, 'habit-schedules')) {
    void pushCloudSyncBlob(userId, 'habit-schedules', local);
    return local;
  }
  const remote = await pullCloudSyncBlob<HabitScheduleStore>(userId, 'habit-schedules');
  const latestLocal = loadHabitScheduleStore(userId);
  if (!remote?.data || typeof remote.data !== 'object') {
    if (Object.keys(latestLocal.rules).length > 0 || Object.keys(latestLocal.freezeDatesByHabit).length > 0) {
      void pushCloudSyncBlob(userId, 'habit-schedules', latestLocal);
    }
    return latestLocal;
  }
  const mergedRules: Record<string, HabitScheduleRule> = {
    ...(remote.data.rules ?? {}),
    ...latestLocal.rules,
  };
  const mergedFreezes: Record<string, string[]> = { ...(remote.data.freezeDatesByHabit ?? {}) };
  for (const [hid, dates] of Object.entries(latestLocal.freezeDatesByHabit)) {
    mergedFreezes[hid] = Array.from(new Set([...(mergedFreezes[hid] ?? []), ...dates])).sort();
  }
  const mergedBonus: Record<string, number> = { ...(remote.data.bonusFreezesByMonth ?? {}) };
  for (const [mk, count] of Object.entries(latestLocal.bonusFreezesByMonth ?? {})) {
    mergedBonus[mk] = Math.max(Number(mergedBonus[mk]) || 0, Number(count) || 0);
  }
  const merged: HabitScheduleStore = {
    rules: mergedRules,
    freezeDatesByHabit: mergedFreezes,
    bonusFreezesByMonth: mergedBonus,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(merged));
    } catch {
      // Ignore storage errors
    }
  }
  return merged;
}

export function getHabitScheduleRule(store: HabitScheduleStore, habitId: string): HabitScheduleRule {
  return normalizeHabitRule(store.rules[habitId]);
}

export function setHabitScheduleRule(
  userId: string,
  store: HabitScheduleStore,
  habitId: string,
  rule: HabitScheduleRule,
): HabitScheduleStore {
  const next: HabitScheduleStore = {
    ...store,
    rules: { ...store.rules, [habitId]: normalizeHabitRule(rule) },
  };
  saveHabitScheduleStore(userId, next);
  return next;
}

export function getMonthlyFreezeUsage(
  store: HabitScheduleStore,
  monthKey: string,
): { used: number; remaining: number; limit: number } {
  let used = 0;
  for (const dates of Object.values(store.freezeDatesByHabit)) {
    for (const d of dates) {
      if (d.startsWith(monthKey)) used += 1;
    }
  }
  const bonus = Math.max(
    0,
    Math.min(MAX_BONUS_FREEZES_PER_MONTH, Math.floor(Number(store.bonusFreezesByMonth?.[monthKey] ?? 0))),
  );
  const limit = MAX_FREEZES_PER_MONTH + bonus;
  return {
    used,
    remaining: Math.max(0, limit - used),
    limit,
  };
}

export function grantBonusStreakFreeze(
  userId: string,
  store: HabitScheduleStore,
  monthKey: string,
  amount: number = 1,
): { ok: boolean; error?: string; nextStore: HabitScheduleStore } {
  const safeAmount = Math.max(1, Math.floor(amount));
  const currentBonus = Math.max(0, Math.floor(Number(store.bonusFreezesByMonth?.[monthKey] ?? 0)));
  if (currentBonus + safeAmount > MAX_BONUS_FREEZES_PER_MONTH) {
    return {
      ok: false,
      error: `Đã đạt tối đa ${MAX_BONUS_FREEZES_PER_MONTH} Khiên thưởng thêm trong tháng ${monthKey}.`,
      nextStore: store,
    };
  }
  const nextStore: HabitScheduleStore = {
    ...store,
    bonusFreezesByMonth: {
      ...(store.bonusFreezesByMonth ?? {}),
      [monthKey]: currentBonus + safeAmount,
    },
  };
  saveHabitScheduleStore(userId, nextStore);
  return { ok: true, nextStore };
}

export function applyStreakFreezeForDate(
  userId: string,
  store: HabitScheduleStore,
  habitId: string,
  dateKey: string,
): { ok: boolean; error?: string; nextStore: HabitScheduleStore } {
  const existing = store.freezeDatesByHabit[habitId] ?? [];
  if (existing.includes(dateKey)) {
    return { ok: true, nextStore: store };
  }
  const monthKey = dateKey.slice(0, 7);
  const usage = getMonthlyFreezeUsage(store, monthKey);
  if (usage.remaining <= 0) {
    return {
      ok: false,
      error: `Bạn đã dùng hết ${usage.limit} khiên bảo vệ Streak trong tháng ${monthKey}.`,
      nextStore: store,
    };
  }
  const nextStore: HabitScheduleStore = {
    ...store,
    freezeDatesByHabit: {
      ...store.freezeDatesByHabit,
      [habitId]: [...existing, dateKey].sort(),
    },
  };
  saveHabitScheduleStore(userId, nextStore);
  return { ok: true, nextStore };
}
