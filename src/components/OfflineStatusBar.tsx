import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CloudOff, RefreshCw, Trash2, Wifi } from 'lucide-react';
import { useAuth } from '../features/auth/AuthContext';
import { executeOfflineQueueItem } from '../lib/offlineExecutor';
import {
  OFFLINE_QUEUE_EVENT,
  flushOfflineQueue,
  isNavigatorOnline,
  listOfflineQueue,
  removeOfflineQueueItem,
  type OfflineQueueItem,
} from '../lib/offlineSync';

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(() => isNavigatorOnline());

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return online;
}

export function OfflineStatusPill() {
  const { user, session } = useAuth();
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const [pending, setPending] = useState<OfflineQueueItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const syncingRef = useRef(false);

  const reloadQueue = useCallback(() => {
    if (!user) {
      setPending([]);
      return;
    }
    setPending(listOfflineQueue(user.id));
  }, [user]);

  useEffect(() => {
    reloadQueue();
    const onQueueChange = () => reloadQueue();
    window.addEventListener(OFFLINE_QUEUE_EVENT, onQueueChange);
    window.addEventListener('storage', onQueueChange);
    return () => {
      window.removeEventListener(OFFLINE_QUEUE_EVENT, onQueueChange);
      window.removeEventListener('storage', onQueueChange);
    };
  }, [reloadQueue]);

  const syncNow = useCallback(async () => {
    if (!user || !session || !isNavigatorOnline() || syncingRef.current) return;
    const queued = listOfflineQueue(user.id);
    if (queued.length === 0) return;

    syncingRef.current = true;
    setSyncing(true);
    try {
      const result = await flushOfflineQueue(user.id, executeOfflineQueueItem);
      reloadQueue();
      if (result.synced > 0) {
        await queryClient.invalidateQueries();
        setSyncNotice(`Đã đồng bộ ${result.synced} thay đổi`);
        window.setTimeout(() => setSyncNotice(null), 4000);
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [queryClient, reloadQueue, session, user]);

  useEffect(() => {
    if (isOnline && session && pending.length > 0 && !syncingRef.current) {
      void syncNow();
    }
  }, [isOnline, pending.length, session, syncNow]);

  const statusTone = !isOnline
    ? 'border-amber-500/50 bg-amber-500/15 text-amber-800 dark:border-amber-400/40 dark:bg-amber-400/15 dark:text-amber-200'
    : pending.length > 0 || syncing
      ? 'border-sky-500/50 bg-sky-500/15 text-sky-800 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-200'
      : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300';

  const label = !isOnline
    ? pending.length > 0
      ? `Ngoại tuyến (${pending.length})`
      : 'Ngoại tuyến'
    : syncing
      ? 'Đang đồng bộ...'
      : syncNotice
        ? syncNotice
        : pending.length > 0
          ? `Chờ đồng bộ (${pending.length})`
          : 'Trực tuyến';

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          if (pending.length > 0) {
            setDrawerOpen((prev) => !prev);
          } else if (isOnline) {
            void syncNow();
          }
        }}
        title="Trạng thái kết nối Offline / Online và hàng đợi đồng bộ"
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${statusTone}`}
      >
        {!isOnline ? (
          <CloudOff className="h-3 w-3 shrink-0" aria-hidden="true" />
        ) : syncing ? (
          <RefreshCw className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
        ) : (
          <Wifi className="h-3 w-3 shrink-0" aria-hidden="true" />
        )}
        <span>{label}</span>
      </button>

      {drawerOpen && pending.length > 0 && user && (
        <div
          role="dialog"
          aria-label="Hàng đợi đồng bộ ngoại tuyến"
          className="glass-panel absolute right-0 top-9 z-40 w-72 rounded-xl border border-stone-200 p-3 shadow-lg dark:border-slate-700"
        >
          <div className="flex items-center justify-between gap-2 border-b border-stone-200/80 pb-2 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Chờ đồng bộ ({pending.length})
            </p>
            <button
              type="button"
              disabled={!isOnline || syncing}
              onClick={() => void syncNow()}
              className="rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-medium text-white disabled:opacity-40 dark:bg-amber-400 dark:text-slate-950"
            >
              {syncing ? 'Đang gửi...' : 'Đồng bộ ngay'}
            </button>
          </div>
          <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto">
            {pending.map((item) => (
              <li
                key={item.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-stone-200/70 bg-white/70 px-2.5 py-1.5 text-[11px] dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                    {item.label}
                  </p>
                  {item.lastError && (
                    <p className="mt-0.5 text-[10px] text-rose-600 dark:text-rose-400">
                      {item.lastError}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Bỏ mục chờ ${item.label}`}
                  onClick={() => removeOfflineQueueItem(user.id, item.id)}
                  className="shrink-0 rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[10px] text-slate-500 dark:text-slate-400">
            {isOnline && !session
              ? 'Phiên đăng nhập đã hết hạn trong lúc ngoại tuyến — hãy đăng xuất và đăng nhập lại để đồng bộ.'
              : 'Hệ thống tự đồng bộ ngay khi thiết bị kết nối lại Internet.'}
          </p>
        </div>
      )}
    </div>
  );
}

export function OfflineBannerNotice() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="flex items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/12 px-4 py-1.5 text-xs text-amber-900 md:px-6 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-200"
    >
      <span className="flex items-center gap-1.5 font-medium">
        <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Đang chạy ngoại tuyến (Offline) — Mọi thao tác được lưu cục bộ và tự động đồng bộ khi có mạng lại.
      </span>
    </div>
  );
}
