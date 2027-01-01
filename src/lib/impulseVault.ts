import { isCloudSyncDirty, pullCloudSyncBlob, pushCloudSyncBlob } from './cloudSyncStore';
import { awardLifeRpgBonusCoins } from './lifeRpg';

export const IMPULSE_SKIP_REWARD_COINS = 25;

export type ImpulseCooldownHours = 24 | 72;
export type ImpulseItemStatus = 'cooling' | 'skipped' | 'purchased';

export interface ImpulseItem {
  id: string;
  title: string;
  price: number;
  reason?: string;
  cooldownHours: ImpulseCooldownHours;
  createdAt: string;
  unlockAt: string;
  status: ImpulseItemStatus;
  resolvedAt?: string;
}

export interface ImpulseVaultStore {
  items: ImpulseItem[];
}

export interface ImpulseCooldownStatus {
  isLocked: boolean;
  remainingMs: number;
  remainingLabel: string;
}

export interface ImpulseSafeSpendImpact {
  daysEquivalent: number | null;
  label: string;
}

export interface ImpulseVaultSummary {
  coolingCount: number;
  skippedCount: number;
  purchasedCount: number;
  totalSavedAmount: number;
  totalCoolingAmount: number;
}

const STORAGE_PREFIX = 'novalife-impulse-vault:v1:';
const VALID_STATUS = new Set<ImpulseItemStatus>(['cooling', 'skipped', 'purchased']);

function createEmptyStore(): ImpulseVaultStore {
  return { items: [] };
}

function normalizeStore(raw: Partial<ImpulseVaultStore> | null | undefined): ImpulseVaultStore {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return createEmptyStore();
  const items: ImpulseItem[] = raw.items
    .filter((i): i is ImpulseItem => Boolean(i && typeof i.id === 'string' && typeof i.title === 'string'))
    .map((i) => ({
      id: i.id,
      title: i.title.trim().slice(0, 100),
      price: Math.max(0, Math.round(Number(i.price) || 0)),
      reason: typeof i.reason === 'string' ? i.reason.trim().slice(0, 140) : undefined,
      cooldownHours: i.cooldownHours === 72 ? 72 : 24,
      createdAt: typeof i.createdAt === 'string' ? i.createdAt : new Date().toISOString(),
      unlockAt: typeof i.unlockAt === 'string' ? i.unlockAt : new Date().toISOString(),
      status: VALID_STATUS.has(i.status) ? i.status : 'cooling',
      resolvedAt: typeof i.resolvedAt === 'string' ? i.resolvedAt : undefined,
    }));
  return { items };
}

export function loadImpulseVaultStore(userId: string): ImpulseVaultStore {
  if (typeof window === 'undefined' || !userId) return createEmptyStore();
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    return raw ? normalizeStore(JSON.parse(raw) as Partial<ImpulseVaultStore>) : createEmptyStore();
  } catch {
    return createEmptyStore();
  }
}

export function saveImpulseVaultStore(userId: string, store: ImpulseVaultStore): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(store));
  } catch { /* ignore storage restrictions */ }
  void pushCloudSyncBlob(userId, 'impulse-vault', store);
}

export async function syncImpulseVaultStore(userId: string): Promise<ImpulseVaultStore> {
  const local = loadImpulseVaultStore(userId);
  if (isCloudSyncDirty(userId, 'impulse-vault')) {
    void pushCloudSyncBlob(userId, 'impulse-vault', local);
    return local;
  }
  const remote = await pullCloudSyncBlob<ImpulseVaultStore>(userId, 'impulse-vault');
  const latest = loadImpulseVaultStore(userId);
  if (!remote?.data || typeof remote.data !== 'object') {
    if (latest.items.length > 0) void pushCloudSyncBlob(userId, 'impulse-vault', latest);
    return latest;
  }
  const r = normalizeStore(remote.data);
  const byId = new Map<string, ImpulseItem>();
  for (const item of r.items) byId.set(item.id, item);
  for (const item of latest.items) {
    const prev = byId.get(item.id);
    if (!prev || item.status !== 'cooling' || prev.status === 'cooling') {
      byId.set(item.id, item);
    }
  }
  const merged: ImpulseVaultStore = {
    items: Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(merged));
    } catch { /* ignore */ }
  }
  return merged;
}

export function addImpulseItem(
  userId: string,
  store: ImpulseVaultStore,
  input: { title: string; price: number; reason?: string; cooldownHours: ImpulseCooldownHours },
  nowMs = Date.now(),
): { nextStore: ImpulseVaultStore; item: ImpulseItem } {
  const cleanTitle = input.title.trim().slice(0, 100);
  const price = Math.max(0, Math.round(Number(input.price) || 0));
  const cooldownHours: ImpulseCooldownHours = input.cooldownHours === 72 ? 72 : 24;
  const createdAt = new Date(nowMs).toISOString();
  const unlockAt = new Date(nowMs + cooldownHours * 3_600_000).toISOString();
  const item: ImpulseItem = {
    id: `imp-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    price,
    reason: input.reason?.trim().slice(0, 140) || undefined,
    cooldownHours,
    createdAt,
    unlockAt,
    status: 'cooling',
  };
  const nextStore: ImpulseVaultStore = { items: [item, ...store.items] };
  saveImpulseVaultStore(userId, nextStore);
  return { nextStore, item };
}

export function getImpulseCooldownStatus(
  item: ImpulseItem,
  nowMs = Date.now(),
): ImpulseCooldownStatus {
  const unlockMs = Date.parse(item.unlockAt);
  const remainingMs = Number.isFinite(unlockMs) ? Math.max(0, unlockMs - nowMs) : 0;
  const isLocked = item.status === 'cooling' && remainingMs > 0;
  if (!isLocked) {
    return { isLocked: false, remainingMs: 0, remainingLabel: 'Đã mở khóa' };
  }
  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const remainingLabel = hours > 0 ? `Còn ${hours}g ${minutes}p` : `Còn ${minutes} phút`;
  return { isLocked: true, remainingMs, remainingLabel };
}

export function computeImpulseSafeSpendImpact(
  price: number,
  safePerDay: number,
): ImpulseSafeSpendImpact {
  const safePrice = Math.max(0, Number(price) || 0);
  const safeDaily = Math.max(0, Number(safePerDay) || 0);
  if (safePrice <= 0 || safeDaily <= 0) {
    return { daysEquivalent: null, label: 'Chưa có hạn mức chi tiêu an toàn/ngày' };
  }
  const daysEquivalent = Number((safePrice / safeDaily).toFixed(1));
  return {
    daysEquivalent,
    label: `Tốn khoảng ${daysEquivalent} ngày chi tiêu an toàn`,
  };
}

export function skipImpulseItem(
  userId: string,
  store: ImpulseVaultStore,
  itemId: string,
  nowMs = Date.now(),
): { ok: boolean; error?: string; nextStore: ImpulseVaultStore; savedAmount: number } {
  const target = store.items.find((i) => i.id === itemId);
  if (!target) return { ok: false, error: 'Không tìm thấy món đồ.', nextStore: store, savedAmount: 0 };
  if (target.status !== 'cooling') {
    return { ok: false, error: 'Món đồ này đã được xử lý trước đó.', nextStore: store, savedAmount: 0 };
  }
  const resolvedAt = new Date(nowMs).toISOString();
  const nextStore: ImpulseVaultStore = {
    items: store.items.map((i) => (i.id === itemId ? { ...i, status: 'skipped', resolvedAt } : i)),
  };
  saveImpulseVaultStore(userId, nextStore);
  awardLifeRpgBonusCoins(userId, IMPULSE_SKIP_REWARD_COINS);
  return { ok: true, nextStore, savedAmount: target.price };
}

export function markImpulseItemPurchased(
  userId: string,
  store: ImpulseVaultStore,
  itemId: string,
  nowMs = Date.now(),
): { ok: boolean; error?: string; nextStore: ImpulseVaultStore } {
  const target = store.items.find((i) => i.id === itemId);
  if (!target) return { ok: false, error: 'Không tìm thấy món đồ.', nextStore: store };
  if (target.status !== 'cooling') {
    return { ok: false, error: 'Món đồ này đã được xử lý trước đó.', nextStore: store };
  }
  const status = getImpulseCooldownStatus(target, nowMs);
  if (status.isLocked) {
    return {
      ok: false,
      error: `Món đồ vẫn đang bị khóa hạ nhiệt (${status.remainingLabel}). Hãy chờ hết thời gian trước khi mua.`,
      nextStore: store,
    };
  }
  const resolvedAt = new Date(nowMs).toISOString();
  const nextStore: ImpulseVaultStore = {
    items: store.items.map((i) => (i.id === itemId ? { ...i, status: 'purchased', resolvedAt } : i)),
  };
  saveImpulseVaultStore(userId, nextStore);
  return { ok: true, nextStore };
}

export function deleteImpulseItem(
  userId: string,
  store: ImpulseVaultStore,
  itemId: string,
): ImpulseVaultStore {
  const nextStore: ImpulseVaultStore = {
    items: store.items.filter((i) => i.id !== itemId),
  };
  saveImpulseVaultStore(userId, nextStore);
  return nextStore;
}

export function summarizeImpulseVault(store: ImpulseVaultStore): ImpulseVaultSummary {
  let coolingCount = 0;
  let skippedCount = 0;
  let purchasedCount = 0;
  let totalSavedAmount = 0;
  let totalCoolingAmount = 0;
  for (const item of store.items) {
    if (item.status === 'cooling') {
      coolingCount += 1;
      totalCoolingAmount += item.price;
    } else if (item.status === 'skipped') {
      skippedCount += 1;
      totalSavedAmount += item.price;
    } else if (item.status === 'purchased') {
      purchasedCount += 1;
    }
  }
  return { coolingCount, skippedCount, purchasedCount, totalSavedAmount, totalCoolingAmount };
}
