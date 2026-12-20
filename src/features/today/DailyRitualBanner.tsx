import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Moon, Sun } from 'lucide-react';
import { formatDateDmy } from '../../lib/calendar';
import { shiftDateKey } from '../../lib/schedule';
import { DEFAULT_TIMEZONE } from '../../lib/timezone';
import type { TaskRecord } from '../../lib/types';

interface DailyRitualBannerProps {
  todayKey: string;
  monthTasks: TaskRecord[];
  todayRemainingCount: number;
  onCarryOverYesterday: (tasks: TaskRecord[]) => Promise<void>;
}

function getLocalHour(): number {
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: DEFAULT_TIMEZONE,
    hour: '2-digit',
    hour12: false,
  }).format(new Date());
  return Number(hourStr) % 24;
}

export function DailyRitualBanner({
  todayKey,
  monthTasks,
  todayRemainingCount,
  onCarryOverYesterday,
}: DailyRitualBannerProps) {
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  const yesterdayKey = shiftDateKey(todayKey, -1);
  const yesterdayLeftovers = monthTasks.filter(
    (t) => t.scheduled_date === yesterdayKey && t.status !== 'done',
  );
  const localHour = getLocalHour();
  const isEvening = localHour >= 20;

  if (yesterdayLeftovers.length > 0) {
    return (
      <aside className="glass-panel animate-fade-up flex flex-wrap items-center justify-between gap-3 rounded-2xl border-amber-400/45 p-4 dark:border-amber-400/30">
        <div className="flex items-start gap-2.5">
          <Sun className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
          <div className="text-xs">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Nghi thức đầu ngày: còn {yesterdayLeftovers.length} việc từ hôm qua ({formatDateDmy(yesterdayKey).replace(/-/g, '/')}) chưa hoàn thành
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
              Dời nhanh toàn bộ sang hôm nay để tiếp tục xử lý mà không bỏ sót đầu việc.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onCarryOverYesterday(yesterdayLeftovers);
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
          >
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{busy ? 'Đang dời...' : `Dời ${yesterdayLeftovers.length} việc sang hôm nay`}</span>
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="rounded-lg px-2 py-1 text-[11px] text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800"
          >
            Bỏ qua
          </button>
        </div>
      </aside>
    );
  }

  if (isEvening && todayRemainingCount > 0) {
    return (
      <aside className="glass-panel animate-fade-up flex flex-wrap items-center justify-between gap-3 rounded-2xl border-indigo-400/40 p-4 dark:border-indigo-400/30">
        <div className="flex items-start gap-2.5">
          <Moon className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500 dark:text-indigo-300" aria-hidden="true" />
          <div className="text-xs">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Nhắc chốt sổ cuối ngày: còn {todayRemainingCount} nhiệm vụ chưa hoàn thành
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
              Kiểm tra đốt lửa Streak trước 00:00 và chốt bảng đối soát để ghi nhận vào bản đồ nhiệt kỷ luật.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/review"
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-400 dark:text-slate-950"
          >
            <span>Chốt sổ cuối ngày</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="rounded-lg px-2 py-1 text-[11px] text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800"
          >
            Ẩn
          </button>
        </div>
      </aside>
    );
  }

  return null;
}
