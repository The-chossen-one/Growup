import { isCloudSyncDirty, pullCloudSyncBlob, pushCloudSyncBlob } from './cloudSyncStore';
import type { HabitRecord, TransactionRecord } from './domainTypes';
import type { EnergyLogEntry } from './energyAndBackup';
import { isTransferTransaction } from './finance';
import { getIsoWeekdayFromDateKey, grantBonusStreakFreeze, type HabitScheduleStore } from './habitSchedules';
import { shiftDateKey } from './schedule';
import type { TaskRecord } from './types';

export const SHIELD_COST_COINS = 150, BOSS_VICTORY_BONUS_COINS = 100, BOSS_MAX_HP = 500;
export const LIFE_RPG_CHANGE_EVENT = 'novalife-life-rpg-changed';
export type RpgRank = 'E' | 'D' | 'C' | 'B' | 'A' | 'S';
export interface RpgStats { str: number; int: number; dis: number; wlh: number; vit: number }
export interface RpgRewardItem { id: string; title: string; costCoins: number; redeemedCount: number }
export interface LifeRpgStore {
  collapsed: boolean; customBossNamesByWeek: Record<string, string>;
  coinsSpent: number; bonusCoinsEarned: number; claimedBossWeeks: string[];
  rewards: RpgRewardItem[]; shieldRedemptions: number;
}
export interface WeeklyBossStatus {
  weekKey: string; weekEndKey: string; name: string; maxHp: number;
  remainingHp: number; damageDealt: number; healedPenalty: number; defeated: boolean; rewardClaimed: boolean;
}
export interface LifeRpgSnapshot {
  level: number; rank: RpgRank; title: string; totalXp: number;
  xpInLevel: number; xpForNextLevel: number; levelProgressPct: number;
  stats: RpgStats; totalEarnedCoins: number; availableCoins: number; boss: WeeklyBossStatus;
}
export interface LifeRpgInputs {
  tasks: Pick<TaskRecord, 'category' | 'priority' | 'status' | 'actual_focus_minutes' | 'scheduled_date'>[];
  habits: Pick<HabitRecord, 'current_streak' | 'best_streak'>[];
  weekHabitCompletedCount: number;
  transactions: Pick<TransactionRecord, 'kind' | 'amount' | 'occurred_at' | 'note'>[];
  savingsJarsTotal: number;
  energyLogs: Pick<EnergyLogEntry, 'dateKey' | 'level' | 'sleepHours'>[];
  todayKey: string; store: LifeRpgStore; workoutSessionsCount?: number; workoutPrCount?: number;
}

export const DEFAULT_RPG_REWARDS: RpgRewardItem[] = [
  { id: 'rw-coffee', title: '1 buổi Cafe hoặc Trà sữa thư giãn', costCoins: 120, redeemedCount: 0 },
  { id: 'rw-movie', title: 'Xem 1 bộ phim tối không áy náy', costCoins: 200, redeemedCount: 0 },
  { id: 'rw-gear', title: 'Tự thưởng 1 cuốn sách hoặc món đồ yêu thích', costCoins: 500, redeemedCount: 0 },
];
const DEFAULT_BOSS_NAMES = [
  'Chúa Tể Trì Hoãn', 'Bóng Ma Xao Nhãng', 'Quái Thú Chi Tiêu Cảm Tính', 'Kẻ Đánh Cắp Giờ Ngủ',
];
const STORAGE_PREFIX = 'novalife-life-rpg:v1:';

function createDefaultStore(): LifeRpgStore {
  return {
    collapsed: false, customBossNamesByWeek: {}, coinsSpent: 0, bonusCoinsEarned: 0,
    claimedBossWeeks: [], rewards: DEFAULT_RPG_REWARDS.map((r) => ({ ...r })), shieldRedemptions: 0,
  };
}
const clampStat = (val: number) => Math.max(10, Math.min(100, Math.round(val)));

export function getWeekBoundsFromDateKey(dateKey: string): { weekKey: string; weekEndKey: string } {
  const weekKey = shiftDateKey(dateKey, -(getIsoWeekdayFromDateKey(dateKey) - 1));
  return { weekKey, weekEndKey: shiftDateKey(weekKey, 6) };
}

function getDefaultBossName(weekKey: string): string {
  let hash = 0;
  for (let i = 0; i < weekKey.length; i += 1) hash = (hash * 31 + weekKey.charCodeAt(i)) >>> 0;
  return DEFAULT_BOSS_NAMES[hash % DEFAULT_BOSS_NAMES.length];
}

function resolveRankAndTitle(level: number): { rank: RpgRank; title: string } {
  if (level >= 22) return { rank: 'S', title: 'Quân Vương Tự Chủ' };
  if (level >= 15) return { rank: 'A', title: 'Bậc Thầy Điều Hành' };
  if (level >= 10) return { rank: 'B', title: 'Thợ Săn Mục Tiêu' };
  if (level >= 6) return { rank: 'C', title: 'Kỵ Sĩ Tập Trung' };
  if (level >= 3) return { rank: 'D', title: 'Chiến Binh Kỷ Luật' };
  return { rank: 'E', title: 'Tân Binh Thức Tỉnh' };
}

export function computeLifeRpgSnapshot(input: LifeRpgInputs): LifeRpgSnapshot {
  const { weekKey, weekEndKey } = getWeekBoundsFromDateKey(input.todayKey);
  let doneP1 = 0, doneP2 = 0, doneP34 = 0, doneHealth = 0, doneStudyWork = 0, doneFinance = 0;
  let missedTasks = 0, totalFocusMinutes = 0, weekTaskDmg = 0, weekFocusMin = 0, weekMissed = 0;
  for (const t of input.tasks) {
    const focusMin = Math.max(0, Number(t.actual_focus_minutes) || 0);
    totalFocusMinutes += focusMin;
    const inWeek = Boolean(t.scheduled_date && t.scheduled_date >= weekKey && t.scheduled_date <= weekEndKey);
    if (inWeek) weekFocusMin += focusMin;
    if (t.status === 'done') {
      if (t.priority === 1) doneP1 += 1; else if (t.priority === 2) doneP2 += 1; else doneP34 += 1;
      if (t.category === 'health') doneHealth += 1; else if (t.category === 'study' || t.category === 'work') doneStudyWork += 1; else if (t.category === 'finance') doneFinance += 1;
      if (inWeek) weekTaskDmg += t.priority === 1 ? 40 : t.priority === 2 ? 25 : 15;
    } else if (t.status === 'missed') { missedTasks += 1; if (inWeek) weekMissed += 1; }
  }

  let totalActiveStreak = 0, maxHabitStreak = 0;
  for (const h of input.habits) {
    const s = Math.max(0, Number(h.current_streak) || 0);
    totalActiveStreak += s;
    if (s > maxHabitStreak) maxHabitStreak = s;
  }

  let income = 0, expense = 0;
  for (const tx of input.transactions) {
    if (isTransferTransaction(tx)) continue;
    const amt = Math.max(0, Number(tx.amount) || 0);
    if (tx.kind === 'income') income += amt;
    else expense += amt;
  }

  let sleep7hDays = 0, goodEnergyDays = 0;
  for (const log of input.energyLogs) {
    if (typeof log.sleepHours === 'number' && log.sleepHours >= 7) sleep7hDays += 1;
    if (log.level === 'high' || log.level === 'ok') goodEnergyDays += 1;
  }

  const positiveCashflow = income > expense && income > 0;
  const savingsBonus = positiveCashflow ? Math.min(45, Math.round(((income - expense) / income) * 70)) : 0;
  const jarsBonus = input.savingsJarsTotal > 0 ? Math.min(25, Math.round(Math.log10(Math.max(10_000, input.savingsJarsTotal)) * 4)) : 0;

  const workouts = Math.max(0, Math.floor(input.workoutSessionsCount ?? 0));
  const prs = Math.max(0, Math.floor(input.workoutPrCount ?? 0));
  const stats: RpgStats = {
    str: clampStat(15 + doneHealth * 6 + maxHabitStreak * 2.5 + sleep7hDays * 4 + workouts * 5 + prs * 8),
    int: clampStat(15 + totalFocusMinutes / 10 + doneStudyWork * 3.5),
    dis: clampStat(15 + doneP1 * 7 + doneP2 * 3 + totalActiveStreak * 1.5 - missedTasks * 4),
    wlh: clampStat(20 + savingsBonus + jarsBonus + doneFinance * 4),
    vit: clampStat(20 + input.energyLogs.length * 4 + goodEnergyDays * 4 + sleep7hDays * 4),
  };

  const weekHabits = Math.max(0, Math.floor(input.weekHabitCompletedCount));
  const totalXp =
    doneP1 * 40 + doneP2 * 25 + doneP34 * 15 + Math.floor(totalFocusMinutes * 1.2) +
    totalActiveStreak * 15 + weekHabits * 20 + (positiveCashflow ? 120 : 0) +
    input.energyLogs.length * 15 + input.store.claimedBossWeeks.length * 150 + workouts * 35 + prs * 50;

  const xpForNextLevel = 200;
  const level = Math.max(1, Math.floor(totalXp / xpForNextLevel) + 1);
  const xpInLevel = totalXp % xpForNextLevel;
  const { rank, title } = resolveRankAndTitle(level);

  const damageDealt = weekTaskDmg + Math.round(weekFocusMin) + weekHabits * 20 + (positiveCashflow ? 30 : 0) + Math.min(120, workouts * 20);
  const healedPenalty = weekMissed * 20;
  const remainingHp = Math.max(0, BOSS_MAX_HP - Math.max(0, damageDealt - healedPenalty));
  const bossName = input.store.customBossNamesByWeek[weekKey]?.trim() || getDefaultBossName(weekKey);
  const totalEarnedCoins = Math.floor(totalXp / 5) + Math.max(0, input.store.bonusCoinsEarned);

  return {
    level, rank, title, totalXp, xpInLevel, xpForNextLevel,
    levelProgressPct: Math.round((xpInLevel / xpForNextLevel) * 100),
    stats, totalEarnedCoins,
    availableCoins: Math.max(0, totalEarnedCoins - Math.max(0, input.store.coinsSpent)),
    boss: {
      weekKey, weekEndKey, name: bossName, maxHp: BOSS_MAX_HP, remainingHp, damageDealt,
      healedPenalty, defeated: remainingHp === 0, rewardClaimed: input.store.claimedBossWeeks.includes(weekKey),
    },
  };
}

function normalizeStore(raw: Partial<LifeRpgStore> | null | undefined): LifeRpgStore {
  const base = createDefaultStore();
  if (!raw || typeof raw !== 'object') return base;
  const rewards = Array.isArray(raw.rewards)
    ? raw.rewards
        .filter((r): r is RpgRewardItem => Boolean(r && typeof r.id === 'string' && typeof r.title === 'string'))
        .map((r) => ({
          id: r.id, title: r.title.trim().slice(0, 80),
          costCoins: Math.max(10, Math.min(50_000, Math.round(Number(r.costCoins) || 100))),
          redeemedCount: Math.max(0, Math.floor(Number(r.redeemedCount) || 0)),
        }))
    : base.rewards;
  return {
    collapsed: Boolean(raw.collapsed),
    customBossNamesByWeek: raw.customBossNamesByWeek && typeof raw.customBossNamesByWeek === 'object' ? raw.customBossNamesByWeek : {},
    coinsSpent: Math.max(0, Math.floor(Number(raw.coinsSpent) || 0)),
    bonusCoinsEarned: Math.max(0, Math.floor(Number(raw.bonusCoinsEarned) || 0)),
    claimedBossWeeks: Array.isArray(raw.claimedBossWeeks)
      ? Array.from(new Set(raw.claimedBossWeeks.filter((w): w is string => typeof w === 'string'))) : [],
    rewards,
    shieldRedemptions: Math.max(0, Math.floor(Number(raw.shieldRedemptions) || 0)),
  };
}

export function loadLifeRpgStore(userId: string): LifeRpgStore {
  if (typeof window === 'undefined' || !userId) return createDefaultStore();
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    return raw ? normalizeStore(JSON.parse(raw) as Partial<LifeRpgStore>) : createDefaultStore();
  } catch { return createDefaultStore(); }
}

export function saveLifeRpgStore(userId: string, store: LifeRpgStore): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(store));
    window.dispatchEvent(new CustomEvent(LIFE_RPG_CHANGE_EVENT));
  } catch { /* ignore */ }
  void pushCloudSyncBlob(userId, 'life-rpg', store);
}

export function awardLifeRpgBonusCoins(userId: string, coins: number): LifeRpgStore {
  const safe = Math.max(0, Math.floor(Number(coins) || 0));
  const current = loadLifeRpgStore(userId);
  if (!safe) return current;
  const next: LifeRpgStore = { ...current, bonusCoinsEarned: current.bonusCoinsEarned + safe };
  saveLifeRpgStore(userId, next);
  return next;
}

export async function syncLifeRpgStore(userId: string): Promise<LifeRpgStore> {
  const local = loadLifeRpgStore(userId);
  if (isCloudSyncDirty(userId, 'life-rpg')) {
    void pushCloudSyncBlob(userId, 'life-rpg', local);
    return local;
  }
  const remote = await pullCloudSyncBlob<LifeRpgStore>(userId, 'life-rpg');
  const latest = loadLifeRpgStore(userId);
  if (!remote?.data || typeof remote.data !== 'object') {
    if (latest.coinsSpent > 0 || latest.claimedBossWeeks.length > 0 || Object.keys(latest.customBossNamesByWeek).length > 0) {
      void pushCloudSyncBlob(userId, 'life-rpg', latest);
    }
    return latest;
  }
  const r = normalizeStore(remote.data);
  const merged: LifeRpgStore = {
    collapsed: latest.collapsed,
    customBossNamesByWeek: { ...r.customBossNamesByWeek, ...latest.customBossNamesByWeek },
    coinsSpent: Math.max(r.coinsSpent, latest.coinsSpent),
    bonusCoinsEarned: Math.max(r.bonusCoinsEarned, latest.bonusCoinsEarned),
    claimedBossWeeks: Array.from(new Set([...r.claimedBossWeeks, ...latest.claimedBossWeeks])),
    rewards: latest.rewards.length > 0 ? latest.rewards : r.rewards,
    shieldRedemptions: Math.max(r.shieldRedemptions, latest.shieldRedemptions),
  };
  if (typeof window !== 'undefined') {
    try { window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(merged)); } catch { /* ignore */ }
  }
  return merged;
}

export function setCustomBossName(userId: string, store: LifeRpgStore, weekKey: string, name: string): LifeRpgStore {
  const clean = name.trim().slice(0, 60);
  const nextNames = { ...store.customBossNamesByWeek };
  if (clean) nextNames[weekKey] = clean; else delete nextNames[weekKey];
  const next: LifeRpgStore = { ...store, customBossNamesByWeek: nextNames };
  saveLifeRpgStore(userId, next);
  return next;
}

export function claimWeeklyBossReward(
  userId: string, store: LifeRpgStore, boss: WeeklyBossStatus,
): { ok: boolean; error?: string; nextStore: LifeRpgStore } {
  if (!boss.defeated) return { ok: false, error: 'Boss tuần vẫn chưa bị hạ gục.', nextStore: store };
  if (store.claimedBossWeeks.includes(boss.weekKey)) return { ok: false, error: 'Bạn đã nhận thưởng hạ Boss tuần này rồi.', nextStore: store };
  const nextStore: LifeRpgStore = { ...store, bonusCoinsEarned: store.bonusCoinsEarned + BOSS_VICTORY_BONUS_COINS, claimedBossWeeks: [...store.claimedBossWeeks, boss.weekKey] };
  saveLifeRpgStore(userId, nextStore);
  return { ok: true, nextStore };
}

export function redeemRpgReward(userId: string, store: LifeRpgStore, rewardId: string, availableCoins: number): { ok: boolean; error?: string; nextStore: LifeRpgStore } {
  const target = store.rewards.find((r) => r.id === rewardId);
  if (!target) return { ok: false, error: 'Không tìm thấy phần thưởng.', nextStore: store };
  if (availableCoins < target.costCoins) return { ok: false, error: `Cần thêm ${target.costCoins - availableCoins} Xu kỷ luật để đổi mục này.`, nextStore: store };
  const nextStore: LifeRpgStore = { ...store, coinsSpent: store.coinsSpent + target.costCoins, rewards: store.rewards.map((r) => (r.id === rewardId ? { ...r, redeemedCount: r.redeemedCount + 1 } : r)) };
  saveLifeRpgStore(userId, nextStore);
  return { ok: true, nextStore };
}

export function addCustomRpgReward(userId: string, store: LifeRpgStore, title: string, costCoins: number): LifeRpgStore {
  const clean = title.trim().slice(0, 80);
  if (!clean) return store;
  const safeCost = Math.max(10, Math.min(50_000, Math.round(Number(costCoins) || 100)));
  const next: LifeRpgStore = { ...store, rewards: [...store.rewards, { id: `rw-${Date.now().toString(36)}`, title: clean, costCoins: safeCost, redeemedCount: 0 }] };
  saveLifeRpgStore(userId, next);
  return next;
}

export function removeRpgReward(userId: string, store: LifeRpgStore, rewardId: string): LifeRpgStore {
  const next: LifeRpgStore = { ...store, rewards: store.rewards.filter((r) => r.id !== rewardId) };
  saveLifeRpgStore(userId, next);
  return next;
}

export function redeemStreakShieldWithCoins(
  userId: string, rpgStore: LifeRpgStore, habitStore: HabitScheduleStore, monthKey: string, availableCoins: number,
): { ok: boolean; error?: string; nextRpgStore: LifeRpgStore; nextHabitStore: HabitScheduleStore } {
  if (availableCoins < SHIELD_COST_COINS) {
    return { ok: false, error: `Cần ${SHIELD_COST_COINS} Xu để đổi +1 Khiên Giữ Streak (hiện có ${availableCoins} Xu).`, nextRpgStore: rpgStore, nextHabitStore: habitStore };
  }
  const grantRes = grantBonusStreakFreeze(userId, habitStore, monthKey, 1);
  if (!grantRes.ok) return { ok: false, error: grantRes.error, nextRpgStore: rpgStore, nextHabitStore: habitStore };
  const nextRpgStore: LifeRpgStore = { ...rpgStore, coinsSpent: rpgStore.coinsSpent + SHIELD_COST_COINS, shieldRedemptions: rpgStore.shieldRedemptions + 1 };
  saveLifeRpgStore(userId, nextRpgStore);
  return { ok: true, nextRpgStore, nextHabitStore: grantRes.nextStore };
}
