import { useState, type FormEvent } from 'react';
import { PlusCircle } from 'lucide-react';
import type {
  ExpenseCategoryRecord,
  TransactionKind,
  WalletRecord,
} from '../../lib/domainTypes';
import type { CreateTransactionInput } from './financeService';

interface FinanceQuickAddProps {
  wallets: WalletRecord[];
  categories: ExpenseCategoryRecord[];
  busy: boolean;
  onAdd: (input: CreateTransactionInput) => Promise<void>;
}

export function FinanceQuickAdd({ wallets, categories, busy, onAdd }: FinanceQuickAddProps) {
  const [kind, setKind] = useState<TransactionKind>('expense');
  const [walletId, setWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  const filteredCategories = categories.filter((c) => c.kind === kind);
  const effectiveWalletId = walletId || wallets[0]?.id || '';
  const effectiveCategoryId =
    filteredCategories.some((c) => c.id === categoryId)
      ? categoryId
      : filteredCategories[0]?.id || '';

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const numericAmount = Number(amount);
    await onAdd({
      wallet_id: effectiveWalletId,
      category_id: effectiveCategoryId || null,
      kind,
      amount: numericAmount,
      note,
    });
    setAmount('');
    setNote('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Ghi nhận Thu / Chi nhanh
        </h2>
        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setKind('expense')}
            className={`rounded-md px-3 py-1 text-xs font-medium ${
              kind === 'expense'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Chi tiêu
          </button>
          <button
            type="button"
            onClick={() => setKind('income')}
            className={`rounded-md px-3 py-1 text-xs font-medium ${
              kind === 'income'
                ? 'bg-emerald-700 text-white dark:bg-emerald-500 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Thu nhập
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="md:col-span-3">
          <label htmlFor="tx-amount" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Số tiền (VND)
          </label>
          <input
            id="tx-amount"
            type="number"
            min={1}
            step="any"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="50000"
            className="num-tabular w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="md:col-span-3">
          <label htmlFor="tx-wallet" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Ví
          </label>
          <select
            id="tx-wallet"
            value={effectiveWalletId}
            onChange={(e) => setWalletId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            {!wallets.length ? (
              <option value="">Tạo ví trước</option>
            ) : (
              wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="tx-cat" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Hạng mục
          </label>
          <select
            id="tx-cat"
            value={effectiveCategoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            {!filteredCategories.length ? (
              <option value="">Chưa có hạng mục</option>
            ) : (
              filteredCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="tx-note" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Ghi chú ngắn
          </label>
          <input
            id="tx-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Cơm trưa, mua sách..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
      </div>

      <div className="mt-4">
        <button
          type="submit"
          disabled={busy || !wallets.length}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
        >
          <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Lưu giao dịch</span>
        </button>
      </div>
    </form>
  );
}
