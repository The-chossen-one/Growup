import { memo, useEffect, useMemo, useState } from 'react';
import { BarChart3, Check, Copy, Download, FileSpreadsheet, PieChart, X } from 'lucide-react';
import { usePrivacy } from '../../components/PrivacyContext';
import {
  buildExpenseSlipCsv,
  buildExpenseSlipData,
  buildExpenseSlipText,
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
  const [slipOpen, setSlipOpen] = useState(false);
  const [slipCompact, setSlipCompact] = useState(true);
  const [copiedSlip, setCopiedSlip] = useState(false);

  const slices = useMemo(
    () => computeExpenseBreakdown(transactions, catNameMap),
    [transactions, catNameMap],
  );
  const trendAnchorDate = useMemo(() => {
    if (todayKey.startsWith(monthKey)) return todayKey;
    const [y, m] = monthKey.split('-').map(Number);
    if (!y || !m) return todayKey;
    const lastDay = new Date(y, m, 0).getDate();
    return `${monthKey}-${String(lastDay).padStart(2, '0')}`;
  }, [monthKey, todayKey]);

  const bars = useMemo(
    () => computeLast7DaysExpense(transactions, trendAnchorDate),
    [transactions, trendAnchorDate],
  );
  const expenseSlip = useMemo(
    () => buildExpenseSlipData(transactions, walletNameMap, catNameMap),
    [transactions, walletNameMap, catNameMap],
  );
  const maxBar = Math.max(1, ...bars.map((b) => b.amount));

  const totalExpense = useMemo(
    () => slices.reduce((sum, s) => sum + s.amount, 0),
    [slices],
  );
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;

  useEffect(() => {
    if (!slipOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSlipOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [slipOpen]);

  const handleExportSlipCsv = () => {
    const csv = buildExpenseSlipCsv(transactions, walletNameMap, catNameMap, monthKey, slipCompact);
    downloadTextFile(`phieu-chi-tieu-${monthKey}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleCopySlip = async () => {
    try {
      const text = buildExpenseSlipText(expenseSlip, monthKey, slipCompact);
      await navigator.clipboard.writeText(text);
      setCopiedSlip(true);
      window.setTimeout(() => setCopiedSlip(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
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
            disabled={expenseSlip.transactionCount === 0}
            onClick={() => setSlipOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-stone-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="h-3 w-3" aria-hidden="true" />
            <span>Xuất phiếu chi tiêu</span>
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
          <span>
            {todayKey.startsWith(monthKey)
              ? 'Xu hướng chi 7 ngày gần nhất'
              : `Xu hướng chi 7 ngày cuối tháng ${monthKey}`}
          </span>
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
                  className={`w-full max-w-[28px] rounded-t-lg transition-colors ${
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

      {slipOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="expense-slip-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 md:backdrop-blur-sm"
          onClick={() => setSlipOpen(false)}
        >
          <div
            className="glass-panel flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-stone-200/80 px-5 py-4 dark:border-slate-800">
              <div>
                <h3 id="expense-slip-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Phiếu chi tiêu ({monthKey})
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Tách hạng mục theo từng ngày • Tự động lọc số tiền cao → thấp trong từng hạng mục
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng phiếu chi tiêu"
                onClick={() => setSlipOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-stone-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/70 bg-stone-50/70 px-5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
              <div className="flex flex-wrap items-center gap-2">
                <span className="num-tabular rounded-lg bg-rose-500/12 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  Tổng chi: {formatMaskedCurrency(expenseSlip.totalExpense, hideAmounts)}
                </span>
                <span className="num-tabular text-[11px] text-slate-500 dark:text-slate-400">
                  {expenseSlip.dayCount} ngày • {expenseSlip.transactionCount} khoản
                </span>
              </div>

              <div className="inline-flex rounded-xl border border-stone-200 bg-white p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setSlipCompact(true)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition ${
                    slipCompact ? 'theme-accent-btn' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Gọn theo ngày
                </button>
                <button
                  type="button"
                  onClick={() => setSlipCompact(false)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition ${
                    !slipCompact ? 'theme-accent-btn' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Chi tiết
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {!expenseSlip.days.length ? (
                <p className="text-xs text-slate-500">Chưa có khoản chi nào trong tháng {monthKey}.</p>
              ) : (
                expenseSlip.days.map((day) => (
                  <div
                    key={day.dateKey}
                    className="rounded-xl border border-stone-200/80 bg-white/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/55"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-stone-200/70 pb-2 dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <span className="num-tabular text-xs font-bold text-slate-900 dark:text-slate-100">
                          {day.dateLabel}
                        </span>
                        <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {day.categories.length} hạng mục
                        </span>
                      </div>
                      <span className="num-tabular text-xs font-bold text-rose-700 dark:text-rose-400">
                        -{formatMaskedCurrency(day.totalAmount, hideAmounts)}
                      </span>
                    </div>

                    <div className="mt-2.5 space-y-2">
                      {day.categories.map((cat) => (
                        <div
                          key={cat.categoryId}
                          className="rounded-lg border border-stone-200/60 bg-stone-50/70 px-3 py-2 dark:border-slate-800/80 dark:bg-slate-900/60"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-800 dark:text-slate-100">
                              {cat.categoryName}{' '}
                              <span className="text-[10px] font-normal text-slate-500">({cat.items.length})</span>
                            </span>
                            <span className="num-tabular font-semibold text-rose-700 dark:text-rose-300">
                              {formatMaskedCurrency(cat.totalAmount, hideAmounts)}
                            </span>
                          </div>

                          {slipCompact ? (
                            <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                              {cat.items
                                .map((item) => `${item.note} (${formatMaskedCurrency(item.amount, hideAmounts)})`)
                                .join(' · ')}
                            </p>
                          ) : (
                            <ul className="mt-1.5 space-y-1 border-t border-stone-200/60 pt-1.5 text-[11px] dark:border-slate-800">
                              {cat.items.map((item) => (
                                <li key={item.id} className="flex items-center justify-between gap-2">
                                  <span className="min-w-0 truncate text-slate-700 dark:text-slate-200">
                                    {item.note}{' '}
                                    <span className="text-[10px] text-slate-400">• {item.walletName}</span>
                                  </span>
                                  <span className="num-tabular shrink-0 font-medium text-slate-900 dark:text-slate-100">
                                    {formatMaskedCurrency(item.amount, hideAmounts)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-200/80 px-5 py-3 dark:border-slate-800">
              <button
                type="button"
                disabled={expenseSlip.transactionCount === 0}
                onClick={() => void handleCopySlip()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-stone-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedSlip ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{copiedSlip ? 'Đã sao chép' : 'Sao chép phiếu'}</span>
              </button>
              <button
                type="button"
                disabled={expenseSlip.transactionCount === 0}
                onClick={handleExportSlipCsv}
                className="theme-accent-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold shadow-sm disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tải Excel (.csv)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
