import { memo, useMemo } from 'react';
import { BarChart3, Download, PieChart } from 'lucide-react';
import { usePrivacy } from '../../components/PrivacyContext';
import {
  buildTransactionsCsv,
  computeExpenseBreakdown,
  computeLast7DaysExpense,
  downloadTextFile,
} from '../../lib/analytics';
import type { TransactionRecord } from '../../lib/domainTypes';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { useTodayKey } from '../../lib/useTodayKey';

interface FinanceChartsPanelProps {
  monthKey: string;
  transactions: TransactionRecord[];
  walletNameMap: Map<string, string>;
  catNameMap: Map<string, string>;
}

export const FinanceChartsPanel = memo(function FinanceChartsPanel({
  monthKey,
  transactions,
  walletNameMap,
  catNameMap,
}: FinanceChartsPanelProps) {
  const todayKey = useTodayKey();
  const { hideAmounts } = usePrivacy();
  const slices = useMemo(
    () => computeExpenseBreakdown(transactions, catNameMap),
    [transactions, catNameMap],
  );
  const bars = useMemo(
    () => computeLast7DaysExpense(transactions, todayKey),
    [transactions, todayKey],
  );
  const maxBar = Math.max(1, ...bars.map((b) => b.amount));

  const totalExpense = useMemo(
    () => slices.reduce((sum, s) => sum + s.amount, 0),
    [slices],
  );
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;

  const handleExportCsv = () => {
    const csv = buildTransactionsCsv(transactions, walletNameMap, catNameMap);
    downloadTextFile(`chi-tieu-${monthKey}.csv`, csv, 'text/csv;charset=utf-8');
  };

  return (
    <div className="perf-section grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Donut chart */}
      <section className="glass-panel rounded-2xl p-5 lg:col-span-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <PieChart className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
            <span>Cơ cấu chi tiêu ({monthKey})</span>
          </h2>
          <button
            type="button"
            disabled={!transactions.length}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-stone-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
            <span>Xuất Excel (.csv)</span>
          </button>
        </div>

        {!slices.length ? (
          <p className="mt-4 text-xs text-slate-500">Chưa có khoản chi nào trong tháng {monthKey}.</p>
        ) : (
          <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row">
            <svg className="h-28 w-28 shrink-0 -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
              <circle cx="48" cy="48" r={radius} fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="12" />
              {slices.map((slice) => {
                const ratio = totalExpense > 0 ? slice.amount / totalExpense : 0;
                const segLen = Math.max(0, Math.min(circumference, ratio * circumference));
                const dashArray = `${segLen} ${Math.max(0, circumference - segLen)}`;
                const dashOffset = -runningOffset;
                runningOffset += segLen;
                return (
                  <circle
                    key={slice.categoryId}
                    cx="48"
                    cy="48"
                    r={radius}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth="12"
                    strokeDasharray={dashArray}
                    strokeDashoffset={dashOffset}
                  />
                );
              })}
            </svg>
            <ul className="w-full flex-1 space-y-1.5 text-xs">
              {slices.map((s) => (
                <li key={s.categoryId} className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                    <span className="truncate text-slate-700 dark:text-slate-200">{s.label}</span>
                  </span>
                  <span className="num-tabular shrink-0 font-semibold text-slate-900 dark:text-slate-100">
                    {s.pct}% ({formatMaskedCurrency(s.amount, hideAmounts)})
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* 7-day trend */}
      <section className="glass-panel rounded-2xl p-5 lg:col-span-6">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <BarChart3 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <span>Xu hướng chi 7 ngày gần nhất</span>
        </h2>
        <div className="mt-4 flex h-32 items-end justify-between gap-2 pt-4">
          {bars.map((bar) => {
            const heightPct = bar.amount > 0 ? Math.max(8, Math.round((bar.amount / maxBar) * 100)) : 4;
            return (
              <div key={bar.dateKey} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <span className="num-tabular text-[10px] text-slate-500">
                  {bar.amount > 0 ? (hideAmounts ? '***' : `${Math.round(bar.amount / 1000)}k`) : ''}
                </span>
                <div
                  title={`${bar.dateKey}: ${formatMaskedCurrency(bar.amount, hideAmounts)}`}
                  style={{ height: `${heightPct}%` }}
                  className={`w-full max-w-[28px] rounded-t-lg transition-all ${
                    bar.amount > 0
                      ? 'bg-gradient-to-t from-amber-500 to-amber-300 dark:from-amber-500/80 dark:to-amber-300'
                      : 'bg-stone-200 dark:bg-slate-800'
                  }`}
                />
                <span className="num-tabular text-[10px] font-medium text-slate-500">{bar.shortLabel}</span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
});
