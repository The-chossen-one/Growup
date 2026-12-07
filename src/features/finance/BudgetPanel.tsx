import { useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import type {
  BudgetRecord,
  ExpenseCategoryRecord,
  TransactionRecord,
} from '../../lib/domainTypes';
import { computeBudgetProgress, formatCurrency } from '../../lib/finance';

interface BudgetPanelProps {
  monthKey: string;
  categories: ExpenseCategoryRecord[];
  budgets: BudgetRecord[];
  transactions: TransactionRecord[];
  busy: boolean;
  onSaveBudget: (categoryId: string, limitAmount: number) => Promise<void>;
}

export function BudgetPanel({
  monthKey,
  categories,
  budgets,
  transactions,
  busy,
  onSaveBudget,
}: BudgetPanelProps) {
  const expenseCategories = categories.filter((c) => c.kind === 'expense');
  const [categoryId, setCategoryId] = useState('');
  const [limitAmount, setLimitAmount] = useState('');

  const effectiveCatId = categoryId || expenseCategories[0]?.id || '';
  const progressList = computeBudgetProgress(budgets, transactions);
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!effectiveCatId) return;
    await onSaveBudget(effectiveCatId, Number(limitAmount));
    setLimitAmount('');
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
        Ngân sách tháng {monthKey}
      </h2>

      <form onSubmit={handleSubmit} className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-[150px] flex-1">
          <label htmlFor="budget-cat" className="mb-1 block text-[11px] text-slate-500">
            Hạng mục chi
          </label>
          <select
            id="budget-cat"
            value={effectiveCatId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            {expenseCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="w-36">
          <label htmlFor="budget-limit" className="mb-1 block text-[11px] text-slate-500">
            Hạn mức tháng
          </label>
          <input
            id="budget-limit"
            type="number"
            min={1}
            required
            value={limitAmount}
            onChange={(e) => setLimitAmount(e.target.value)}
            placeholder="2000000"
            className="num-tabular w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <button
          type="submit"
          disabled={busy || !expenseCategories.length}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
        >
          Đặt hạn mức
        </button>
      </form>

      {!progressList.length ? (
        <p className="mt-4 text-xs text-slate-500">
          Chưa đặt hạn mức ngân sách cho tháng này.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {progressList.map((item) => (
            <li key={item.budgetId} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                  {item.isExceeded && (
                    <AlertTriangle className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                  )}
                  {categoryNameById.get(item.categoryId) ?? 'Hạng mục'}
                </span>
                <span className="num-tabular text-slate-600 dark:text-slate-300">
                  {formatCurrency(item.spentAmount)} / {formatCurrency(item.limitAmount)} ({item.usagePct}%)
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full transition-all ${
                    item.isExceeded
                      ? 'bg-rose-600'
                      : item.usagePct >= 80
                        ? 'bg-amber-500'
                        : 'bg-slate-900 dark:bg-slate-200'
                  }`}
                  style={{ width: `${Math.min(100, item.usagePct)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
