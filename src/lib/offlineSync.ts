import type { GoalTier } from './calendar';
import type { GoalRecord, GoalStatus, HabitRecord, NoteType, TransactionKind, WalletType } from './domainTypes';
import type { StorageLike } from './offlineCache';
import type { FocusMode, FocusSessionRecord, ScheduledPlacement, TaskCategory, TaskRecord, UserSettings } from './types';

export interface OfflineCreateTaskPayload {
  userId: string;
  input: {
    title: string; description?: string; category: TaskCategory; priority: 1 | 2 | 3 | 4;
    estimated_minutes: number; scheduled_date: string | null; start_time_hm?: string; goal_id?: string | null;
  };
}

export interface OfflineCreateTransactionPayload {
  userId: string;
  input: { wallet_id: string; category_id: string | null; kind: TransactionKind; amount: number; note: string; occurred_at: string };
}

export interface OfflineFocusSavePayload {
  userId: string; taskId: string; sessionId?: string; mode: FocusMode; plannedMinutes: number; actualMinutes: number;
  startedAt: string; endedAt: string; status: 'completed' | 'aborted'; abortReason?: string; markTaskDone?: boolean;
}

export interface OfflineBulkTaskPayload {
  userId: string; dateKeys: string[];
  payload: { title: string; category: TaskCategory; priority: 1 | 2 | 3 | 4; estimatedMinutes: number; startTimeHm?: string };
}

export interface OfflineBulkEditPayload {
  taskIds: string[]; goalIds: string[]; status?: 'done' | 'active';
  priority?: 1 | 2 | 3 | 4; targetDate?: string; titleOverride?: string;
}

export interface OfflineDailyReviewPayload {
  userId: string; reviewDate: string; tasksPlanned: number; tasksCompleted: number; tasksMissed: number;
  focusMinutesTotal: number; habitsCompleted: number; habitsTotal: number; dayExpenseTotal: number;
  disciplinePct: number; streakPreserved: boolean; reflectionNote: string;
}

export type OfflineAction =
  | { type: 'create_task'; payload: OfflineCreateTaskPayload }
  | { type: 'toggle_task_done'; payload: { task: TaskRecord } }
  | { type: 'mark_task_missed'; payload: { task: TaskRecord } }
  | { type: 'carry_over_task'; payload: { task: TaskRecord; nextDateKey: string } }
  | { type: 'delete_task'; payload: { taskId: string } }
  | { type: 'apply_placements'; payload: { placements: ScheduledPlacement[] } }
  | { type: 'create_dated_goal'; payload: { userId: string; title: string; tier: GoalTier; targetDate: string; description: string } }
  | { type: 'toggle_dated_goal'; payload: { goal: GoalRecord } }
  | { type: 'update_goal_title'; payload: { goalId: string; title: string } }
  | { type: 'delete_goal'; payload: { goalId: string } }
  | { type: 'upsert_day_note'; payload: { userId: string; dateKey: string; rawText: string; existingId?: string } }
  | { type: 'bulk_create_tasks'; payload: OfflineBulkTaskPayload }
  | { type: 'bulk_create_goals'; payload: { userId: string; dateKeys: string[]; title: string; tier: GoalTier; description: string } }
  | { type: 'bulk_edit_week'; payload: OfflineBulkEditPayload }
  | { type: 'bulk_delete_week'; payload: { taskIds: string[]; goalIds: string[] } }
  | { type: 'create_habit'; payload: { userId: string; title: string } }
  | { type: 'archive_habit'; payload: { habitId: string } }
  | { type: 'checkin_habit'; payload: { userId: string; habit: HabitRecord; dateKey: string; todayKey: string } }
  | { type: 'create_goal'; payload: { userId: string; title: string; description: string; targetDate: string | null } }
  | { type: 'update_goal_status'; payload: { goalId: string; status: GoalStatus } }
  | { type: 'create_transaction'; payload: OfflineCreateTransactionPayload }
  | {
      type: 'update_transaction';
      payload: {
        transactionId: string;
        patch: { wallet_id: string; category_id: string | null; kind: TransactionKind; amount: number; note: string };
      };
    }
  | {
      type: 'transfer_wallets';
      payload: {
        userId: string;
        fromWalletId: string;
        toWalletId: string;
        amount: number;
        note: string;
        occurredAt: string;
      };
    }
  | { type: 'delete_transaction'; payload: { transactionId: string; userId?: string; transferPrefix?: string } }
  | { type: 'create_wallet'; payload: { userId: string; name: string; walletType: WalletType; initialBalance: number } }
  | { type: 'update_wallet'; payload: { walletId: string; name: string; balance: number; walletType?: WalletType } }
  | { type: 'upsert_budget'; payload: { userId: string; categoryId: string; monthKey: string; limitAmount: number } }
  | { type: 'create_category'; payload: { userId: string; name: string; kind: TransactionKind } }
  | { type: 'seed_categories'; payload: { userId: string } }
  | { type: 'create_note'; payload: { userId: string; title: string; content: string; noteType: NoteType; rawTags: string } }
  | {
      type: 'update_note';
      payload: { userId: string; noteId: string; title: string; content: string; noteType: NoteType; tags: string[] };
    }
  | { type: 'delete_note'; payload: { noteId: string } }
  | { type: 'save_offline_focus'; payload: OfflineFocusSavePayload }
  | { type: 'save_daily_review'; payload: OfflineDailyReviewPayload }
  | { type: 'save_settings'; payload: UserSettings };

export interface OfflineQueueItem {
  id: string; createdAt: string; label: string; action: OfflineAction; attempts: number; lastError?: string;
}

export interface FlushQueueResult {
  synced: number; remaining: number; failed: number; stoppedOffline: boolean;
}

export interface LocalOfflineFocusSession extends FocusSessionRecord {
  task_title: string;
}

const QUEUE_KEY_PREFIX = 'novalife-offline-queue:v1:';
const LOCAL_FOCUS_PREFIX = 'novalife-offline-focus:v1:';
export const OFFLINE_QUEUE_EVENT = 'novalife-offline-queue-changed';

function getStorage(override?: StorageLike): StorageLike | null {
  if (override) return override;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

let fallbackIdCounter = 0;

function makeQueueId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `offline-${crypto.randomUUID()}`;
  }
  fallbackIdCounter += 1;
  return `offline-${Date.now()}-${fallbackIdCounter}`;
}

function notifyQueueChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT));
  }
}

export function isNavigatorOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export function isLikelyOfflineError(error: unknown): boolean {
  if (!isNavigatorOnline()) return true;
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message: unknown }).message)
        : String(error ?? '');
  return /failed to fetch|networkerror|load failed|fetch failed|network request failed|err_internet_disconnected|offline|timeout/i.test(
    msg,
  );
}

export function getOfflineQueueKey(userId: string): string {
  return `${QUEUE_KEY_PREFIX}${userId}`;
}

export function listOfflineQueue(
  userId: string,
  storageOverride?: StorageLike,
): OfflineQueueItem[] {
  const storage = getStorage(storageOverride);
  if (!storage || !userId) return [];
  try {
    const raw = storage.getItem(getOfflineQueueKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(
  userId: string,
  items: OfflineQueueItem[],
  storageOverride?: StorageLike,
): void {
  const storage = getStorage(storageOverride);
  if (!storage || !userId) return;
  try {
    if (items.length === 0) {
      storage.removeItem(getOfflineQueueKey(userId));
    } else {
      storage.setItem(getOfflineQueueKey(userId), JSON.stringify(items));
    }
    notifyQueueChanged();
  } catch {
    // Ignore storage quota issues
  }
}

export function enqueueOfflineAction(
  userId: string,
  action: OfflineAction,
  label: string,
  storageOverride?: StorageLike,
): OfflineQueueItem {
  const item: OfflineQueueItem = {
    id: makeQueueId(),
    createdAt: new Date().toISOString(),
    label,
    action,
    attempts: 0,
  };
  const current = listOfflineQueue(userId, storageOverride);
  writeOfflineQueue(userId, [...current, item], storageOverride);
  return item;
}

export function removeOfflineQueueItem(
  userId: string,
  itemId: string,
  storageOverride?: StorageLike,
): void {
  const current = listOfflineQueue(userId, storageOverride);
  writeOfflineQueue(
    userId,
    current.filter((item) => item.id !== itemId),
    storageOverride,
  );
}

/**
 * Patch a still-pending queued action in place (e.g. editing a record that was created offline
 * and has not reached the server yet). Returns true when the queued item was found.
 */
export function updateQueuedOfflineAction(
  userId: string,
  itemId: string,
  updater: (action: OfflineAction) => OfflineAction,
  storageOverride?: StorageLike,
): boolean {
  const current = listOfflineQueue(userId, storageOverride);
  let found = false;
  const next = current.map((item) => {
    if (item.id !== itemId) return item;
    found = true;
    return { ...item, action: updater(item.action) };
  });
  if (found) writeOfflineQueue(userId, next, storageOverride);
  return found;
}

function applyOfflineIdMap(item: OfflineQueueItem, idMap: Map<string, string>): OfflineQueueItem {
  if (idMap.size === 0) return item;
  let serialized = JSON.stringify(item.action);
  let changed = false;
  for (const [offlineId, realId] of idMap) {
    if (serialized.includes(offlineId)) {
      serialized = serialized.split(offlineId).join(realId);
      changed = true;
    }
  }
  return changed ? { ...item, action: JSON.parse(serialized) as OfflineAction } : item;
}

export function clearOfflineQueue(userId?: string, storageOverride?: StorageLike): void {
  const storage = getStorage(storageOverride);
  if (!storage) return;
  try {
    if (userId) {
      storage.removeItem(getOfflineQueueKey(userId));
      storage.removeItem(`${LOCAL_FOCUS_PREFIX}${userId}`);
      notifyQueueChanged();
      return;
    }
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      const toRemove: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k && (k.startsWith(QUEUE_KEY_PREFIX) || k.startsWith(LOCAL_FOCUS_PREFIX))) {
          toRemove.push(k);
        }
      }
      for (const k of toRemove) storage.removeItem(k);
      notifyQueueChanged();
    }
  } catch {
    // Ignore restricted storage errors
  }
}

export async function flushOfflineQueue(
  userId: string,
  executor: (item: OfflineQueueItem) => Promise<void | string>,
  storageOverride?: StorageLike,
): Promise<FlushQueueResult> {
  const items = listOfflineQueue(userId, storageOverride);
  if (items.length === 0) {
    return { synced: 0, remaining: 0, failed: 0, stoppedOffline: false };
  }

  const snapshotIds = new Set(items.map((item) => item.id));
  // Maps optimistic offline-* IDs (created records) to real server IDs so dependent
  // actions queued later (e.g. a transaction on a wallet created offline) still sync.
  const idMap = new Map<string, string>();
  let synced = 0;
  let failed = 0;
  let stoppedOffline = false;
  const remaining: OfflineQueueItem[] = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = applyOfflineIdMap(items[i], idMap);
    if (stoppedOffline) {
      remaining.push(item);
      continue;
    }
    try {
      const createdId = await executor(item);
      if (typeof createdId === 'string' && createdId) idMap.set(item.id, createdId);
      synced += 1;
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        stoppedOffline = true;
        remaining.push(item);
      } else {
        failed += 1;
        remaining.push({
          ...item,
          attempts: item.attempts + 1,
          lastError: err instanceof Error ? err.message : 'Lỗi đồng bộ mục này.',
        });
      }
    }
  }

  // Merge any newly enqueued actions that arrived while async flush was running
  const latest = listOfflineQueue(userId, storageOverride);
  const newlyAdded = latest
    .filter((item) => !snapshotIds.has(item.id))
    .map((item) => applyOfflineIdMap(item, idMap));
  const mergedRemaining = [...remaining, ...newlyAdded];

  writeOfflineQueue(userId, mergedRemaining, storageOverride);
  return { synced, remaining: mergedRemaining.length, failed, stoppedOffline };
}

export function getLocalOfflineFocusSession(userId: string, storageOverride?: StorageLike): LocalOfflineFocusSession | null {
  const storage = getStorage(storageOverride);
  if (!storage || !userId) return null;
  try {
    const raw = storage.getItem(`${LOCAL_FOCUS_PREFIX}${userId}`);
    return raw ? (JSON.parse(raw) as LocalOfflineFocusSession) : null;
  } catch {
    return null;
  }
}

export function setLocalOfflineFocusSession(userId: string, session: LocalOfflineFocusSession | null, storageOverride?: StorageLike): void {
  const storage = getStorage(storageOverride);
  if (!storage || !userId) return;
  try {
    if (!session) storage.removeItem(`${LOCAL_FOCUS_PREFIX}${userId}`);
    else storage.setItem(`${LOCAL_FOCUS_PREFIX}${userId}`, JSON.stringify(session));
    notifyQueueChanged();
  } catch {
    // Ignore storage errors
  }
}
