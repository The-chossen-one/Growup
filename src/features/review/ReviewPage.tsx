import { useState } from 'react';
import { DailyReviewPanel } from './DailyReviewPanel';
import { DisciplineHeatmap } from './DisciplineHeatmap';
import { EnergyCorrelatorPanel } from './EnergyCorrelatorPanel';
import { MonthlyGrowthPanel } from './MonthlyGrowthPanel';
import { WeeklyAiCoachPanel } from './WeeklyAiCoachPanel';

export function ReviewPage() {
  const [tab, setTab] = useState<'daily' | 'monthly'>('daily');

  return (
    <div className="space-y-5">
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setTab('daily')}
          className={`rounded-md px-4 py-1.5 text-xs font-medium ${
            tab === 'daily'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          Bảng Cuối ngày (Hoàn thành / Chưa hoàn thành)
        </button>
        <button
          type="button"
          onClick={() => setTab('monthly')}
          className={`rounded-md px-4 py-1.5 text-xs font-medium ${
            tab === 'monthly'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          Thống kê Tăng trưởng Cuối tháng
        </button>
      </div>

      <DisciplineHeatmap />
      <EnergyCorrelatorPanel />
      <WeeklyAiCoachPanel />
      {tab === 'daily' ? <DailyReviewPanel /> : <MonthlyGrowthPanel />}
    </div>
  );
}
