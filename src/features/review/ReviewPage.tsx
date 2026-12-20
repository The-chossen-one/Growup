import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText, Flame, SlidersHorizontal, Timer, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { usePrivacy } from '../../components/PrivacyContext';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { computeAutoWeeklyGrowthSummary, formatSignedDelta } from '../../lib/review';
import { useTodayKey } from '../../lib/useTodayKey';
import { useAuth } from '../auth/AuthContext';
import { DailyReviewPanel } from './DailyReviewPanel';
import { DisciplineHeatmap } from './DisciplineHeatmap';
import { EnergyCorrelatorPanel } from './EnergyCorrelatorPanel';
import { MonthlyGrowthPanel } from './MonthlyGrowthPanel';
import { MonthlyReportExportModal } from './MonthlyReportExportModal';
import { fetchMonthlyGrowth, listRecentDailyReviews } from './reviewService';
import { WeeklyAiCoachPanel } from './WeeklyAiCoachPanel';

export function ReviewPage() {
  const { user } = useAuth();
  const { hideAmounts } = usePrivacy();
  const todayKey = useTodayKey();
  const currentMonthKey = todayKey.slice(0, 7);
  const [tab, setTab] = useState<'growth' | 'tools'>('growth');
  const [exportOpen, setExportOpen] = useState(false);

  const historyQuery = useQuery({
    queryKey: ['review', 'history', user?.id, todayKey],
    queryFn: () => (user ? listRecentDailyReviews(user.id, todayKey, 84) : Promise.resolve([])),
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const currentMonthQuery = useQuery({
    queryKey: ['review', 'monthly', user?.id, currentMonthKey],
    queryFn: () => fetchMonthlyGrowth(currentMonthKey, user?.id),
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const weekly = useMemo(
    () => computeAutoWeeklyGrowthSummary(historyQuery.data ?? [], todayKey),
    [historyQuery.data, todayKey],
  );

  const monthData = currentMonthQuery.data;
  const focusHours30d = Math.round((weekly.focusMinutes30d / 60) * 10) / 10;

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="glass-panel inline-flex rounded-xl p-1">
          <button
            type="button"
            onClick={() => setTab('growth')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === 'growth'
                ? 'theme-accent-btn shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tăng trưởng Tự động</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('tools')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === 'tools'
                ? 'theme-accent-btn shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Chi tiết ngày &amp; Cố vấn AI</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FileText className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
            <span>Xuất báo cáo tháng (PDF)</span>
          </button>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Tự động cập nhật từ Lịch, Focus, Thói quen &amp; Chi tiêu
          </span>
        </div>
      </div>

      {/* Zero-touch automatic growth summary KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-4">
        <div className="glass-panel motion-card rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] text-slate-500">Kỷ luật 7 ngày qua</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="num-tabular text-xl font-bold text-slate-900 dark:text-white">
              {weekly.thisWeekDisciplinePct}%
            </span>
            <span
              className={`num-tabular inline-flex items-center gap-0.5 text-[11px] font-semibold ${
                weekly.deltaDisciplinePct > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : weekly.deltaDisciplinePct < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-400'
              }`}
            >
              {weekly.deltaDisciplinePct > 0 && <TrendingUp className="h-3 w-3" aria-hidden="true" />}
              {weekly.deltaDisciplinePct < 0 && <TrendingDown className="h-3 w-3" aria-hidden="true" />}
              <span>{formatSignedDelta(weekly.deltaDisciplinePct, '%')}</span>
            </span>
          </div>
          <p className="mt-0.5 text-[10px] text-slate-400">so với 7 ngày trước ({weekly.prevWeekDisciplinePct}%)</p>
        </div>

        <div className="glass-panel motion-card rounded-2xl p-3.5 sm:p-4">
          <p className="flex items-center gap-1 text-[11px] text-slate-500">
            <Timer className="h-3 w-3 text-sky-500" aria-hidden="true" />
            <span>Focus 30 ngày</span>
          </p>
          <p className="num-tabular mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {focusHours30d} giờ
          </p>
          <p className="num-tabular mt-0.5 text-[10px] text-slate-400">{weekly.focusMinutes30d} phút tập trung thực</p>
        </div>

        <div className="glass-panel motion-card rounded-2xl p-3.5 sm:p-4">
          <p className="flex items-center gap-1 text-[11px] text-slate-500">
            <Flame className="h-3 w-3 text-amber-500" aria-hidden="true" />
            <span>Ngày đạt kỷ luật</span>
          </p>
          <p className="num-tabular mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {weekly.streakDays84d} ngày
          </p>
          <p className="num-tabular mt-0.5 text-[10px] text-slate-400">
            trong {weekly.activeDays84d} ngày có hoạt động (12 tuần)
          </p>
        </div>

        <div className="glass-panel motion-card rounded-2xl p-3.5 sm:p-4">
          <p className="flex items-center gap-1 text-[11px] text-slate-500">
            <Wallet className="h-3 w-3 text-emerald-500" aria-hidden="true" />
            <span>Tiết kiệm ({currentMonthKey})</span>
          </p>
          <p className="num-tabular mt-1 truncate text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
            {formatMaskedCurrency(monthData?.net_savings ?? 0, hideAmounts)}
          </p>
          <p className="num-tabular mt-0.5 text-[10px] text-slate-400">
            {monthData
              ? `So với tháng trước: ${
                  hideAmounts
                    ? '*** đ'
                    : monthData.delta_net_savings >= 0
                      ? `+${formatMaskedCurrency(monthData.delta_net_savings, false)}`
                      : formatMaskedCurrency(monthData.delta_net_savings, false)
                }`
              : 'Đang tổng hợp...'}
          </p>
        </div>
      </div>

      {tab === 'growth' ? (
        <>
          <MonthlyGrowthPanel />
          <DisciplineHeatmap />
        </>
      ) : (
        <>
          <WeeklyAiCoachPanel />
          <EnergyCorrelatorPanel />
          <DailyReviewPanel />
        </>
      )}
      <MonthlyReportExportModal
        open={exportOpen}
        monthKey={currentMonthKey}
        userEmail={user?.email ?? ''}
        monthData={monthData}
        weekly={weekly}
        hideAmounts={hideAmounts}
        onClose={() => setExportOpen(false)}
      />
    </div>
  );
}
