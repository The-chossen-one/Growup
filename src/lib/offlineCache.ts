import type { QueryClient } from '@tanstack/react-query';

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  key?: (index: number) => string | null;
  length?: number;
}

interface PersistedQueryEntry {
  queryKey: readonly unknown[];
  data: unknown;
  dataUpdatedAt: number;
}

interface PersistedCachePayload {
  version: 1;
  savedAt: number;
  entries: PersistedQueryEntry[];
}

const CACHE_KEY_PREFIX = 'novalife-query-cache:v1:';
const OFFLINE_USER_KEY = 'novalife-offline-user:v1';
const LOCAL_SETTINGS_PREFIX = 'novalife-settings:v1:';
const MAX_CACHE_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 160;
const MAX_SERIALIZED_CHARS = 2_000_000;

export interface OfflineUserSnapshot {
  id: string;
  email: string;
}

let activeQueryClient: QueryClient | null = null;

export function setOfflineQueryClient(client: QueryClient): void {
  activeQueryClient = client;
}

export function getOfflineQueryClient(): QueryClient | null {
  return activeQueryClient;
}

export function saveOfflineUserSnapshot(user: OfflineUserSnapshot, storageOverride?: StorageLike): void {
  const storage = getBrowserStorage(storageOverride);
  if (!storage || !user.id) return;
  try {
    storage.setItem(OFFLINE_USER_KEY, JSON.stringify({ id: user.id, email: user.email }));
  } catch {
    // Ignore storage errors
  }
}

export function loadOfflineUserSnapshot(storageOverride?: StorageLike): OfflineUserSnapshot | null {
  const storage = getBrowserStorage(storageOverride);
  if (!storage) return null;
  try {
    const raw = storage.getItem(OFFLINE_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineUserSnapshot>;
    if (typeof parsed.id === 'string' && parsed.id.length > 0) {
      return { id: parsed.id, email: typeof parsed.email === 'string' ? parsed.email : '' };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearOfflineUserSnapshot(storageOverride?: StorageLike): void {
  const storage = getBrowserStorage(storageOverride);
  if (!storage) return;
  try {
    storage.removeItem(OFFLINE_USER_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function saveLocalSettings<T>(userId: string, value: T, storageOverride?: StorageLike): void {
  const storage = getBrowserStorage(storageOverride);
  if (!storage || !userId) return;
  try {
    storage.setItem(`${LOCAL_SETTINGS_PREFIX}${userId}`, JSON.stringify(value));
  } catch {
    // Ignore storage errors
  }
}

export function loadLocalSettings<T>(userId: string, storageOverride?: StorageLike): T | null {
  const storage = getBrowserStorage(storageOverride);
  if (!storage || !userId) return null;
  try {
    const raw = storage.getItem(`${LOCAL_SETTINGS_PREFIX}${userId}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function patchOfflineQueries<T>(
  queryKeyPrefix: readonly unknown[],
  updater: (old: T) => T,
): void {
  if (!activeQueryClient) return;
  activeQueryClient.setQueriesData<T>({ queryKey: queryKeyPrefix }, (old) =>
    old === undefined ? old : updater(old),
  );
}

export function getCachedOfflineQuery<T>(
  queryKeyPrefix: readonly unknown[],
  fallback: T,
): T {
  if (!activeQueryClient) return fallback;
  const entries = activeQueryClient.getQueriesData<T>({ queryKey: queryKeyPrefix });
  for (const [, data] of entries) {
    if (data !== undefined) return data;
  }
  return fallback;
}

function getBrowserStorage(override?: StorageLike): StorageLike | null {
  if (override) return override;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getQueryCacheKey(userId: string): string {
  return `${CACHE_KEY_PREFIX}${userId}`;
}

export function hydrateQueryCache(
  queryClient: QueryClient,
  userId: string,
  storageOverride?: StorageLike,
): number {
  const storage = getBrowserStorage(storageOverride);
  if (!storage || !userId) return 0;

  try {
    const raw = storage.getItem(getQueryCacheKey(userId));
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as Partial<PersistedCachePayload>;
    if (
      parsed.version !== 1 ||
      typeof parsed.savedAt !== 'number' ||
      !Array.isArray(parsed.entries)
    ) {
      return 0;
    }
    if (Date.now() - parsed.savedAt > MAX_CACHE_AGE_MS) {
      storage.removeItem(getQueryCacheKey(userId));
      return 0;
    }

    let hydrated = 0;
    for (const entry of parsed.entries) {
      if (!entry || !Array.isArray(entry.queryKey) || entry.data === undefined) continue;
      const existing = queryClient.getQueryState(entry.queryKey);
      if (existing && existing.dataUpdatedAt > (entry.dataUpdatedAt || 0)) {
        continue;
      }
      queryClient.setQueryData(entry.queryKey, entry.data, {
        updatedAt: typeof entry.dataUpdatedAt === 'number' ? entry.dataUpdatedAt : parsed.savedAt,
      });
      hydrated += 1;
    }
    return hydrated;
  } catch {
    return 0;
  }
}

export function persistQueryCache(
  queryClient: QueryClient,
  userId: string,
  storageOverride?: StorageLike,
): boolean {
  const storage = getBrowserStorage(storageOverride);
  if (!storage || !userId) return false;

  const queries = queryClient.getQueryCache().getAll();
  const entries: PersistedQueryEntry[] = [];

  for (const query of queries) {
    if (query.state.status !== 'success' || query.state.data === undefined) continue;
    entries.push({
      queryKey: query.queryKey,
      data: query.state.data,
      dataUpdatedAt: query.state.dataUpdatedAt,
    });
  }

  entries.sort((a, b) => b.dataUpdatedAt - a.dataUpdatedAt);
  const trimmed = entries.slice(0, MAX_ENTRIES);

  const payload: PersistedCachePayload = {
    version: 1,
    savedAt: Date.now(),
    entries: trimmed,
  };

  try {
    let serialized = JSON.stringify(payload);
    while (serialized.length > MAX_SERIALIZED_CHARS && payload.entries.length > 10) {
      payload.entries.pop();
      serialized = JSON.stringify(payload);
    }
    if (serialized.length > MAX_SERIALIZED_CHARS) return false;
    storage.setItem(getQueryCacheKey(userId), serialized);
    return true;
  } catch {
    return false;
  }
}

export function clearUserOfflineCache(userId?: string, storageOverride?: StorageLike): void {
  const storage = getBrowserStorage(storageOverride);
  if (!storage) return;
  try {
    if (userId) {
      storage.removeItem(getQueryCacheKey(userId));
      return;
    }
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k && k.startsWith(CACHE_KEY_PREFIX)) keysToRemove.push(k);
      }
      for (const k of keysToRemove) storage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function subscribeQueryCachePersistence(
  queryClient: QueryClient,
  userId: string,
): () => void {
  if (typeof window === 'undefined' || !userId) return () => undefined;

  let timer: number | null = null;
  const flush = () => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    persistQueryCache(queryClient, userId);
  };

  const unsubscribe = queryClient.getQueryCache().subscribe(() => {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(flush, 600);
  });

  const handleHide = () => {
    if (document.visibilityState === 'hidden') flush();
  };

  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', handleHide);

  return () => {
    flush();
    unsubscribe();
    window.removeEventListener('pagehide', flush);
    document.removeEventListener('visibilitychange', handleHide);
  };
}

const SW_SHELL_CACHE_PREFIX = 'novalife-shell-';
const LEGACY_SW_SHELL_CACHE_PREFIX = 'kychu-shell-';
const SW_RELOAD_GUARD_KEY = 'novalife-sw-reload-at';
const SW_RELOAD_COOLDOWN_MS = 15_000;

function canTriggerGuardedReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const last = Number(window.sessionStorage.getItem(SW_RELOAD_GUARD_KEY) ?? '0');
    const now = Date.now();
    if (Number.isFinite(last) && now - last < SW_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(SW_RELOAD_GUARD_KEY, String(now));
    return true;
  } catch {
    return true;
  }
}

export async function clearShellCachesOnly(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(SW_SHELL_CACHE_PREFIX) || key.startsWith(LEGACY_SW_SHELL_CACHE_PREFIX))
        .map((key) => window.caches.delete(key)),
    );
  } catch {
    // Ignore Cache Storage access errors
  }
}

export async function resetShellCacheAndReload(): Promise<void> {
  if (typeof window === 'undefined') return;
  await clearShellCachesOnly();
  if ('serviceWorker' in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map((reg) => (navigator.onLine ? reg.update().catch(() => undefined) : Promise.resolve())),
      );
    } catch {
      // Ignore SW update errors
    }
  }
  window.location.reload();
}

export function registerOfflineServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  const protocol = window.location.protocol;
  if (protocol !== 'https:' && protocol !== 'http:') return;
  if (!import.meta.env.PROD) return;

  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    if (canTriggerGuardedReload()) {
      void resetShellCacheAndReload();
    }
  });

  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && canTriggerGuardedReload()) {
      window.location.reload();
    }
  });

  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        if (navigator.onLine) {
          void reg.update();
        }
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && navigator.onLine) {
            void reg.update().catch(() => undefined);
          }
        });
      })
      .catch(() => {
        // Ignore registration error in unsupported WebView contexts
      });
  });
}
