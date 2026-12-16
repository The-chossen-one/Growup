import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Flame } from 'lucide-react';
import { build90DayHeatmapCells } from '../../lib/analytics';
import { useTodayKey } from '../../lib/useTodayKey';
import { useAuth } from '../auth/AuthContext';
import { listRecentDailyReviews } from './reviewService';

const LEVEL_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-stone-200/80 dark:bg-slate-800/80',
  1: 'bg-amber-200 dark:bg-amber-900/60',
  2: 'bg-amber-400 dark:bg-amber-600/80',
  3: 'bg-emerald-400 dark:bg-emerald-600/85',
  4: 'bg-emerald-600 dark:bg-emerald-400',
};

export function DisciplineHeatmap() {
  const { user } = useAuth();
  const todayKey = useTodayKey();

  const historyQuery = useQuery({
    queryKey: ['review', 'history', user?.id, todayKey],
    queryFn: () => (user ? listRecentDailyReviews(user.id, todayKey, 84) : Promise.resolve([])),
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const cells = useMemo(
    () => build90DayHeatmapCells(historyQuery.data ?? [], todayKey, 84),
    [historyQuery.data, todayKey],
  );
  const preservedCount = cells.filter((c) => c.streakPreserved).length;

  return (
    <section className="glass-panel rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Flame className="h-4 w-4 text-emerald-500" aria-hidden="true" />
            <span>Bản đồ nhiệt kỷ luật (12 tuần gần nhất)</span>
          </h2>
          <p className="text-[11px] text-slate-500">
            Tự động đồng bộ từ Lịch, Focus và Thói quen (không cần chốt sổ thủ công) — đạt kỷ luật {preservedCount}/84 ngày
          </p>
        </div>
        <div className="flex items-center gap-1 text-[10px] text-slate-500">
          <span>Ít</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span key={lvl} className={`h-3 w-3 rounded-[3px] ${LEVEL_COLORS[lvl]}`} />
          ))}
          <span>Cao</span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-12 gap-1 sm:grid-cols-14">
        {cells.map((cell) => (
          <div
            key={cell.dateKey}
            title={`${cell.dateKey}: ${cell.disciplinePct}%${cell.streakPreserved ? ' (Giữ Streak)' : ''}`}
            className={`aspect-square rounded-[4px] transition hover:scale-110 ${LEVEL_COLORS[cell.level]}`}
          />
        ))}
      </div>
    </section>
  );
}
