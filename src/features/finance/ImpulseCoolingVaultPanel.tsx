import { memo, useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Lock, Plus, ShieldCheck, ShoppingBag, Snowflake, Trash2, Unlock } from 'lucide-react';
import { pushToast } from '../../components/ToastHost';
import type { BudgetRecord, ExpenseCategoryRecord, TransactionRecord, WalletRecord } from '../../lib/domainTypes';
import { computeSafeToSpendDaily, formatAmountInput, parseAmountInput } from '../../lib/finance';
import {
  IMPULSE_SKIP_REWARD_COINS, addImpulseItem, computeImpulseSafeSpendImpact, deleteImpulseItem,
  getImpulseCooldownStatus, loadImpulseVaultStore, markImpulseItemPurchased, skipImpulseItem,
  summarizeImpulseVault, syncImpulseVaultStore,
  type ImpulseCooldownHours, type ImpulseItem, type ImpulseVaultStore,
} from '../../lib/impulseVault';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { useTodayKey } from '../../lib/useTodayKey';
import type { CreateTransactionInput } from './financeService';

interface ImpulseCoolingVaultPanelProps {
  userId: string; monthKey: string; budgets: BudgetRecord[]; transactions: TransactionRecord[];
  wallets: WalletRecord[]; categories: ExpenseCategoryRecord[]; hideAmounts: boolean; busy: boolean;
  onAddTransaction: (input: CreateTransactionInput) => Promise<boolean>;
}

export const ImpulseCoolingVaultPanel = memo(function ImpulseCoolingVaultPanel({
  userId, monthKey, budgets, transactions, wallets, categories, hideAmounts, busy, onAddTransaction,
}: ImpulseCoolingVaultPanelProps) {
  const todayKey = useTodayKey();
  const [store, setStore] = useState<ImpulseVaultStore>(() => loadImpulseVaultStore(userId));
  const [title, setTitle] = useState('');
  const [priceText, setPriceText] = useState('');
  const [priceFocused, setPriceFocused] = useState(false);
  const [reason, setReason] = useState('');
  const [cooldownHours, setCooldownHours] = useState<ImpulseCooldownHours>(24);
  const [selectedWalletId, setSelectedWalletId] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let mounted = true;
    setStore(loadImpulseVaultStore(userId));
    void syncImpulseVaultStore(userId).then((merged) => { if (mounted) setStore(merged); });
    return () => { mounted = false; };
  }, [userId]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const safeSpend = useMemo(
    () => computeSafeToSpendDaily(budgets, transactions, monthKey, todayKey),
    [budgets, transactions, monthKey, todayKey],
  );
  const summary = useMemo(() => summarizeImpulseVault(store), [store]);
  const coolingItems = useMemo(
    () => store.items.filter((i) => i.status === 'cooling').sort((a, b) => a.unlockAt.localeCompare(b.unlockAt)),
    [store.items],
  );
  const recentSkipped = useMemo(
    () => store.items.filter((i) => i.status === 'skipped').slice(0, 4),
    [store.items],
  );

  const numericPrice = parseAmountInput(priceText);
  const draftImpact = computeImpulseSafeSpendImpact(numericPrice, safeSpend.safePerDay);
  const effectiveWalletId = selectedWalletId || wallets[0]?.id || '';
  const defaultExpenseCatId = useMemo(() => {
    const expenseCats = categories.filter((c) => c.kind === 'expense');
    return expenseCats.find((c) => c.name.toLowerCase().includes('cá nhân'))?.id ?? expenseCats[0]?.id ?? null;
  }, [categories]);

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || numericPrice <= 0) return;
    const res = addImpulseItem(userId, store, { title, price: numericPrice, reason, cooldownHours });
    setStore(res.nextStore);
    setTitle('');
    setPriceText('');
    setReason('');
    pushToast(`Đã khóa "${res.item.title}" vào Khoang Hạ Nhiệt ${cooldownHours} giờ.`, 'success');
  };

  const handleSkip = (item: ImpulseItem) => {
    const res = skipImpulseItem(userId, store, item.id);
    if (!res.ok) { pushToast(res.error ?? 'Không xử lý được món đồ.', 'error'); return; }
    setStore(res.nextStore);
    pushToast(
      `Thắng cơn mua bốc đồng! Đã cứu ${formatMaskedCurrency(res.savedAmount, hideAmounts)} và nhận +${IMPULSE_SKIP_REWARD_COINS} Xu kỷ luật.`,
      'success', true,
    );
  };

  const handlePurchase = async (item: ImpulseItem) => {
    const cd = getImpulseCooldownStatus(item, nowMs);
    if (cd.isLocked) { pushToast(`Món đồ đang khóa hạ nhiệt (${cd.remainingLabel}).`, 'error'); return; }
    if (!effectiveWalletId) { pushToast('Cần tạo ít nhất 1 ví để ghi nhận giao dịch mua thật.', 'error'); return; }
    const ok = await onAddTransaction({
      wallet_id: effectiveWalletId, category_id: defaultExpenseCatId,
      kind: 'expense', amount: item.price, note: `[Khoang Hạ Nhiệt] ${item.title}`,
    });
    if (!ok) return;
    const res = markImpulseItemPurchased(userId, store, item.id);
    if (res.ok) setStore(res.nextStore);
  };

  return (
    <section aria-label="Khoang Hạ Nhiệt Chống Mua Sắm Bốc Đồng" className="glass-panel rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/70 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Snowflake className="h-4 w-4 text-sky-500" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Khoang Hạ Nhiệt 24h–72h (Chống Mua Sắm Bốc Đồng)</h2>
            <p className="text-[11px] text-slate-500">Khóa món muốn mua 24h/72h trước khi xuống tiền — từ bỏ được thưởng +{IMPULSE_SKIP_REWARD_COINS} Xu RPG</p>
          </div>
        </div>
        <div className="num-tabular flex items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
          <span>Đã cứu: {formatMaskedCurrency(summary.totalSavedAmount, hideAmounts)}</span>
        </div>
      </div>

      <form onSubmit={handleAdd} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-12">
        <input aria-label="Tên món đồ đang muốn mua" type="text" required maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Món đang muốn mua (VD: Tai nghe, Áo khoác, Bàn phím)..." className="rounded-xl border border-stone-300 bg-white/85 px-3 py-2 text-xs sm:col-span-4 dark:border-slate-700 dark:bg-slate-950/85" />
        <div className="relative sm:col-span-3">
          <input
            aria-label="Giá dự kiến (VND)" type="text" inputMode="numeric" required
            value={priceFocused ? priceText : priceText ? formatAmountInput(parseAmountInput(priceText)) : ''}
            onFocus={() => { setPriceFocused(true); const n = parseAmountInput(priceText); setPriceText(n > 0 ? String(n) : ''); }}
            onBlur={() => setPriceFocused(false)}
            onChange={(e) => setPriceText(e.target.value.replace(/\D/g, ''))}
            placeholder="Giá tiền"
            className="num-tabular w-full rounded-xl border border-stone-300 bg-white/85 py-2 pr-7 pl-3 text-xs font-medium dark:border-slate-700 dark:bg-slate-950/85"
          />
          <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[11px] text-slate-400">đ</span>
        </div>
        <div className="inline-flex rounded-xl border border-stone-300 p-0.5 sm:col-span-2 dark:border-slate-700">
          {([24, 72] as const).map((h) => (
            <button key={h} type="button" onClick={() => setCooldownHours(h)} className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${cooldownHours === h ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>{h}h</button>
          ))}
        </div>
        <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 sm:col-span-3 dark:bg-amber-400 dark:text-slate-950">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /><span>Khóa hạ nhiệt</span>
        </button>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:col-span-12">
          <input aria-label="Lý do muốn mua (tùy chọn)" type="text" maxLength={140} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Lý do muốn mua (tùy chọn, giúp tự soi lại sau 24h)..." className="min-w-[200px] flex-1 rounded-lg border border-stone-200 bg-white/70 px-2.5 py-1 text-[11px] dark:border-slate-800 dark:bg-slate-950/60" />
          {numericPrice > 0 && <span className="num-tabular rounded-lg bg-amber-500/12 px-2.5 py-1 font-medium text-amber-800 dark:text-amber-200">{draftImpact.label}</span>}
        </div>
      </form>

      <div className="mt-4 space-y-2">
        {!coolingItems.length ? (
          <p className="rounded-xl border border-dashed border-stone-300/80 px-3 py-3 text-center text-xs text-slate-500 dark:border-slate-800">
            Khoang hạ nhiệt đang trống. Khi thấy món đồ muốn chốt đơn ngay, hãy gửi vào đây để chờ 24h hoặc 72h.
          </p>
        ) : (
          <>
            {wallets.length > 1 && (
              <div className="flex items-center justify-end gap-2 text-[11px] text-slate-500">
                <span>Ví ghi chi khi mở khóa:</span>
                <select aria-label="Chọn ví thanh toán nếu mua thật" value={effectiveWalletId} onChange={(e) => setSelectedWalletId(e.target.value)} className="rounded-lg border border-stone-300 bg-white/85 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950">
                  {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>
            )}
            <ul className="space-y-2">
              {coolingItems.map((item) => {
                const cd = getImpulseCooldownStatus(item, nowMs);
                const impact = computeImpulseSafeSpendImpact(item.price, safeSpend.safePerDay);
                return (
                  <li key={item.id} className="flex flex-col gap-2 rounded-xl border border-stone-200/80 bg-white/70 p-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/60">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{item.title}</span>
                        <span className="num-tabular text-xs font-bold text-rose-600 dark:text-rose-400">{formatMaskedCurrency(item.price, hideAmounts)}</span>
                        <span className={`num-tabular inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${cd.isLocked ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'}`}>
                          {cd.isLocked ? <Lock className="h-2.5 w-2.5" /> : <Unlock className="h-2.5 w-2.5" />}<span>{cd.remainingLabel}</span>
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">{impact.label}{item.reason ? ` • Lý do: ${item.reason}` : ''}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <button type="button" onClick={() => handleSkip(item)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /><span>Từ bỏ (+{IMPULSE_SKIP_REWARD_COINS} Xu)</span>
                      </button>
                      <button type="button" disabled={cd.isLocked || busy} onClick={() => void handlePurchase(item)} className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-stone-100 disabled:opacity-45 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                        <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" /><span>Mua thật</span>
                      </button>
                      <button type="button" aria-label={`Xóa ${item.title}`} onClick={() => setStore(deleteImpulseItem(userId, store, item.id))} className="rounded p-1 text-slate-400 hover:text-rose-500">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {recentSkipped.length > 0 && (
        <div className="mt-3 border-t border-stone-200/70 pt-2.5 dark:border-slate-800">
          <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Chiến thắng gần đây ({summary.skippedCount} món đã từ bỏ):</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {recentSkipped.map((item) => (
              <span key={item.id} className="num-tabular rounded-lg border border-emerald-400/35 bg-emerald-500/8 px-2 py-0.5 text-[11px] text-emerald-800 dark:text-emerald-200">
                {item.title} ({formatMaskedCurrency(item.price, hideAmounts)})
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
});
