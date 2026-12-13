import { useEffect, useState } from 'react';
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

function getVietnameseGreeting(now: Date): { greeting: string; dateLabel: string; clock: string } {
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: DEFAULT_TIMEZONE,
    hour: '2-digit',
    hour12: false,
  }).format(now);
  const hour = Number(hourStr);

  const greeting =
    hour < 12
      ? 'Chào buổi sáng, Ký chủ'
      : hour < 18
        ? 'Chào buổi chiều, Ký chủ'
        : 'Chào buổi tối, Ký chủ';

  const dateLabel = new Intl.DateTimeFormat('vi-VN', {
    timeZone: DEFAULT_TIMEZONE,
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(now);

  const clock = new Intl.DateTimeFormat('vi-VN', {
    timeZone: DEFAULT_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);

  return { greeting, dateLabel, clock };
}

export function TodayHeroCard({
  doneCount,
  totalCount,
  completionPct,
  bestCurrentStreak,
  nextPriorityTask,
  onStartNextFocus,
}: TodayHeroCardProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const { greeting, dateLabel, clock } = getVietnameseGreeting(now);
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (completionPct / 100) * circumference;

  return (
    <section className="bg-hero-surface relative overflow-hidden rounded-2xl border border-amber-200/80 p-5 text-slate-900 sm:p-6 dark:border-slate-800 dark:text-slate-100">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="num-tabular rounded-full border border-amber-300/80 bg-white/80 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-800 dark:border-white/15 dark:bg-white/10 dark:text-amber-300">
              {clock}
            </span>
            <span className="capitalize text-slate-600 dark:text-slate-300">{dateLabel}</span>
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-100/80 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300">
              <Flame className="h-3 w-3" aria-hidden="true" />
              <span className="num-tabular">Streak {bestCurrentStreak} ngày</span>
            </span>
          </div>

          <h2 className="mt-3 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
            {greeting}
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            {nextPriorityTask
              ? `Việc ưu tiên tiếp theo: ${nextPriorityTask.title} (${nextPriorityTask.estimated_minutes} phút).`
              : totalCount > 0
                ? 'Bạn đã hoàn thành toàn bộ lịch trình hôm nay. Chốt bảng đối soát cuối ngày nhé.'
                : 'Chưa có nhiệm vụ nào cho hôm nay. Lập kế hoạch nhanh để khởi động kỷ luật.'}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {nextPriorityTask ? (
              <button
                type="button"
                onClick={() => onStartNextFocus(nextPriorityTask)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.98] dark:bg-amber-400 dark:text-slate-950 dark:hover:bg-amber-300"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Vào Focus việc ưu tiên ngay</span>
              </button>
            ) : (
              <Link
                to="/schedule"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.98] dark:bg-amber-400 dark:text-slate-950 dark:hover:bg-amber-300"
              >
                <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Lên lịch hôm nay</span>
              </Link>
            )}

            <Link
              to="/finance"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-300/90 bg-white/80 px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <Wallet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
              <span>Ghi chi tiêu</span>
            </Link>

            <Link
              to="/ai"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-300/90 bg-white/80 px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <Sparkles className="h-3.5 w-3.5 text-sky-600 dark:text-sky-300" aria-hidden="true" />
              <span>Hỏi Gemini Pro</span>
            </Link>
          </div>
        </div>

        {/* Crisp SVG Completion Ring */}
        <div className="flex shrink-0 items-center gap-4 self-start sm:flex-col sm:items-center sm:gap-1.5">
          <div className={`relative h-24 w-24 ${completionPct >= 100 && totalCount > 0 ? 'ring-complete-glow' : ''}`}>
            <svg className="h-24 w-24 -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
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
                stroke={completionPct >= 70 ? '#10B981' : '#F59E0B'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="num-tabular text-lg font-bold text-slate-900 dark:text-white">
                {completionPct}%
              </span>
              <span className="num-tabular text-[10px] text-slate-500 dark:text-slate-400">
                {doneCount}/{totalCount} việc
              </span>
            </div>
          </div>
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
            Tiến độ hôm nay
          </span>
        </div>
      </div>
    </section>
  );
}
