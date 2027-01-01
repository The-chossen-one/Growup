import { isCloudSyncDirty, pullCloudSyncBlob, pushCloudSyncBlob } from './cloudSyncStore';
import { awardLifeRpgBonusCoins } from './lifeRpg';
import { shiftDateKey } from './schedule';

export type ChallengeDuration = 7 | 14 | 21 | 30;

export interface ChallengeSprint {
  id: string;
  title: string;
  durationDays: ChallengeDuration;
  startDate: string;
  checkInDates: string[];
  rewardClaimed: boolean;
  createdAt: string;
}

export interface ChallengeStore {
  sprints: ChallengeSprint[];
}

export interface ChallengePreset {
  title: string;
  durationDays: ChallengeDuration;
  hint: string;
}

export interface ChallengeDaySlot {
  dayIndex: number;
  dateKey: string;
  checked: boolean;
  isToday: boolean;
  isPast: boolean;
  isFuture: boolean;
}

export interface ChallengeProgress {
  checkedCount: number;
  requiredDays: number;
  durationDays: ChallengeDuration;
  pct: number;
  isCompleted: boolean;
  isTodayChecked: boolean;
  isActiveRange: boolean;
  endDate: string;
  rewardCoins: number;
}

export const CHALLENGE_PRESETS: readonly ChallengePreset[] = [
  {
    title: '7 ngày không trà sữa & nước ngọt',
    durationDays: 7,
    hint: 'Cắt đường tinh luyện và giữ ví tiền gọn gàng',
  },
  {
    title: '14 ngày ngủ trước 23h00',
    durationDays: 14,
    hint: 'Phục hồi năng lượng sâu và tăng chỉ số sinh lực VIT',
  },
  {
    title: '21 ngày đọc sách tối thiểu 20 phút',
    durationDays: 21,
    hint: 'Tích lũy tri thức bền vững mỗi tối',
  },
  {
    title: '30 ngày tập thể lực không đứt chuỗi',
    durationDays: 30,
    hint: 'Rèn kỷ luật thể chất trọn 1 chu kỳ 30 ngày',
  },
];

const STORAGE_PREFIX = 'novalife-challenge-sprints:v1:';
const VALID_DURATIONS = new Set<ChallengeDuration>([7, 14, 21, 30]);

function createEmptyStore(): ChallengeStore {
  return { sprints: [] };
}

function normalizeDuration(val: unknown): ChallengeDuration {
  const num = Number(val) as ChallengeDuration;
  return VALID_DURATIONS.has(num) ? num : 7;
}

function normalizeStore(raw: Partial<ChallengeStore> | null | undefined): ChallengeStore {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sprints)) return createEmptyStore();
  const sprints: ChallengeSprint[] = raw.sprints
    .filter((s): s is ChallengeSprint => Boolean(s && typeof s.id === 'string' && typeof s.title === 'string' && typeof s.startDate === 'string'))
    .map((s) => ({
      id: s.id,
      title: s.title.trim().slice(0, 90),
      durationDays: normalizeDuration(s.durationDays),
      startDate: s.startDate,
      checkInDates: Array.isArray(s.checkInDates)
        ? Array.from(new Set(s.checkInDates.filter((d): d is string => typeof d === 'string'))).sort()
        : [],
      rewardClaimed: Boolean(s.rewardClaimed),
      createdAt: typeof s.createdAt === 'string' ? s.createdAt : new Date().toISOString(),
    }));
  return { sprints };
}

export function loadChallengeStore(userId: string): ChallengeStore {
  if (typeof window === 'undefined' || !userId) return createEmptyStore();
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    return raw ? normalizeStore(JSON.parse(raw) as Partial<ChallengeStore>) : createEmptyStore();
  } catch {
    return createEmptyStore();
  }
}

export function saveChallengeStore(userId: string, store: ChallengeStore): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(store));
  } catch { /* ignore storage restrictions */ }
  void pushCloudSyncBlob(userId, 'challenge-sprints', store);
}

export async function syncChallengeStore(userId: string): Promise<ChallengeStore> {
  const local = loadChallengeStore(userId);
  if (isCloudSyncDirty(userId, 'challenge-sprints')) {
    void pushCloudSyncBlob(userId, 'challenge-sprints', local);
    return local;
  }
  const remote = await pullCloudSyncBlob<ChallengeStore>(userId, 'challenge-sprints');
  const latest = loadChallengeStore(userId);
  if (!remote?.data || typeof remote.data !== 'object') {
    if (latest.sprints.length > 0) void pushCloudSyncBlob(userId, 'challenge-sprints', latest);
    return latest;
  }
  const r = normalizeStore(remote.data);
  const byId = new Map<string, ChallengeSprint>();
  for (const s of r.sprints) byId.set(s.id, s);
  for (const s of latest.sprints) {
    const prev = byId.get(s.id);
    if (!prev) {
      byId.set(s.id, s);
    } else {
      byId.set(s.id, {
        ...s,
        checkInDates: Array.from(new Set([...prev.checkInDates, ...s.checkInDates])).sort(),
        rewardClaimed: prev.rewardClaimed || s.rewardClaimed,
      });
    }
  }
  const merged: ChallengeStore = {
    sprints: Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(merged));
    } catch { /* ignore */ }
  }
  return merged;
}

export function createChallengeSprint(
  userId: string,
  store: ChallengeStore,
  input: { title: string; durationDays: ChallengeDuration; startDate: string },
): { nextStore: ChallengeStore; sprint: ChallengeSprint } {
  const sprint: ChallengeSprint = {
    id: `chg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title.trim().slice(0, 90),
    durationDays: normalizeDuration(input.durationDays),
    startDate: input.startDate,
    checkInDates: [],
    rewardClaimed: false,
    createdAt: new Date().toISOString(),
  };
  const nextStore: ChallengeStore = { sprints: [sprint, ...store.sprints] };
  saveChallengeStore(userId, nextStore);
  return { nextStore, sprint };
}

export function buildChallengeDaySlots(
  sprint: ChallengeSprint,
  todayKey: string,
): ChallengeDaySlot[] {
  const checkedSet = new Set(sprint.checkInDates);
  const slots: ChallengeDaySlot[] = [];
  for (let i = 0; i < sprint.durationDays; i += 1) {
    const dateKey = shiftDateKey(sprint.startDate, i);
    slots.push({
      dayIndex: i + 1,
      dateKey,
      checked: checkedSet.has(dateKey),
      isToday: dateKey === todayKey,
      isPast: dateKey < todayKey,
      isFuture: dateKey > todayKey,
    });
  }
  return slots;
}

export function computeChallengeProgress(
  sprint: ChallengeSprint,
  todayKey: string,
): ChallengeProgress {
  const endDate = shiftDateKey(sprint.startDate, sprint.durationDays - 1);
  const validDates = new Set(
    sprint.checkInDates.filter((d) => d >= sprint.startDate && d <= endDate),
  );
  const checkedCount = validDates.size;
  const requiredDays = Math.ceil(sprint.durationDays * 0.85);
  const pct = Math.min(100, Math.round((checkedCount / sprint.durationDays) * 100));
  const isCompleted = checkedCount >= requiredDays;
  const isTodayChecked = validDates.has(todayKey);
  const isActiveRange = todayKey >= sprint.startDate && todayKey <= endDate;
  const rewardCoins = sprint.durationDays * 5;
  return {
    checkedCount,
    requiredDays,
    durationDays: sprint.durationDays,
    pct,
    isCompleted,
    isTodayChecked,
    isActiveRange,
    endDate,
    rewardCoins,
  };
}

export function checkInChallengeToday(
  userId: string,
  store: ChallengeStore,
  sprintId: string,
  todayKey: string,
): {
  ok: boolean;
  error?: string;
  nextStore: ChallengeStore;
  justCompleted: boolean;
  rewardCoinsAwarded: number;
} {
  const target = store.sprints.find((s) => s.id === sprintId);
  if (!target) {
    return { ok: false, error: 'Không tìm thấy chiến dịch.', nextStore: store, justCompleted: false, rewardCoinsAwarded: 0 };
  }
  const before = computeChallengeProgress(target, todayKey);
  if (!before.isActiveRange) {
    return { ok: false, error: 'Ngày hôm nay nằm ngoài khung thời gian của chiến dịch.', nextStore: store, justCompleted: false, rewardCoinsAwarded: 0 };
  }
  if (before.isTodayChecked) {
    return { ok: false, error: 'Hôm nay bạn đã điểm danh chiến dịch này rồi.', nextStore: store, justCompleted: false, rewardCoinsAwarded: 0 };
  }

  const updatedCandidate: ChallengeSprint = {
    ...target,
    checkInDates: Array.from(new Set([...target.checkInDates, todayKey])).sort(),
  };
  const after = computeChallengeProgress(updatedCandidate, todayKey);
  let justCompleted = false;
  let rewardCoinsAwarded = 0;

  if (after.isCompleted && !updatedCandidate.rewardClaimed) {
    updatedCandidate.rewardClaimed = true;
    justCompleted = true;
    rewardCoinsAwarded = after.rewardCoins;
  }

  const nextStore: ChallengeStore = {
    sprints: store.sprints.map((s) => (s.id === sprintId ? updatedCandidate : s)),
  };
  saveChallengeStore(userId, nextStore);
  if (rewardCoinsAwarded > 0) {
    awardLifeRpgBonusCoins(userId, rewardCoinsAwarded);
  }
  return { ok: true, nextStore, justCompleted, rewardCoinsAwarded };
}

export function deleteChallengeSprint(
  userId: string,
  store: ChallengeStore,
  sprintId: string,
): ChallengeStore {
  const nextStore: ChallengeStore = {
    sprints: store.sprints.filter((s) => s.id !== sprintId),
  };
  saveChallengeStore(userId, nextStore);
  return nextStore;
}
