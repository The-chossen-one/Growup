import { memo, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, BarChart3, Search, TrendingUp } from 'lucide-react';
import { usePrivacy } from '../../components/PrivacyContext';
import {
  computeCategoryMoMSpikes,
  computeMultiMonthTrend,
  searchTransactionsMultiMonth,
} from '../../lib/analytics';
import { formatDateDmy } from '../../lib/calendar';
import type { ExpenseCategoryRecord, WalletRecord } from '../../lib/domainTypes';
import { stripTransferTag } from '../../lib/finance';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { formatLocalDateKey } from '../../lib/timezone';
import { listTransactionsInRange } from './financeService';

interface MultiMonthFinancePanelProps {
  userId: string;
  monthKey: string;
  wallets: WalletRecord[];
  categories: ExpenseCategoryRecord[];
  walletNameMap: Map<string, string>;
  catNameMap: Map<string, string>;
}

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export const MultiMonthFinancePanel = memo(function MultiMonthFinancePanel({
  userId,
  monthKey,
  wallets,
  categories,
  walletNameMap,
  catNameMap,
}: MultiMonthFinancePanelProps) {
  const { hideAmounts } = usePrivacy();
  const [rangeMonths, setRangeMonths] = useState<6 | 12>(6);
  const [showSearch, setShowSearch] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [filterKind, setFilterKind] = useState<'all' | 'expense' | 'income'>('all');
  const [filterWalletId, setFilterWalletId] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');

  const startMonthKey = useMemo(() => shiftMonth(monthKey, -(rangeMonths - 1)), [monthKey, rangeMonths]);
  const prevMonthKey = useMemo(() => shiftMonth(monthKey, -1), [monthKey]);

  const multiQuery = useQuery({
    queryKey: ['finance', 'multi-month', userId, startMonthKey, monthKey],
    queryFn: () => listTransactionsInRange(userId, startMonthKey, monthKey),
    enabled: Boolean(userId),
    staleTime: 60_000,
  });

  const allTxs = multiQuery.data ?? [];
  const points = useMemo(
    () => computeMultiMonthTrend(allTxs, monthKey, rangeMonths),
    [allTxs, monthKey, rangeMonths],
  );
  const spikes = useMemo(
    () => computeCategoryMoMSpikes(allTxs, monthKey, prevMonthKey, catNameMap),
    [allTxs, monthKey, prevMonthKey, catNameMap],
  );

  const maxBarVal = useMemo(
    () => Math.max(1, ...points.flatMap((p) => [p.income, p.expense])),
    [points],
  );
  const totalNetRange = useMemo(() => points.reduce((sum, p) => sum + p.net, 0), [points]);

  const filteredTxs = useMemo(() => {
    if (!showSearch) return [];
    const minVal = minAmount.trim() ? Number(minAmount.replace(/\D/g, '')) : undefined;
    const maxVal = maxAmount.trim() ? Number(maxAmount.replace(/\D/g, '')) : undefined;
    return searchTransactionsMultiMonth(
      allTxs,
      {
        keyword,
        kind: filterKind,
        walletId: filterWalletId || undefined,
        categoryId: filterCategoryId || undefined,
        minAmount: minVal && minVal > 0 ? minVal : undefined,
        maxAmount: maxVal && maxVal > 0 ? maxVal : undefined,
      },
      walletNameMap,
      catNameMap,
    ).slice(0, 40);
  }, [showSearch, allTxs, keyword, filterKind, filterWalletId, filterCategoryId, minAmount, maxAmount, walletNameMap, catNameMap]);

  return (
    <section className="glass-panel space-y-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <TrendingUp className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span>Xu hướng Tài chính {rangeMonths} tháng ({startMonthKey} -&gt; {monthKey})</span>
          </h2>
          <p className="num-tabular mt-0.5 text-[11px] text-slate-500">
            Tích lũy ròng {rangeMonths} tháng:{' '}
            <strong className={totalNetRange >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
              {totalNetRange >= 0 ? '+' : ''}
              {formatMaskedCurrency(totalNetRange, hideAmounts)}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-xl border border-stone-200 p-0.5 dark:border-slate-700">
            {([6, 12] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRangeMonths(n)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  rangeMonths === n
                    ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {n} tháng
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-pressed={showSearch}
            onClick={() => setShowSearch((prev) => !prev)}
            className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              showSearch
                ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                : 'border-stone-300 text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Lọc sâu {rangeMonths} tháng</span>
          </button>
        </div>
      </div>

      {multiQuery.isError && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          Không tải được dữ liệu đa tháng. Kiểm tra kết nối mạng rồi thử lại.
        </p>
      )}

      {/* Multi-month Income vs Expense Bar Chart */}
      <div className="overflow-x-auto pb-1">
        <div className="flex h-36 min-w-[340px] items-end justify-between gap-2 pt-4">
          {points.map((pt) => {
            const incPct = pt.income > 0 ? Math.max(6, Math.round((pt.income / maxBarVal) * 100)) : 2;
            const expPct = pt.expense > 0 ? Math.max(6, Math.round((pt.expense / maxBarVal) * 100)) : 2;
            return (
              <div key={pt.monthKey} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <div className="flex h-full w-full items-end justify-center gap-1">
                  <div
                    title={`Thu ${pt.monthKey}: ${formatMaskedCurrency(pt.income, hideAmounts)}`}
                    style={{ height: `${incPct}%` }}
                    className="w-2.5 rounded-t bg-emerald-500/85 sm:w-3.5"
                  />
                  <div
                    title={`Chi ${pt.monthKey}: ${formatMaskedCurrency(pt.expense, hideAmounts)}`}
                    style={{ height: `${expPct}%` }}
                    className="w-2.5 rounded-t bg-rose-500/85 sm:w-3.5"
                  />
                </div>
                <span className="num-tabular text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                  {pt.shortLabel}
                </span>
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex items-center gap-4 text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-emerald-500" /> Thu nhập
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-rose-500" /> Chi tiêu
          </span>
          <span className="inline-flex items-center gap-1">
            <BarChart3 className="h-3 w-3" aria-hidden="true" /> Di chuột / chạm cột để xem chi tiết
          </span>
        </div>
      </div>

      {/* Category MoM Spike Alerts */}
      {spikes.length > 0 && (
        <div className="rounded-xl border border-amber-400/45 bg-amber-50/50 p-3 dark:border-amber-500/35 dark:bg-amber-950/20">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" aria-hidden="true" />
            <span>Hạng mục chi tăng đột biến tháng {monthKey} so với {prevMonthKey}</span>
          </p>
          <ul className="mt-1.5 space-y-1 text-xs">
            {spikes.map((s) => (
              <li key={s.categoryId} className="num-tabular flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-slate-800 dark:text-slate-200">{s.categoryName}</span>
                <span className="font-semibold text-rose-600 dark:text-rose-400">
                  +{s.deltaPct}% (+{formatMaskedCurrency(s.deltaAmount, hideAmounts)})
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Deep Multi-Month Search Panel */}
      {showSearch && (
        <div className="space-y-3 border-t border-stone-200/80 pt-3 dark:border-slate-800">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-6">
            <input aria-label="Tìm giao dịch không dấu xuyên nhiều tháng" type="text" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Tìm tên món, ghi chú, ví (không cần dấu)..." className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950" />
            <select aria-label="Lọc loại giao dịch" value={filterKind} onChange={(e) => setFilterKind(e.target.value as 'all' | 'expense' | 'income')} className="rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
              <option value="all">Thu &amp; Chi</option>
              <option value="expense">Chỉ Chi tiêu</option>
              <option value="income">Chỉ Thu nhập</option>
            </select>
            <select aria-label="Lọc theo ví" value={filterWalletId} onChange={(e) => setFilterWalletId(e.target.value)} className="rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
              <option value="">Tất cả ví</option>
              {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            <select aria-label="Lọc theo hạng mục" value={filterCategoryId} onChange={(e) => setFilterCategoryId(e.target.value)} className="rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
              <option value="">Tất cả hạng mục</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <div className="flex gap-1">
              <input aria-label="Số tiền tối thiểu" type="text" inputMode="numeric" value={minAmount} onChange={(e) => setMinAmount(e.target.value.replace(/\D/g, ''))} placeholder="Từ đ" className="num-tabular min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
              <input aria-label="Số tiền tối đa" type="text" inputMode="numeric" value={maxAmount} onChange={(e) => setMaxAmount(e.target.value.replace(/\D/g, ''))} placeholder="Đến đ" className="num-tabular min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            Tìm thấy <strong>{filteredTxs.length}</strong> giao dịch (tối đa 40 kết quả mới nhất trong {rangeMonths} tháng).
          </p>

          {filteredTxs.length > 0 && (
            <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
              {filteredTxs.map((tx) => {
                const dayStr = formatDateDmy(formatLocalDateKey(new Date(tx.occurred_at)));
                return (
                  <li key={tx.id} className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/80 bg-white/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {stripTransferTag(tx.note || '') || '(Không ghi chú)'}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {dayStr} • {walletNameMap.get(tx.wallet_id) ?? 'Ví'} • {(tx.category_id && catNameMap.get(tx.category_id)) || 'Khác'}
                      </p>
                    </div>
                    <span className={`num-tabular shrink-0 font-semibold ${tx.kind === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {tx.kind === 'income' ? '+' : '-'}{formatMaskedCurrency(tx.amount, hideAmounts)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
});
