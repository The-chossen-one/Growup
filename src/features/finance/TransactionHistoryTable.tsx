import { memo, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Layers, List, Trash2 } from 'lucide-react';
import { usePrivacy } from '../../components/PrivacyContext';
import type { TransactionKind, TransactionRecord } from '../../lib/domainTypes';
import { groupTransactionsByCategory } from '../../lib/finance';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { formatLocalDateKey } from '../../lib/timezone';

interface TransactionHistoryTableProps {
  monthKey: string;
  transactions: TransactionRecord[];
  walletNameMap: Map<string, string>;
  catNameMap: Map<string, string>;
  onDelete: (id: string) => void;
}

type HistoryViewMode = 'grouped' | 'list';
type HistoryKindFilter = 'all' | TransactionKind;

export const TransactionHistoryTable = memo(function TransactionHistoryTable({
  monthKey,
  transactions,
  walletNameMap,
  catNameMap,
  onDelete,
}: TransactionHistoryTableProps) {
  const { hideAmounts } = usePrivacy();
  const [sectionCollapsed, setSectionCollapsed] = useState(false);
  const [viewMode, setViewMode] = useState<HistoryViewMode>('grouped');
  const [kindFilter, setKindFilter] = useState<HistoryKindFilter>('all');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const filteredTransactions = useMemo(
    () => (kindFilter === 'all' ? transactions : transactions.filter((t) => t.kind === kindFilter)),
    [transactions, kindFilter],
  );

  const categoryGroups = useMemo(
    () => groupTransactionsByCategory(filteredTransactions, catNameMap),
    [filteredTransactions, catNameMap],
  );

  const allGroupsCollapsed =
    categoryGroups.length > 0 && categoryGroups.every((g) => Boolean(collapsedGroups[g.groupKey]));

  const toggleGroup = (groupKey: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }));
  };

  const toggleAllGroups = () => {
    if (allGroupsCollapsed) {
      setCollapsedGroups({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of categoryGroups) next[g.groupKey] = true;
      setCollapsedGroups(next);
    }
  };

  return (
    <section className="glass-panel perf-section rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={!sectionCollapsed}
          onClick={() => setSectionCollapsed((prev) => !prev)}
          className="flex min-h-[38px] items-center gap-2 text-left text-sm font-semibold text-slate-900 hover:opacity-85 dark:text-slate-100"
        >
          {sectionCollapsed ? (
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          )}
          <span>
            Lịch sử giao dịch tháng {monthKey} ({transactions.length})
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {!sectionCollapsed && transactions.length > 0 && (
            <>
              <div className="inline-flex rounded-xl border border-stone-200 p-0.5 text-[11px] dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setViewMode('grouped')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                    viewMode === 'grouped' ? 'theme-accent-btn' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Layers className="h-3 w-3" aria-hidden="true" />
                  <span>Theo hạng mục</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                    viewMode === 'list' ? 'theme-accent-btn' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <List className="h-3 w-3" aria-hidden="true" />
                  <span>Theo ngày</span>
                </button>
              </div>

              <div className="inline-flex rounded-xl border border-stone-200 p-0.5 text-[11px] dark:border-slate-700">
                {(
                  [
                    { key: 'all', label: 'Tất cả' },
                    { key: 'expense', label: 'Chi tiêu' },
                    { key: 'income', label: 'Thu nhập' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setKindFilter(opt.key)}
                    className={`rounded-lg px-2 py-1 font-medium transition ${
                      kindFilter === opt.key ? 'theme-accent-pill' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </>
          )}

          <button
            type="button"
            onClick={() => setSectionCollapsed((prev) => !prev)}
            className="rounded-xl border border-stone-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {sectionCollapsed ? 'Mở rộng' : 'Thu gọn'}
          </button>
        </div>
      </div>

      {sectionCollapsed ? (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Đã thu gọn {transactions.length} giao dịch ({categoryGroups.length} nhóm hạng mục). Bấm <strong>Mở rộng</strong> để xem chi tiết.
        </p>
      ) : !filteredTransactions.length ? (
        <p className="mt-3 text-xs text-slate-500">Chưa có giao dịch nào phù hợp trong tháng này.</p>
      ) : viewMode === 'grouped' ? (
        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Hiển thị {categoryGroups.length} nhóm hạng mục • Bấm từng nhóm để thu gọn hoặc xem khoản đã tiêu</span>
            <button
              type="button"
              onClick={toggleAllGroups}
              className="font-medium text-slate-600 underline hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              {allGroupsCollapsed ? 'Mở hết các nhóm' : 'Thu gọn hết các nhóm'}
            </button>
          </div>

          {categoryGroups.map((group) => {
            const isCollapsed = Boolean(collapsedGroups[group.groupKey]);
            const isIncome = group.kind === 'income';
            return (
              <div
                key={group.groupKey}
                className={`list-virtual-row overflow-hidden rounded-xl border border-l-4 border-stone-200/80 bg-white/55 dark:border-slate-800 dark:bg-slate-950/45 ${
                  isIncome ? 'border-l-emerald-500' : 'border-l-rose-500'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleGroup(group.groupKey)}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-stone-100/60 dark:hover:bg-slate-800/40"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {isCollapsed ? (
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {group.categoryName}
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                            isIncome
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {isIncome ? 'Thu' : 'Chi'} • {group.items.length} khoản
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-stone-200 dark:bg-slate-800">
                          <div
                            className={`h-full rounded-full ${isIncome ? 'bg-emerald-500' : 'bg-rose-500'}`}
                            style={{ width: `${Math.min(100, Math.max(4, group.sharePct))}%` }}
                          />
                        </div>
                        <span className="num-tabular text-[10px] text-slate-500 dark:text-slate-400">
                          {group.sharePct}% tổng {isIncome ? 'thu' : 'chi'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <span
                    className={`num-tabular shrink-0 text-xs font-bold ${
                      isIncome
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {isIncome ? '+' : '-'}
                    {formatMaskedCurrency(group.totalAmount, hideAmounts)}
                  </span>
                </button>

                {!isCollapsed && (
                  <div className="overflow-x-auto border-t border-stone-200/70 px-3.5 py-1.5 dark:border-slate-800/80">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-stone-100 text-[11px] text-slate-500 dark:border-slate-800/80">
                          <th className="py-1.5 pr-3 font-medium">Ngày</th>
                          <th className="py-1.5 pr-3 font-medium">Đã tiêu / Nội dung</th>
                          <th className="py-1.5 pr-3 font-medium">Ví</th>
                          <th className="py-1.5 pr-3 text-right font-medium">Số tiền</th>
                          <th className="py-1.5 text-right font-medium">Xóa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-slate-800/70">
                        {group.items.map((tx) => (
                          <tr key={tx.id}>
                            <td className="num-tabular py-2 pr-3 whitespace-nowrap text-slate-500">
                              {formatLocalDateKey(new Date(tx.occurred_at))}
                            </td>
                            <td className="py-2 pr-3 font-medium text-slate-800 dark:text-slate-200">
                              {tx.note || '(Không ghi chú)'}
                            </td>
                            <td className="py-2 pr-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                              {walletNameMap.get(tx.wallet_id) ?? '—'}
                            </td>
                            <td
                              className={`num-tabular py-2 pr-3 text-right font-semibold whitespace-nowrap ${
                                isIncome
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {isIncome ? '+' : '-'}
                              {formatMaskedCurrency(tx.amount, hideAmounts)}
                            </td>
                            <td className="py-2 text-right">
                              <button
                                type="button"
                                aria-label="Xóa giao dịch"
                                onClick={() => onDelete(tx.id)}
                                className="rounded p-1 text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <th className="py-2 pr-3 font-medium">Ngày</th>
                <th className="py-2 pr-3 font-medium">Hạng mục</th>
                <th className="py-2 pr-3 font-medium">Ví</th>
                <th className="py-2 pr-3 font-medium">Ghi chú</th>
                <th className="py-2 pr-3 text-right font-medium">Số tiền</th>
                <th className="py-2 text-right font-medium">Xóa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTransactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="num-tabular py-2 pr-3 text-slate-500">
                    {formatLocalDateKey(new Date(tx.occurred_at))}
                  </td>
                  <td className="py-2 pr-3 font-medium">
                    {(tx.category_id && catNameMap.get(tx.category_id)) || 'Khác'}
                  </td>
                  <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                    {walletNameMap.get(tx.wallet_id) ?? '—'}
                  </td>
                  <td className="py-2 pr-3 text-slate-500">{tx.note || '—'}</td>
                  <td
                    className={`num-tabular py-2 pr-3 text-right font-semibold ${
                      tx.kind === 'income'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {tx.kind === 'income' ? '+' : '-'}
                    {formatMaskedCurrency(tx.amount, hideAmounts)}
                  </td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      aria-label="Xóa giao dịch"
                      onClick={() => onDelete(tx.id)}
                      className="rounded p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
});
