import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, BatteryFull, BatteryLow, BatteryMedium, Moon } from 'lucide-react';
import {
  correlateEnergyWithDiscipline,
  loadEnergyLogs,
  saveEnergyLog,
  syncEnergyLogsFromCloud,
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

const SLEEP_HOUR_PRESETS = [5, 6, 6.5, 7, 7.5, 8, 9] as const;

export function EnergyCorrelatorPanel() {
  const { user } = useAuth();
  const todayKey = useTodayKey();
  const [logs, setLogs] = useState<EnergyLogEntry[]>(() => (user ? loadEnergyLogs(user.id) : []));

  useEffect(() => {
    if (!user) {
      setLogs([]);
      return;
    }
    let active = true;
    setLogs(loadEnergyLogs(user.id));
    void syncEnergyLogsFromCloud(user.id).then((synced) => {
      if (active) setLogs(synced);
    });
    return () => {
      active = false;
    };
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
    setLogs(saveEnergyLog(user.id, todayKey, level, todayEntry?.sleepHours, todayEntry?.sleepQuality));
  };

  const handleSelectSleepHours = (hours: number) => {
    if (!user) return;
    const baseLevel: EnergyLevel = todayEntry?.level ?? (hours >= 7 ? 'high' : hours >= 6 ? 'ok' : 'low');
    setLogs(saveEnergyLog(user.id, todayKey, baseLevel, hours, todayEntry?.sleepQuality));
  };

  const handleSelectSleepQuality = (quality: 1 | 2 | 3 | 4 | 5) => {
    if (!user) return;
    const baseLevel: EnergyLevel = todayEntry?.level ?? (quality >= 4 ? 'high' : quality >= 3 ? 'ok' : 'low');
    setLogs(saveEnergyLog(user.id, todayKey, baseLevel, todayEntry?.sleepHours, quality));
  };

  return (
    <section className="glass-panel rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Activity className="h-4 w-4 text-sky-600 dark:text-sky-300" aria-hidden="true" />
            <span>Nhật ký Năng lượng, Giấc ngủ &amp; Tương quan kỷ luật</span>
          </h2>
          <p className="text-[11px] text-slate-500">
            Chấm 1 chạm mức năng lượng và số giờ ngủ hôm nay để tìm nhịp sinh học đạt hiệu suất cao nhất.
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
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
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

      {/* Quick 1-tap sleep hours & quality strip */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-stone-200/80 bg-white/55 px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/45">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
            <Moon className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
            <span>Giờ ngủ đêm qua:</span>
          </span>
          {SLEEP_HOUR_PRESETS.map((h) => {
            const active = todayEntry?.sleepHours === h;
            return (
              <button
                key={h}
                type="button"
                onClick={() => handleSelectSleepHours(h)}
                className={`num-tabular min-h-[30px] rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition active:scale-95 ${
                  active
                    ? 'theme-accent-btn border-transparent'
                    : 'border-stone-200 bg-white/80 text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {h}h
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500">Độ sâu (1 Tệ → 5 Sâu):</span>
          {([1, 2, 3, 4, 5] as const).map((q) => (
            <button
              key={q}
              type="button"
              aria-pressed={todayEntry?.sleepQuality === q}
              aria-label={`Độ sâu giấc ngủ mức ${q} trên 5`}
              onClick={() => handleSelectSleepQuality(q)}
              className={`num-tabular h-9 w-9 rounded-lg border text-xs font-semibold transition-colors md:active:scale-95 ${
                todayEntry?.sleepQuality === q
                  ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                  : 'border-stone-200 bg-white/80 text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
              }`}
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3.5 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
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
        <div className="rounded-xl border border-indigo-200/80 bg-indigo-500/5 p-2.5 dark:border-indigo-900/60 dark:bg-indigo-950/20">
          <p className="text-[11px] text-indigo-700 dark:text-indigo-300">Giấc ngủ TB</p>
          <p className="num-tabular mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100">
            {correlation.avgSleepHours !== null ? `${correlation.avgSleepHours}h` : '—'}
          </p>
          <p className="text-[10px] text-slate-400">mỗi đêm</p>
        </div>
      </div>

      <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">{correlation.insight}</p>
      <p className="mt-1 text-[11px] text-indigo-700 dark:text-indigo-300">{correlation.sleepInsight}</p>
    </section>
  );
}
