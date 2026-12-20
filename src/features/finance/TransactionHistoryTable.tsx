import { memo, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Layers, List, Pencil, Search, Trash2, X } from 'lucide-react';
import { usePrivacy } from '../../components/PrivacyContext';
import type {
  ExpenseCategoryRecord,
  TransactionKind,
  TransactionRecord,
  WalletRecord,
} from '../../lib/domainTypes';
import {
  formatAmountInput,
  groupTransactionsByCategory,
  isTransferTransaction,
  parseAmountInput,
  stripTransferTag,
} from '../../lib/finance';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { formatLocalDateKey } from '../../lib/timezone';
import type { UpdateTransactionInput } from './financeService';

interface TransactionHistoryTableProps {
  monthKey: string;
  transactions: TransactionRecord[];
  wallets: WalletRecord[];
  categories: ExpenseCategoryRecord[];
  walletNameMap: Map<string, string>;
  catNameMap: Map<string, string>;
  onUpdate: (tx: TransactionRecord, patch: UpdateTransactionInput) => Promise<boolean>;
  onDelete: (id: string, tx?: TransactionRecord) => void;
}

type HistoryViewMode = 'grouped' | 'list';
type HistoryKindFilter = 'all' | TransactionKind;

export const TransactionHistoryTable = memo(function TransactionHistoryTable({
  monthKey,
  transactions,
  wallets,
  categories,
  walletNameMap,
  catNameMap,
  onUpdate,
  onDelete,
}: TransactionHistoryTableProps) {
  const { hideAmounts } = usePrivacy();
  const [sectionCollapsed, setSectionCollapsed] = useState(false);
  const [viewMode, setViewMode] = useState<HistoryViewMode>('grouped');
  const [kindFilter, setKindFilter] = useState<HistoryKindFilter>('all');
  const [walletFilter, setWalletFilter] = useState<string>('all');
  const [searchText, setSearchText] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [editKind, setEditKind] = useState<TransactionKind>('expense');
  const [editWalletId, setEditWalletId] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editAmountText, setEditAmountText] = useState('');
  const [editNote, setEditNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const editFormRef = useRef<HTMLDivElement | null>(null);

  const startEditTx = (tx: TransactionRecord) => {
    setEditingTx(tx);
    setEditKind(tx.kind);
    setEditWalletId(tx.wallet_id);
    setEditCategoryId(tx.category_id ?? '');
    setEditAmountText(String(Math.round(tx.amount)));
    setEditNote(tx.note ?? '');
    setConfirmDeleteId(null);
    window.setTimeout(() => {
      editFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
  };

  const handleEditKindChange = (nextKind: TransactionKind) => {
    setEditKind(nextKind);
    const validForKind = categories.some((c) => c.id === editCategoryId && c.kind === nextKind);
    if (!validForKind) setEditCategoryId('');
  };

  const handleSaveEdit = async () => {
    if (!editingTx) return;
    const parsedAmt = parseAmountInput(editAmountText);
    if (parsedAmt <= 0 || !editWalletId) return;
    const safeCategoryId = categories.some((c) => c.id === editCategoryId && c.kind === editKind)
      ? editCategoryId
      : null;
    setSavingEdit(true);
    try {
      const ok = await onUpdate(editingTx, {
        wallet_id: editWalletId,
        category_id: safeCategoryId,
        kind: editKind,
        amount: parsedAmt,
        note: editNote,
      });
      if (ok) setEditingTx(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRequestDelete = (tx: TransactionRecord) => {
    if (confirmDeleteId !== tx.id) {
      setConfirmDeleteId(tx.id);
      return;
    }
    setConfirmDeleteId(null);
    onDelete(tx.id, tx);
  };

  const filteredTransactions = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return transactions.filter((t) => {
      if (kindFilter !== 'all' && t.kind !== kindFilter) return false;
      if (walletFilter !== 'all' && t.wallet_id !== walletFilter) return false;
      if (!q) return true;
      const catName = (t.category_id && catNameMap.get(t.category_id)) || 'Khác';
      const walName = walletNameMap.get(t.wallet_id) ?? '';
      return (
        (t.note ?? '').toLowerCase().includes(q) ||
        catName.toLowerCase().includes(q) ||
        walName.toLowerCase().includes(q)
      );
    });
  }, [transactions, kindFilter, walletFilter, searchText, catNameMap, walletNameMap]);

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

      {!sectionCollapsed && transactions.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              aria-label="Tìm kiếm giao dịch"
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm theo ghi chú, hạng mục, ví..."
              className="w-full rounded-xl border border-stone-200 bg-white/80 py-1.5 pr-3 pl-8 text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/70"
            />
          </div>
          <select
            aria-label="Lọc theo ví"
            value={walletFilter}
            onChange={(e) => setWalletFilter(e.target.value)}
            className="rounded-xl border border-stone-200 bg-white/80 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950/70"
          >
            <option value="all">Tất cả ví</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {editingTx && (
        <div ref={editFormRef} className="animate-fade-up mt-3 space-y-2 rounded-xl border border-amber-400/60 bg-amber-500/8 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-amber-800 dark:text-amber-300">
              Sửa giao dịch ngày {formatLocalDateKey(new Date(editingTx.occurred_at))}
            </span>
            <button
              type="button"
              aria-label="Đóng khung sửa giao dịch"
              onClick={() => setEditingTx(null)}
              className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <select
              aria-label="Sửa loại thu chi"
              value={editKind}
              onChange={(e) => handleEditKindChange(e.target.value as TransactionKind)}
              className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="expense">Chi tiêu</option>
              <option value="income">Thu nhập</option>
            </select>
            <input
              aria-label="Sửa số tiền"
              type="text"
              inputMode="numeric"
              value={editAmountText}
              onChange={(e) => setEditAmountText(e.target.value.replace(/\D/g, ''))}
              placeholder="Số tiền"
              className="num-tabular rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              aria-label="Sửa ví giao dịch"
              value={editWalletId}
              onChange={(e) => setEditWalletId(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Sửa hạng mục"
              value={editCategoryId}
              onChange={(e) => setEditCategoryId(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Khác</option>
              {categories
                .filter((c) => c.kind === editKind)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <input
              aria-label="Sửa ghi chú"
              type="text"
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
              placeholder="Ghi chú"
              className="col-span-2 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs sm:col-span-1 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="num-tabular text-[11px] text-amber-700 dark:text-amber-300">
              = {formatAmountInput(parseAmountInput(editAmountText))} đ
            </span>
            <button
              type="button"
              disabled={savingEdit || parseAmountInput(editAmountText) <= 0}
              onClick={() => void handleSaveEdit()}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{savingEdit ? 'Đang lưu...' : 'Lưu sửa đổi'}</span>
            </button>
          </div>
        </div>
      )}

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
            const isTransferGroup = Boolean(group.isTransfer);
            const isIncome = group.kind === 'income';
            return (
              <div
                key={group.groupKey}
                className={`list-virtual-row overflow-hidden rounded-xl border border-l-4 border-stone-200/80 bg-white/55 dark:border-slate-800 dark:bg-slate-950/45 ${
                  isTransferGroup ? 'border-l-sky-500' : isIncome ? 'border-l-emerald-500' : 'border-l-rose-500'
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
                            isTransferGroup
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              : isIncome
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {isTransferGroup ? 'Chuyển ví' : isIncome ? 'Thu' : 'Chi'} • {group.items.length} khoản
                        </span>
                      </div>
                      {!isTransferGroup && (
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
                      )}
                    </div>
                  </div>

                  <span
                    className={`num-tabular shrink-0 text-xs font-bold ${
                      isTransferGroup
                        ? 'text-sky-700 dark:text-sky-400'
                        : isIncome
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {isTransferGroup ? '' : isIncome ? '+' : '-'}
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
                          <th className="py-1.5 text-right font-medium">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-slate-800/70">
                        {group.items.map((tx) => {
                          const rowIncome = tx.kind === 'income';
                          const confirming = confirmDeleteId === tx.id;
                          return (
                            <tr key={tx.id}>
                              <td className="num-tabular py-2 pr-3 whitespace-nowrap text-slate-500">
                                {formatLocalDateKey(new Date(tx.occurred_at))}
                              </td>
                              <td className="py-2 pr-3 font-medium text-slate-800 dark:text-slate-200">
                                {isTransferTransaction(tx) ? stripTransferTag(tx.note || '') : (tx.note || '(Không ghi chú)')}
                              </td>
                              <td className="py-2 pr-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                                {walletNameMap.get(tx.wallet_id) ?? '—'}
                              </td>
                              <td
                                className={`num-tabular py-2 pr-3 text-right font-semibold whitespace-nowrap ${
                                  rowIncome
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-rose-700 dark:text-rose-400'
                                }`}
                              >
                                {rowIncome ? '+' : '-'}
                                {formatMaskedCurrency(tx.amount, hideAmounts)}
                              </td>
                              <td className="py-2 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {!isTransferTransaction(tx) && !confirming && (
                                    <button
                                      type="button"
                                      aria-label="Sửa giao dịch"
                                      onClick={() => startEditTx(tx)}
                                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-stone-100 hover:text-amber-600 dark:hover:bg-slate-800"
                                    >
                                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  )}
                                  {confirming && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="rounded-lg border border-stone-300 px-2 py-1 text-[10px] text-slate-600 dark:border-slate-700 dark:text-slate-300"
                                    >
                                      Hủy
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    aria-label={confirming ? 'Xác nhận xóa giao dịch' : 'Xóa giao dịch'}
                                    onClick={() => handleRequestDelete(tx)}
                                    className={
                                      confirming
                                        ? 'rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-700'
                                        : 'inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40'
                                    }
                                  >
                                    {confirming ? (isTransferTransaction(tx) ? 'Xóa 2 chiều?' : 'Xóa?') : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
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
              {filteredTransactions.map((tx) => {
                const confirming = confirmDeleteId === tx.id;
                const transfer = isTransferTransaction(tx);
                return (
                  <tr key={tx.id}>
                    <td className="num-tabular py-2 pr-3 text-slate-500">
                      {formatLocalDateKey(new Date(tx.occurred_at))}
                    </td>
                    <td className="py-2 pr-3 font-medium">
                      {transfer ? 'Chuyển ví nội bộ' : (tx.category_id && catNameMap.get(tx.category_id)) || 'Khác'}
                    </td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                      {walletNameMap.get(tx.wallet_id) ?? '—'}
                    </td>
                    <td className="py-2 pr-3 text-slate-500">
                      {transfer ? stripTransferTag(tx.note || '') : (tx.note || '—')}
                    </td>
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
                    <td className="py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {!transfer && !confirming && (
                          <button
                            type="button"
                            aria-label="Sửa giao dịch"
                            onClick={() => startEditTx(tx)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-stone-100 hover:text-amber-600 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                        {confirming && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-stone-300 px-2 py-1 text-[10px] text-slate-600 dark:border-slate-700 dark:text-slate-300"
                          >
                            Hủy
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={confirming ? 'Xác nhận xóa giao dịch' : 'Xóa giao dịch'}
                          onClick={() => handleRequestDelete(tx)}
                          className={
                            confirming
                              ? 'rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-700'
                              : 'inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40'
                          }
                        >
                          {confirming ? (transfer ? 'Xóa 2 chiều?' : 'Xóa?') : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
});
