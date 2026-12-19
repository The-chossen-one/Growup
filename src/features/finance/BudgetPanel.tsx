import { memo, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { usePrivacy } from '../../components/PrivacyContext';
import type {
  BudgetRecord,
  ExpenseCategoryRecord,
  TransactionRecord,
} from '../../lib/domainTypes';
import {
  computeBudgetProgress,
  computeSafeToSpendDaily,
  formatAmountInput,
  parseAmountInput,
} from '../../lib/finance';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { useTodayKey } from '../../lib/useTodayKey';

const BUDGET_PRESETS = [
  { label: '500K', value: 500_000 },
  { label: '1 Triệu', value: 1_000_000 },
  { label: '2 Triệu', value: 2_000_000 },
  { label: '3 Triệu', value: 3_000_000 },
  { label: '5 Triệu', value: 5_000_000 },
];

interface BudgetPanelProps {
  monthKey: string;
  categories: ExpenseCategoryRecord[];
  budgets: BudgetRecord[];
  transactions: TransactionRecord[];
  busy: boolean;
  onSaveBudget: (categoryId: string, limitAmount: number) => Promise<boolean>;
}

export const BudgetPanel = memo(function BudgetPanel({
  monthKey,
  categories,
  budgets,
  transactions,
  busy,
  onSaveBudget,
}: BudgetPanelProps) {
  const { hideAmounts } = usePrivacy();
  const todayKey = useTodayKey();
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.kind === 'expense'),
    [categories],
  );
  const [categoryId, setCategoryId] = useState('');
  const [limitText, setLimitText] = useState('');
  const [limitFocused, setLimitFocused] = useState(false);

  const effectiveCatId = categoryId || expenseCategories[0]?.id || '';
  const numericLimit = parseAmountInput(limitText);
  const progressList = useMemo(
    () => computeBudgetProgress(budgets, transactions),
    [budgets, transactions],
  );
  const safeSpend = useMemo(
    () => computeSafeToSpendDaily(budgets, transactions, monthKey, todayKey),
    [budgets, transactions, monthKey, todayKey],
  );
  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!effectiveCatId || numericLimit <= 0) return;
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const ok = await onSaveBudget(effectiveCatId, numericLimit);
    if (ok) {
      setLimitText('');
    }
  };

  return (
    <section className="glass-panel rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Hạn mức chi tiêu ({monthKey})
          </h2>
          <p className="text-[11px] text-slate-500">
            Chọn nhanh mốc tiền hoặc nhập số có dấu chấm tách hàng nghìn
          </p>
        </div>
        {progressList.length > 0 && (
          <span className="num-tabular rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {progressList.length} hạng mục
          </span>
        )}
      </div>

      {safeSpend.totalBudget > 0 && (
        <div
          className={`mt-3.5 rounded-xl border p-3 text-xs ${
            safeSpend.exceededCount > 0 || safeSpend.isOverPace
              ? 'border-rose-400/50 bg-rose-500/8 dark:border-rose-500/35'
              : safeSpend.warningCount > 0
                ? 'border-amber-400/50 bg-amber-500/8 dark:border-amber-400/35'
                : 'border-emerald-400/40 bg-emerald-500/8 dark:border-emerald-400/30'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Mức tiêu an toàn còn lại ({safeSpend.daysRemaining} ngày)
              </p>
              <p className="num-tabular text-base font-bold text-slate-900 dark:text-white">
                {formatMaskedCurrency(safeSpend.safePerDay, hideAmounts)} / ngày
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Dự báo cả tháng</p>
              <p
                className={`num-tabular text-xs font-semibold ${
                  safeSpend.isOverPace
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {formatMaskedCurrency(safeSpend.projectedMonthSpend, hideAmounts)} /{' '}
                {formatMaskedCurrency(safeSpend.totalBudget, hideAmounts)}
              </p>
            </div>
          </div>
          {(safeSpend.exceededCount > 0 || safeSpend.warningCount > 0) && (
            <p className="mt-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
              {safeSpend.exceededCount > 0
                ? `Cảnh báo: ${safeSpend.exceededCount} hạng mục đã vượt hạn mức tháng.`
                : `Lưu ý: ${safeSpend.warningCount} hạng mục đã chạm từ 80% hạn mức.`}
            </p>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label htmlFor="budget-cat" className="mb-1 block text-[11px] font-medium text-slate-500">
              Hạng mục chi
            </label>
            <select
              id="budget-cat"
              value={effectiveCatId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white/85 px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950/85"
            >
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-5">
            <div className="mb-1 flex items-center justify-between gap-1">
              <label htmlFor="budget-limit" className="text-[11px] font-medium text-slate-500">
                Số tiền hạn mức
              </label>
              {numericLimit > 0 && (
                <span className="num-tabular text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  = {formatAmountInput(numericLimit)} đ
                </span>
              )}
            </div>
            <div className="relative">
              <input
                id="budget-limit"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                required
                value={limitFocused ? limitText : limitText ? formatAmountInput(numericLimit) : ''}
                onFocus={() => {
                  setLimitFocused(true);
                  setLimitText(numericLimit > 0 ? String(numericLimit) : '');
                }}
                onBlur={() => setLimitFocused(false)}
                onChange={(e) => setLimitText(e.target.value.replace(/\D/g, ''))}
                placeholder="2000000"
                className="num-tabular w-full rounded-xl border border-stone-300 bg-white/85 py-2 pr-9 pl-3 text-sm font-semibold outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/85"
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs font-semibold text-slate-400">
                đ
              </span>
            </div>
          </div>

          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              disabled={busy || !expenseCategories.length || numericLimit <= 0}
              className="inline-flex w-full items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 md:active:scale-95 dark:bg-amber-400 dark:text-slate-950 dark:hover:bg-amber-300"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Lưu</span>
            </button>
          </div>
        </div>

        {/* 1-tap clean budget presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500">Chọn nhanh:</span>
          {BUDGET_PRESETS.map((preset) => {
            const active = numericLimit === preset.value;
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => {
                  setLimitFocused(false);
                  setLimitText(String(preset.value));
                }}
                className={`num-tabular rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:border-amber-400 dark:text-amber-300'
                    : 'border-stone-200 bg-stone-50/70 text-slate-600 hover:border-stone-300 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </form>

      {!progressList.length ? (
        <p className="mt-4 rounded-xl border border-dashed border-stone-200 px-3.5 py-3 text-xs text-slate-500 dark:border-slate-800">
          Chưa đặt hạn mức nào cho tháng này. Chọn hạng mục và bấm mốc tiền phía trên để bắt đầu.
        </p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {progressList.map((item) => (
            <li key={item.budgetId}>
              <button
                type="button"
                onClick={() => {
                  setCategoryId(item.categoryId);
                  setLimitFocused(false);
                  setLimitText(String(item.limitAmount));
                }}
                title="Bấm để sửa nhanh hạn mức hạng mục này"
                className="w-full rounded-xl border border-stone-200/80 bg-white p-3 text-left transition-colors hover:border-amber-400/60 dark:border-slate-800/80 dark:bg-slate-950/90"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    {item.isExceeded && (
                      <AlertTriangle className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
                    )}
                    {categoryNameById.get(item.categoryId) ?? 'Hạng mục'}
                  </span>
                  <span className="num-tabular text-slate-600 dark:text-slate-300">
                    <strong>{formatMaskedCurrency(item.spentAmount, hideAmounts)}</strong> / {formatMaskedCurrency(item.limitAmount, hideAmounts)} ({item.usagePct}%)
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200/80 dark:bg-slate-800">
                  <div
                    className={`h-full md:transition-[width] md:duration-300 ${
                      item.isExceeded
                        ? 'bg-rose-500'
                        : item.usagePct >= 80
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, item.usagePct)}%` }}
                  />
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
});
