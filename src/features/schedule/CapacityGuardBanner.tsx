import { AlertTriangle, ArrowRight, Gauge } from 'lucide-react';
import { formatDateDmy } from '../../lib/calendar';
import { loadLocalSettings } from '../../lib/offlineCache';
import { computeDayCapacity } from '../../lib/productivityUtils';
import type { TaskRecord, UserSettings } from '../../lib/types';

interface CapacityGuardBannerProps {
  userId: string;
  dayTasks: TaskRecord[];
  lightestNextDate: string | null;
  busy: boolean;
  onDeferLowPriority: (tasks: TaskRecord[], targetDate: string) => void;
}

export function CapacityGuardBanner({
  userId,
  dayTasks,
  lightestNextDate,
  busy,
  onDeferLowPriority,
}: CapacityGuardBannerProps) {
  const settings = loadLocalSettings<UserSettings>(userId);
  const report = computeDayCapacity(
    dayTasks,
    settings?.work_start_time ?? '08:00',
    settings?.work_end_time ?? '22:00',
  );

  if (report.plannedMinutes === 0) return null;

  const barPct = Math.min(100, report.usagePct);
  const tone = report.usagePct >= 100
    ? 'border-rose-400/60 bg-rose-50/75 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/35 dark:text-rose-200'
    : report.isOverloaded
      ? 'border-amber-400/60 bg-amber-50/75 text-amber-900 dark:border-amber-400/40 dark:bg-amber-950/30 dark:text-amber-200'
      : 'border-stone-200/80 bg-white/60 text-slate-700 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300';

  return (
    <div className={`rounded-2xl border p-3.5 text-xs ${tone}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {report.isOverloaded ? (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
          ) : (
            <Gauge className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          )}
          <span className="font-semibold">
            Tải trọng ngày: {report.plannedMinutes}/{report.availableMinutes} phút ({report.usagePct}%)
          </span>
        </div>

        {report.isOverloaded && report.deferrableTasks.length > 0 && lightestNextDate && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onDeferLowPriority(report.deferrableTasks, lightestNextDate)}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
          >
            <span>Đẩy {report.deferrableTasks.length} việc P3–P4 sang {formatDateDmy(lightestNextDate)}</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
        <div
          style={{ width: `${barPct}%` }}
          className={`h-full rounded-full transition-all ${
            report.usagePct >= 100
              ? 'bg-rose-500'
              : report.isOverloaded
                ? 'bg-amber-500'
                : 'bg-emerald-500'
          }`}
        />
      </div>

      {report.isOverloaded && (
        <p className="mt-1.5 text-[11px] opacity-85">
          Cảnh báo quá tải: lịch đang sát ngưỡng sức chứa ({report.excessMinutes > 0 ? `dư ${report.excessMinutes} phút` : 'trên 85%'}). Nên giữ P1–P2 và dời bớt việc phụ để tránh bị đánh quá giờ.
        </p>
      )}
    </div>
  );
}
