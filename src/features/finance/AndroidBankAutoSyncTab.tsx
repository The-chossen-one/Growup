import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, RefreshCw, Settings, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import {
  checkAndroidNotificationPermission,
  clearPendingAndroidBankNotifications,
  fetchPendingAndroidBankNotifications,
  getAndroidBankListeningEnabled,
  isAndroidNativeApp,
  loadAndroidBankAutoConfig,
  openAndroidAppInfoSettings,
  openAndroidNotificationSettings,
  parseAndroidBankNotifications,
  saveAndroidBankAutoConfig,
  setAndroidBankListeningEnabled,
  subscribeAndroidBankNotifications,
  SUPPORTED_ANDROID_BANKS,
  type AndroidBankAutoConfig,
  type AndroidBankNotificationItem,
} from '../../lib/androidBankListener';
import { filterDuplicateMovements } from '../../lib/bankStatementParser';
import type { ExpenseCategoryRecord, TransactionRecord, WalletRecord } from '../../lib/domainTypes';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { appendSecurityAuditLog } from '../../lib/securityVault';
import type { CreateTransactionInput } from './financeService';

interface AndroidBankAutoSyncTabProps {
  userId: string;
  wallets: WalletRecord[];
  categories: ExpenseCategoryRecord[];
  transactions: TransactionRecord[];
  defaultWalletId: string;
  busy: boolean;
  hideAmounts: boolean;
  onAddTransaction: (input: CreateTransactionInput) => Promise<boolean>;
}

const QUICK_MAP_BANKS = ['Vietcombank', 'Techcombank', 'MB Bank', 'BIDV', 'MoMo', 'ZaloPay'] as const;

export function AndroidBankAutoSyncTab({
  userId, wallets, categories, transactions, defaultWalletId, busy, hideAmounts, onAddTransaction,
}: AndroidBankAutoSyncTabProps) {
  const nativeAndroid = useMemo(() => isAndroidNativeApp(), []);
  const [granted, setGranted] = useState(false);
  const [listening, setListening] = useState(false);
  const [pendingItems, setPendingItems] = useState<AndroidBankNotificationItem[]>([]);
  const [config, setConfig] = useState<AndroidBankAutoConfig>(() => loadAndroidBankAutoConfig(userId));
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const autoImportedSigRef = useRef('');

  const refreshNativeState = useCallback(async () => {
    if (!nativeAndroid) return;
    const [perm, enabled, items] = await Promise.all([
      checkAndroidNotificationPermission(),
      getAndroidBankListeningEnabled(),
      fetchPendingAndroidBankNotifications(),
    ]);
    setGranted(perm);
    setListening(enabled);
    setPendingItems(items);
  }, [nativeAndroid]);

  useEffect(() => {
    setConfig(loadAndroidBankAutoConfig(userId));
  }, [userId]);

  useEffect(() => {
    if (!nativeAndroid) return;
    void refreshNativeState();
    let disposed = false;
    let unsub: (() => void) | null = null;
    void subscribeAndroidBankNotifications((item) => {
      if (disposed) return;
      setPendingItems((prev) => (prev.some((p) => p.id === item.id) ? prev : [...prev, item]));
    }).then((fn) => {
      if (disposed) fn?.();
      else unsub = fn;
    });
    const onVis = () => {
      if (document.visibilityState === 'visible') void refreshNativeState();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVis);
      unsub?.();
    };
  }, [nativeAndroid, refreshNativeState]);

  const parsedEntries = useMemo(
    () => parseAndroidBankNotifications(pendingItems, categories),
    [pendingItems, categories],
  );

  const filtered = useMemo(() => {
    const res = filterDuplicateMovements(
      parsedEntries.map((e) => e.movement),
      transactions,
    );
    const uniqueExtIds = new Set(res.unique.map((m) => m.externalId));
    const seenExt = new Set<string>();
    const dedupedEntries = parsedEntries.filter((e) => {
      if (!uniqueExtIds.has(e.movement.externalId) || seenExt.has(e.movement.externalId)) {
        return false;
      }
      seenExt.add(e.movement.externalId);
      return true;
    });
    return {
      entries: dedupedEntries,
      duplicateCount: res.duplicateCount,
    };
  }, [parsedEntries, transactions]);

  const walletNameMap = useMemo(() => new Map(wallets.map((w) => [w.id, w.name])), [wallets]);
  const resolveWalletId = useCallback(
    (institution: string) => config.institutionWalletMap[institution] || defaultWalletId,
    [config.institutionWalletMap, defaultWalletId],
  );

  const handleImportEntries = useCallback(async () => {
    if (!filtered.entries.length || importing) return;
    setImporting(true);
    setNotice(null);
    const doneIds: string[] = [];
    try {
      for (const entry of filtered.entries) {
        const walletId = resolveWalletId(entry.institution);
        if (!walletId) continue;
        const ok = await onAddTransaction({
          wallet_id: walletId,
          category_id: entry.movement.categoryId,
          kind: entry.movement.kind,
          amount: entry.movement.amount,
          note: entry.movement.note,
          occurred_at: entry.movement.occurredAt,
        });
        if (ok) doneIds.push(entry.sourceId);
      }
      if (doneIds.length > 0) {
        await clearPendingAndroidBankNotifications(doneIds);
        setPendingItems((prev) => prev.filter((item) => !doneIds.includes(item.id)));
        appendSecurityAuditLog(userId, 'bank_sync_import', `Tự động đọc Android: ghi nhận ${doneIds.length} biến động chỉ đọc.`);
        setNotice(`Đã ghi nhận ${doneIds.length} biến động từ thông báo Android.`);
      }
    } finally {
      setImporting(false);
    }
  }, [filtered.entries, importing, onAddTransaction, resolveWalletId, userId]);

  useEffect(() => {
    if (!nativeAndroid || !granted || !listening || !config.autoImport || busy || importing) return;
    if (!filtered.entries.length) return;
    const sig = filtered.entries.map((e) => e.sourceId).join('|');
    if (autoImportedSigRef.current === sig) return;
    autoImportedSigRef.current = sig;
    void handleImportEntries();
  }, [busy, config.autoImport, filtered.entries, granted, handleImportEntries, importing, listening, nativeAndroid]);

  const updateConfig = (next: AndroidBankAutoConfig) => {
    setConfig(next);
    saveAndroidBankAutoConfig(userId, next);
  };

  const handleToggleListening = async () => {
    const next = await setAndroidBankListeningEnabled(!listening);
    setListening(next);
    setNotice(next ? 'Đã bật lắng nghe thông báo biến động chỉ đọc trên Android.' : 'Đã tạm dừng lắng nghe thông báo Android.');
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/8 p-3 text-[11px]">
        <p className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-200">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Chỉ đọc thông báo từ 17 ngân hàng/ví VN — Chặn cứng 100% OTP &amp; Mật khẩu</span>
        </p>
        <p className="mt-1 text-slate-600 dark:text-slate-300">
          Hỗ trợ: {SUPPORTED_ANDROID_BANKS.join(', ')}. Bỏ qua toàn bộ tin nhắn chat, email và mã OTP.
        </p>
      </div>

      {!nativeAndroid ? (
        <div className="rounded-xl border border-sky-400/40 bg-sky-500/8 p-3 text-[11px] text-slate-700 dark:text-slate-200">
          <p className="flex items-center gap-1.5 font-semibold">
            <Smartphone className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
            <span>Tính năng này hoạt động trực tiếp trên ứng dụng NovaLife Android (APK).</span>
          </p>
          <p className="mt-1 text-slate-500 dark:text-slate-400">
            Bạn có thể cài đặt sẵn ánh xạ ngân hàng vào ví bên dưới; khi mở bản Android, chỉ cần cấp quyền đọc thông báo để app tự bắt biến động MoMo, ZaloPay và ngân hàng.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5 rounded-xl border border-stone-200/80 bg-white/60 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${granted ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'}`}>
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              {granted ? 'Đã cấp quyền đọc thông báo' : 'Chưa cấp quyền đọc thông báo'}
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => void openAndroidNotificationSettings()} className="theme-accent-btn inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold">
                <Settings className="h-3 w-3" aria-hidden="true" /><span>Cấp quyền thông báo</span>
              </button>
              <button type="button" onClick={() => void openAndroidAppInfoSettings()} className="rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] dark:border-slate-700">
                Mở Thông tin app (Android 13–15)
              </button>
              <button type="button" onClick={() => void refreshNativeState()} className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2 py-1 text-[11px] dark:border-slate-700">
                <RefreshCw className="h-3 w-3" aria-hidden="true" /><span>Kiểm tra</span>
              </button>
            </div>
          </div>

          {!granted && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Android 13–15 (cài APK trực tiếp): bấm <strong>Mở Thông tin app</strong> -&gt; dấu 3 chấm góc trên -&gt; <strong>Cho phép cài đặt bị hạn chế</strong>, sau đó quay lại bấm <strong>Cấp quyền thông báo</strong>.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-4 border-t border-stone-200/70 pt-2.5 dark:border-slate-800">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium">
              <input type="checkbox" checked={listening} disabled={!granted} onChange={() => void handleToggleListening()} className="h-3.5 w-3.5 accent-emerald-500" />
              <span>Bật lắng nghe biến động tự động</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium">
              <input type="checkbox" checked={config.autoImport} onChange={(e) => updateConfig({ ...config, autoImport: e.target.checked })} className="h-3.5 w-3.5 accent-emerald-500" />
              <span>Tự ghi nhận ngay khi mở NovaLife</span>
            </label>
          </div>
        </div>
      )}

      {notice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{notice}</p>}

      {wallets.length > 0 && (
        <div className="space-y-2 rounded-xl border border-stone-200/80 bg-white/50 p-3 dark:border-slate-800 dark:bg-slate-950/40">
          <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">Ánh xạ Ngân hàng / Ví điện tử -&gt; Ví NovaLife:</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {QUICK_MAP_BANKS.map((bank) => (
              <label key={bank} className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-slate-600 dark:text-slate-300">{bank}</span>
                <select
                  aria-label={`Ví nhận cho ${bank}`}
                  value={config.institutionWalletMap[bank] ?? ''}
                  onChange={(e) => updateConfig({ ...config, institutionWalletMap: { ...config.institutionWalletMap, [bank]: e.target.value } })}
                  className="max-w-[165px] rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="">Mặc định ({walletNameMap.get(defaultWalletId) ?? 'Ví chính'})</option>
                  {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </label>
            ))}
          </div>
        </div>
      )}

      {nativeAndroid && (filtered.entries.length > 0 || pendingItems.length > 0) && (
        <div className="space-y-2 rounded-xl border border-stone-200/80 bg-white/60 p-3 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              Hàng đợi Android: {filtered.entries.length} giao dịch mới{filtered.duplicateCount > 0 ? ` (lọc ${filtered.duplicateCount} trùng)` : ''}
            </span>
            <div className="flex items-center gap-1.5">
              <button type="button" disabled={busy || importing || !filtered.entries.length} onClick={() => void handleImportEntries()} className="theme-accent-btn rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50">
                {importing ? 'Đang ghi...' : `Ghi nhận (${filtered.entries.length})`}
              </button>
              <button type="button" onClick={() => void clearPendingAndroidBankNotifications().then(() => setPendingItems([]))} className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2 py-1 text-[11px] text-slate-500 hover:text-rose-500 dark:border-slate-700">
                <Trash2 className="h-3 w-3" aria-hidden="true" /><span>Xóa hàng đợi</span>
              </button>
            </div>
          </div>
          <ul className="max-h-36 space-y-1 overflow-y-auto">
            {filtered.entries.slice(0, 12).map((e) => (
              <li key={e.sourceId} className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/70 px-2.5 py-1.5 dark:border-slate-800">
                <span className="truncate text-slate-700 dark:text-slate-200">{e.movement.note}</span>
                <span className={`num-tabular shrink-0 font-semibold ${e.movement.kind === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {e.movement.kind === 'income' ? '+' : '-'}{formatMaskedCurrency(e.movement.amount, hideAmounts)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
