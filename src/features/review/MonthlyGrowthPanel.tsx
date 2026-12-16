import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { usePrivacy } from '../../components/PrivacyContext';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { formatSignedDelta } from '../../lib/review';
import { formatMonthKey } from '../../lib/timezone';
import { useAuth } from '../auth/AuthContext';
import { fetchMonthlyGrowth } from './reviewService';

interface GrowthRow {
  label: string;
  currentText: string;
  prevText: string;
  deltaText: string;
  deltaNumeric: number;
  lowerIsBetter?: boolean;
}

export function MonthlyGrowthPanel() {
  const { user } = useAuth();
  const { hideAmounts } = usePrivacy();
  const [monthKey, setMonthKey] = useState(() => formatMonthKey(new Date()));

  const growthQuery = useQuery({
    queryKey: ['review', 'monthly', user?.id, monthKey],
    queryFn: () => fetchMonthlyGrowth(monthKey, user?.id),
    enabled: Boolean(user),
  });

  const data = growthQuery.data;
  const fmtMoney = (v: number) => formatMaskedCurrency(v, hideAmounts);
  const fmtSignedMoney = (v: number) =>
    hideAmounts ? '*** đ' : v > 0 ? `+${fmtMoney(v)}` : fmtMoney(v);

  const rows: GrowthRow[] = data
    ? [
        {
          label: 'Tỷ lệ hoàn thành kế hoạch',
          currentText: `${data.task_completion_pct}% (${data.tasks_completed}/${data.tasks_planned})`,
          prevText: `${data.prev_task_completion_pct}%`,
          deltaText: formatSignedDelta(data.delta_task_completion_pct, '%'),
          deltaNumeric: data.delta_task_completion_pct,
        },
        {
          label: 'Tổng thời gian tập trung thực tế',
          currentText: `${data.focus_minutes_total} phút`,
          prevText: `${data.prev_focus_minutes_total} phút`,
          deltaText: formatSignedDelta(data.delta_focus_minutes, ' phút'),
          deltaNumeric: data.delta_focus_minutes,
        },
        {
          label: 'Lượt hoàn thành thói quen',
          currentText: `${data.habits_completed_count} lượt`,
          prevText: `${data.prev_habits_completed_count} lượt`,
          deltaText: formatSignedDelta(data.delta_habits_completed, ' lượt'),
          deltaNumeric: data.delta_habits_completed,
        },
        {
          label: 'Số ngày giữ vững Streak kỷ luật',
          currentText: `${data.streak_days_preserved} ngày`,
          prevText: `${data.prev_streak_days_preserved} ngày`,
          deltaText: formatSignedDelta(data.delta_streak_days, ' ngày'),
          deltaNumeric: data.delta_streak_days,
        },
        {
          label: 'Tổng chi tiêu trong tháng',
          currentText: fmtMoney(data.total_expense),
          prevText: fmtMoney(data.prev_total_expense),
          deltaText: fmtSignedMoney(data.delta_expense),
          deltaNumeric: data.delta_expense,
          lowerIsBetter: true,
        },
        {
          label: 'Tiết kiệm ròng (Thu - Chi)',
          currentText: fmtMoney(data.net_savings),
          prevText: fmtMoney(data.prev_net_savings),
          deltaText: fmtSignedMoney(data.delta_net_savings),
          deltaNumeric: data.delta_net_savings,
        },
      ]
    : [];

  return (
    <section className="glass-panel rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Bảng số liệu tăng trưởng bản thân theo tháng
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Tự động liên kết dữ liệu từ Lịch, Focus, Thói quen và Chi tiêu giữa 2 tháng liền kề (không cần nhập thủ công).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="growth-month" className="text-xs font-medium text-slate-600 dark:text-slate-400">
            Tháng:
          </label>
          <input
            id="growth-month"
            type="month"
            value={monthKey}
            onChange={(e) => {
              if (e.target.value) setMonthKey(e.target.value);
            }}
            className="num-tabular rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
      </div>

      {growthQuery.isError && (
        <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          {growthQuery.error instanceof Error
            ? growthQuery.error.message
            : 'Không tải được số liệu tăng trưởng.'}
        </p>
      )}

      {growthQuery.isLoading ? (
        <p className="mt-4 text-xs text-slate-500">Đang tổng hợp số liệu tháng...</p>
      ) : data ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <th className="py-2.5 pr-4 font-medium">Chỉ số tăng trưởng</th>
                <th className="num-tabular py-2.5 pr-4 font-medium">Tháng {data.month_key}</th>
                <th className="num-tabular py-2.5 pr-4 font-medium">Tháng {data.prev_month_key}</th>
                <th className="py-2.5 text-right font-medium">Tiến trình Tăng / Giảm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((row) => {
                const isPositive = row.lowerIsBetter
                  ? row.deltaNumeric < 0
                  : row.deltaNumeric > 0;
                const isNegative = row.lowerIsBetter
                  ? row.deltaNumeric > 0
                  : row.deltaNumeric < 0;

                return (
                  <tr key={row.label}>
                    <td className="py-3 pr-4 font-medium text-slate-800 dark:text-slate-200">
                      {row.label}
                    </td>
                    <td className="num-tabular py-3 pr-4 font-semibold text-slate-900 dark:text-slate-100">
                      {row.currentText}
                    </td>
                    <td className="num-tabular py-3 pr-4 text-slate-500">{row.prevText}</td>
                    <td className="num-tabular py-3 text-right font-semibold">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          isPositive
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : isNegative
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-500'
                        }`}
                      >
                        {row.deltaNumeric > 0 && <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />}
                        {row.deltaNumeric < 0 && <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />}
                        <span>{row.deltaText}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
