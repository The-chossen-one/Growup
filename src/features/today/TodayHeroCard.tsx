import { memo, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Flame, Play, Sparkles, Wallet } from 'lucide-react';
import { DEFAULT_TIMEZONE } from '../../lib/timezone';
import type { TaskRecord } from '../../lib/types';

interface TodayHeroCardProps {
  doneCount: number;
  totalCount: number;
  completionPct: number;
  bestCurrentStreak: number;
  nextPriorityTask: TaskRecord | null;
  onStartNextFocus: (task: TaskRecord) => void;
}

const HOUR_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: DEFAULT_TIMEZONE,
  hour: '2-digit',
  hour12: false,
});

const DATE_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  timeZone: DEFAULT_TIMEZONE,
  weekday: 'long',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const CLOCK_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  timeZone: DEFAULT_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function getVietnameseGreeting(now: Date): { greeting: string; dateLabel: string; clock: string } {
  const hour = Number(HOUR_FORMATTER.format(now));
  const greeting =
    hour < 12
      ? 'Chào buổi sáng, Ký chủ'
      : hour < 18
        ? 'Chào buổi chiều, Ký chủ'
        : 'Chào buổi tối, Ký chủ';

  return {
    greeting,
    dateLabel: DATE_FORMATTER.format(now),
    clock: CLOCK_FORMATTER.format(now),
  };
}

export const TodayHeroCard = memo(function TodayHeroCard({
  doneCount,
  totalCount,
  completionPct,
  bestCurrentStreak,
  nextPriorityTask,
  onStartNextFocus,
}: TodayHeroCardProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const { greeting, dateLabel, clock } = getVietnameseGreeting(now);
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (completionPct / 100) * circumference;

  return (
    <section className="bg-hero-surface relative overflow-hidden rounded-2xl border border-[var(--accent-border)] p-4 text-slate-900 sm:p-6 dark:text-slate-100">
      <div className="flex items-start justify-between gap-3 sm:items-center sm:gap-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs sm:gap-2">
            <span className="num-tabular rounded-full border border-[var(--accent-border)] bg-white/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800 dark:bg-white/10 dark:text-slate-100">
              {clock}
            </span>
            <span className="hidden capitalize text-slate-600 sm:inline dark:text-slate-300">{dateLabel}</span>
            <span className="theme-accent-pill inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold">
              <Flame className="h-3 w-3" aria-hidden="true" />
              <span className="num-tabular">Streak {bestCurrentStreak} ngày</span>
            </span>
          </div>

          <h2 className="mt-2 text-lg font-semibold tracking-tight text-slate-900 sm:mt-3 sm:text-2xl dark:text-white">
            {greeting}
          </h2>
          <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
            {nextPriorityTask
              ? `Việc ưu tiên tiếp theo: ${nextPriorityTask.title} (${nextPriorityTask.estimated_minutes} phút).`
              : totalCount > 0
                ? 'Bạn đã hoàn thành toàn bộ lịch trình hôm nay. Chốt bảng đối soát cuối ngày nhé.'
                : 'Chưa có nhiệm vụ nào cho hôm nay. Lập kế hoạch nhanh để khởi động kỷ luật.'}
          </p>
        </div>

        {/* Compact side-by-side SVG Completion Ring on mobile & desktop */}
        <div className="flex shrink-0 flex-col items-center gap-1">
          <div className={`relative h-[74px] w-[74px] sm:h-24 sm:w-24 ${completionPct >= 100 && totalCount > 0 ? 'ring-complete-glow' : ''}`}>
            <svg className="h-full w-full -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
              <circle
                cx="48"
                cy="48"
                r={radius}
                fill="none"
                className="stroke-slate-900/12 dark:stroke-slate-400/22"
                strokeWidth="7"
              />
              <circle
                cx="48"
                cy="48"
                r={radius}
                fill="none"
                stroke={completionPct >= 70 ? '#10B981' : 'var(--accent-ring)'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="num-tabular text-sm font-bold text-slate-900 sm:text-lg dark:text-white">
                {completionPct}%
              </span>
              <span className="num-tabular text-[9px] text-slate-500 sm:text-[10px] dark:text-slate-400">
                {doneCount}/{totalCount}
              </span>
            </div>
          </div>
          <span className="hidden text-[11px] font-medium text-slate-600 sm:inline dark:text-slate-300">
            Tiến độ hôm nay
          </span>
        </div>
      </div>

      <div className="mt-3.5 grid grid-cols-2 gap-2 sm:mt-4 sm:flex sm:flex-wrap sm:items-center">
        {nextPriorityTask ? (
          <button
            type="button"
            onClick={() => onStartNextFocus(nextPriorityTask)}
            className="theme-accent-btn col-span-2 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm transition active:scale-[0.98] sm:col-span-1"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Vào Focus việc ưu tiên ngay</span>
          </button>
        ) : (
          <Link
            to="/schedule"
            className="theme-accent-btn col-span-2 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm transition active:scale-[0.98] sm:col-span-1"
          >
            <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Lên lịch hôm nay</span>
          </Link>
        )}

        <Link
          to="/finance"
          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-stone-300/90 bg-white/80 px-3 py-2 text-xs font-medium text-slate-700 transition active:scale-[0.98] hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
        >
          <Wallet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
          <span>Ghi chi tiêu</span>
        </Link>

        <Link
          to="/ai"
          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-stone-300/90 bg-white/80 px-3 py-2 text-xs font-medium text-slate-700 transition active:scale-[0.98] hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
        >
          <Sparkles className="h-3.5 w-3.5 text-sky-600 dark:text-sky-300" aria-hidden="true" />
          <span>Hỏi Gemini Pro</span>
        </Link>
      </div>
    </section>
  );
});
