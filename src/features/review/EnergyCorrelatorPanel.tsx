import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, BatteryFull, BatteryLow, BatteryMedium } from 'lucide-react';
import {
  correlateEnergyWithDiscipline,
  loadEnergyLogs,
  saveEnergyLog,
  type EnergyLevel,
  type EnergyLogEntry,
} from '../../lib/energyAndBackup';
import { useTodayKey } from '../../lib/useTodayKey';
import { useAuth } from '../auth/AuthContext';
import { listRecentDailyReviews } from './reviewService';

const ENERGY_OPTIONS: { level: EnergyLevel; label: string; icon: typeof BatteryFull; tone: string }[] = [
  { level: 'low', label: 'Mệt / Thiếu ngủ', icon: BatteryLow, tone: 'border-rose-400/50 bg-rose-500/12 text-rose-700 dark:text-rose-300' },
  { level: 'ok', label: 'Ổn định', icon: BatteryMedium, tone: 'border-amber-400/50 bg-amber-500/12 text-amber-800 dark:text-amber-300' },
  { level: 'high', label: 'Sung sức', icon: BatteryFull, tone: 'border-emerald-400/50 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' },
];

export function EnergyCorrelatorPanel() {
  const { user } = useAuth();
  const todayKey = useTodayKey();
  const [logs, setLogs] = useState<EnergyLogEntry[]>(() => (user ? loadEnergyLogs(user.id) : []));

  useEffect(() => {
    setLogs(user ? loadEnergyLogs(user.id) : []);
  }, [user]);

  const historyQuery = useQuery({
    queryKey: ['review', 'history', user?.id, todayKey],
    queryFn: () => (user ? listRecentDailyReviews(user.id, todayKey, 84) : Promise.resolve([])),
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const todayEntry = logs.find((l) => l.dateKey === todayKey) ?? null;
  const correlation = useMemo(
    () => correlateEnergyWithDiscipline(logs, historyQuery.data ?? []),
    [logs, historyQuery.data],
  );

  const handleSelect = (level: EnergyLevel) => {
    if (!user) return;
    setLogs(saveEnergyLog(user.id, todayKey, level));
  };

  return (
    <section className="glass-panel rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Activity className="h-4 w-4 text-sky-600 dark:text-sky-300" aria-hidden="true" />
            <span>Mức năng lượng hôm nay & Tương quan kỷ luật</span>
          </h2>
          <p className="text-[11px] text-slate-500">
            Chấm 1 chạm mức năng lượng để thấy mối liên hệ giữa thể lực và tỷ lệ hoàn thành công việc.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {ENERGY_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = todayEntry?.level === opt.level;
            return (
              <button
                key={opt.level}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelect(opt.level)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? opt.tone
                    : 'border-stone-200 bg-white/70 text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3.5 grid grid-cols-3 gap-2.5 text-xs">
        {ENERGY_OPTIONS.map((opt) => {
          const stat = correlation.byLevel[opt.level];
          return (
            <div key={opt.level} className="rounded-xl border border-stone-200/80 bg-white/60 p-2.5 dark:border-slate-800 dark:bg-slate-950/50">
              <p className="text-[11px] text-slate-500">{opt.label}</p>
              <p className="num-tabular mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100">
                {stat.count > 0 ? `${stat.avgDisciplinePct}%` : '—'}
              </p>
              <p className="text-[10px] text-slate-400">{stat.count} ngày đối soát</p>
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">{correlation.insight}</p>
    </section>
  );
}
