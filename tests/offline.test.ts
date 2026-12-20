import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import {
  clearOfflineUserSnapshot,
  clearUserOfflineCache,
  hydrateQueryCache,
  loadLocalSettings,
  loadOfflineUserSnapshot,
  persistQueryCache,
  saveLocalSettings,
  saveOfflineUserSnapshot,
  type StorageLike,
} from '../src/lib/offlineCache';
import {
  clearOfflineQueue,
  enqueueOfflineAction,
  flushOfflineQueue,
  getLocalOfflineFocusSession,
  isLikelyOfflineError,
  listOfflineQueue,
  removeOfflineQueueItem,
  setLocalOfflineFocusSession,
  updateQueuedOfflineAction,
} from '../src/lib/offlineSync';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    key: (idx) => Array.from(map.keys())[idx] ?? null,
    get length() {
      return map.size;
    },
  };
}

describe('offlineSync queue and error detection', () => {
  it('enqueues, isolates per user, removes, and clears offline actions', () => {
    const storage = createMemoryStorage();
    const itemA = enqueueOfflineAction(
      'user-a',
      { type: 'create_habit', payload: { userId: 'user-a', title: 'Đọc sách' } },
      'Thêm thói quen: Đọc sách',
      storage,
    );
    enqueueOfflineAction(
      'user-b',
      { type: 'delete_task', payload: { taskId: 'task-9' } },
      'Xóa nhiệm vụ',
      storage,
    );
    enqueueOfflineAction(
      'user-b',
      { type: 'update_wallet', payload: { walletId: 'w-1', name: 'ZaloPay', balance: 350000 } },
      'Sửa ví ZaloPay: 350.000 đ',
      storage,
    );

    expect(listOfflineQueue('user-a', storage)).toHaveLength(1);
    expect(listOfflineQueue('user-b', storage)).toHaveLength(2);

    removeOfflineQueueItem('user-a', itemA.id, storage);
    expect(listOfflineQueue('user-a', storage)).toHaveLength(0);
    expect(listOfflineQueue('user-b', storage)).toHaveLength(2);

    clearOfflineQueue('user-b', storage);
    expect(listOfflineQueue('user-b', storage)).toHaveLength(0);
  });

  it('flushes FIFO and halts preserving remaining items when network drops mid-sync', async () => {
    const storage = createMemoryStorage();
    enqueueOfflineAction(
      'u1',
      { type: 'create_habit', payload: { userId: 'u1', title: 'Bước 1' } },
      'Mục 1',
      storage,
    );
    enqueueOfflineAction(
      'u1',
      { type: 'create_habit', payload: { userId: 'u1', title: 'Bước 2' } },
      'Mục 2',
      storage,
    );
    enqueueOfflineAction(
      'u1',
      { type: 'create_habit', payload: { userId: 'u1', title: 'Bước 3' } },
      'Mục 3',
      storage,
    );

    const executed: string[] = [];
    const result = await flushOfflineQueue(
      'u1',
      async (item) => {
        if (item.label === 'Mục 2') {
          throw new Error('TypeError: Failed to fetch');
        }
        executed.push(item.label);
      },
      storage,
    );

    expect(executed).toEqual(['Mục 1']);
    expect(result).toEqual({ synced: 1, remaining: 2, failed: 0, stoppedOffline: true });
    expect(listOfflineQueue('u1', storage).map((i) => i.label)).toEqual(['Mục 2', 'Mục 3']);
  });

  it('records non-network errors without blocking subsequent valid actions', async () => {
    const storage = createMemoryStorage();
    enqueueOfflineAction(
      'u2',
      { type: 'delete_task', payload: { taskId: 'bad-id' } },
      'Lỗi quyền',
      storage,
    );
    enqueueOfflineAction(
      'u2',
      { type: 'create_habit', payload: { userId: 'u2', title: 'Hợp lệ' } },
      'Mục hợp lệ',
      storage,
    );

    const result = await flushOfflineQueue(
      'u2',
      async (item) => {
        if (item.label === 'Lỗi quyền') throw new Error('Row not found');
      },
      storage,
    );

    expect(result).toEqual({ synced: 1, remaining: 1, failed: 1, stoppedOffline: false });
    const left = listOfflineQueue('u2', storage);
    expect(left).toHaveLength(1);
    expect(left[0].attempts).toBe(1);
    expect(left[0].lastError).toBe('Row not found');
  });

  it('preserves actions enqueued concurrently while flushOfflineQueue is still running', async () => {
    const storage = createMemoryStorage();
    enqueueOfflineAction(
      'u3',
      { type: 'create_habit', payload: { userId: 'u3', title: 'Mục ban đầu' } },
      'Mục ban đầu',
      storage,
    );

    const result = await flushOfflineQueue(
      'u3',
      async () => {
        // Simulate user saving another offline action while the first item is syncing
        enqueueOfflineAction(
          'u3',
          { type: 'create_habit', payload: { userId: 'u3', title: 'Mục thêm giữa chừng' } },
          'Mục thêm giữa chừng',
          storage,
        );
      },
      storage,
    );

    expect(result).toEqual({ synced: 1, remaining: 1, failed: 0, stoppedOffline: false });
    const left = listOfflineQueue('u3', storage);
    expect(left).toHaveLength(1);
    expect(left[0].label).toBe('Mục thêm giữa chừng');
  });

  it('patches queued offline actions in place and remaps offline-* IDs to real IDs during flush', async () => {
    const storage = createMemoryStorage();
    const walletItem = enqueueOfflineAction(
      'u4',
      { type: 'create_wallet', payload: { userId: 'u4', name: 'Ví tạm', walletType: 'cash', initialBalance: 100_000 } },
      'Tạo ví',
      storage,
    );
    const txItem = enqueueOfflineAction(
      'u4',
      {
        type: 'create_transaction',
        payload: {
          userId: 'u4',
          input: {
            wallet_id: walletItem.id,
            category_id: null,
            kind: 'expense',
            amount: 500_000,
            note: 'Sai số tiền',
            occurred_at: '2026-12-20T09:00:00+07:00',
          },
        },
      },
      'Ghi chi tiêu',
      storage,
    );

    // Edit offline-created transaction in place before reconnect
    const patched = updateQueuedOfflineAction(
      'u4',
      txItem.id,
      (action) =>
        action.type === 'create_transaction'
          ? { ...action, payload: { ...action.payload, input: { ...action.payload.input, amount: 50_000, note: 'Đã sửa' } } }
          : action,
      storage,
    );
    expect(patched).toBe(true);

    const seenTxPayloads: { wallet_id: string; amount: number; note: string }[] = [];
    const res = await flushOfflineQueue(
      'u4',
      async (item) => {
        if (item.action.type === 'create_wallet') return 'wallet-server-uuid-1';
        if (item.action.type === 'create_transaction') {
          seenTxPayloads.push({
            wallet_id: item.action.payload.input.wallet_id,
            amount: item.action.payload.input.amount,
            note: item.action.payload.input.note,
          });
        }
      },
      storage,
    );

    expect(res).toEqual({ synced: 2, remaining: 0, failed: 0, stoppedOffline: false });
    expect(seenTxPayloads).toEqual([
      { wallet_id: 'wallet-server-uuid-1', amount: 50_000, note: 'Đã sửa' },
    ]);
  });

  it('distinguishes network errors from normal validation errors', () => {
    expect(isLikelyOfflineError(new Error('Failed to fetch'))).toBe(true);
    expect(isLikelyOfflineError(new Error('NetworkError when attempting to fetch'))).toBe(true);
    expect(isLikelyOfflineError(new Error('Tên nhiệm vụ không được để trống.'))).toBe(false);
  });

  it('persists and clears local offline focus sessions', () => {
    const storage = createMemoryStorage();
    setLocalOfflineFocusSession(
      'u1',
      {
        id: 'offline-focus-1',
        user_id: 'u1',
        task_id: 't1',
        mode: 'pomodoro',
        planned_minutes: 25,
        actual_minutes: 0,
        started_at: '2026-12-10T08:00:00Z',
        paused_at: null,
        ended_at: null,
        status: 'running',
        abort_reason: null,
        created_at: '2026-12-10T08:00:00Z',
        task_title: 'Đọc sách',
      },
      storage,
    );
    expect(getLocalOfflineFocusSession('u1', storage)?.task_title).toBe('Đọc sách');
    clearOfflineQueue('u1', storage);
    expect(getLocalOfflineFocusSession('u1', storage)).toBeNull();
  });
});

describe('offlineCache persistence and hydration', () => {
  it('persists successful query data per user, hydrates a fresh QueryClient, and clears on signOut', () => {
    const storage = createMemoryStorage();
    const clientA = new QueryClient();
    clientA.setQueryData(['tasks', 'day', 'u1', '2026-12-10'], [{ id: 't1', title: 'Việc A' }]);
    clientA.setQueryData(['habits', 'list', 'u1'], [{ id: 'h1', current_streak: 5 }]);

    expect(persistQueryCache(clientA, 'u1', storage)).toBe(true);

    const clientB = new QueryClient();
    const hydratedCount = hydrateQueryCache(clientB, 'u1', storage);
    expect(hydratedCount).toBe(2);
    expect(clientB.getQueryData(['tasks', 'day', 'u1', '2026-12-10'])).toEqual([
      { id: 't1', title: 'Việc A' },
    ]);

    clearUserOfflineCache('u1', storage);
    const clientC = new QueryClient();
    expect(hydrateQueryCache(clientC, 'u1', storage)).toBe(0);
  });

  it('persists and clears offline user snapshot and local settings safely without tokens', () => {
    const storage = createMemoryStorage();
    saveOfflineUserSnapshot({ id: 'u-99', email: 'test@example.com' }, storage);
    expect(loadOfflineUserSnapshot(storage)).toEqual({ id: 'u-99', email: 'test@example.com' });

    saveLocalSettings('u-99', { timezone: 'Asia/Ho_Chi_Minh', daily_discipline_target_pct: 80 }, storage);
    expect(loadLocalSettings<{ daily_discipline_target_pct: number }>('u-99', storage)?.daily_discipline_target_pct).toBe(80);

    clearOfflineUserSnapshot(storage);
    expect(loadOfflineUserSnapshot(storage)).toBeNull();
  });
});

describe('PWA shell cache safety (vercel.json, sw.js, eager routes)', () => {
  const rootDir = path.resolve(__dirname, '..');

  it('prevents Vercel SPA rewrite from returning index.html for missing /assets/ or /sw.js', () => {
    const raw = fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf8');
    const config = JSON.parse(raw) as {
      rewrites: { source: string; destination: string }[];
      headers: { source: string; headers: { key: string; value: string }[] }[];
    };

    expect(config.rewrites[0]?.destination).toBe('/index.html');
    expect(config.rewrites[0]?.source).toContain('(?!assets/');
    expect(config.rewrites[0]?.source).toContain('sw\\.js');

    const swHeaders = config.headers.find((h) => h.source === '/sw.js');
    expect(swHeaders?.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('no-cache'))).toBe(true);
  });

  it('validates MIME types in public/sw.js and never caches HTML as JS/CSS assets', () => {
    const swSource = fs.readFileSync(path.join(rootDir, 'public/sw.js'), 'utf8');
    expect(swSource).toContain('isValidResponseForPath');
    expect(swSource).toContain('javascript');
    expect(swSource).toContain('text/css');
    expect(swSource).toContain('NAVIGATE_TIMEOUT_MS');
    expect(swSource).not.toContain("cache.put('/index.html'");
  });

  it('bundles all 7 app routes eagerly without React.lazy dynamic chunks', () => {
    const appSource = fs.readFileSync(path.join(rootDir, 'src/App.tsx'), 'utf8');
    expect(appSource).not.toContain('lazy(');
    expect(appSource).not.toContain('import(');
  });
});
