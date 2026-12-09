import { Link } from 'react-router-dom';
import { ArrowUpRight, BookMarked, ExternalLink, Flame, ListTodo, Timer } from 'lucide-react';
import type { DailyQuoteRecord } from '../../lib/domainTypes';
import { isSafeHttpUrl, pickDailyFallbackQuote } from '../ai/aiService';

interface TodaySidebarColumnProps {
  quote: DailyQuoteRecord | null;
  todayKey: string;
  focusTotal: number;
  bestCurrentStreak: number;
  backlogCount: number;
}

export function TodaySidebarColumn({
  quote,
  todayKey,
  focusTotal,
  bestCurrentStreak,
  backlogCount,
}: TodaySidebarColumnProps) {
  const activeQuote = quote ?? pickDailyFallbackQuote(todayKey);

  return (
    <div className="animate-fade-up stagger-2 space-y-5 lg:col-span-5">
      <section className="glass-panel rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
          <span className="inline-flex items-center gap-2">
            <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Trích dẫn sách thực dụng</span>
          </span>
          <span className="num-tabular text-[10px] font-medium text-slate-400">{todayKey}</span>
        </div>

        <div className="mt-3 border-l-2 border-amber-500 pl-3.5">
          <blockquote className="text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100">
            “{activeQuote.quote_text}”
          </blockquote>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            — <strong>{activeQuote.author}</strong>,{' '}
            <em>{activeQuote.book_or_source}</em>
            {activeQuote.source_url && isSafeHttpUrl(activeQuote.source_url) && (
              <>
                {' '}
                <a
                  href={activeQuote.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-amber-700 underline dark:text-amber-300"
                >
                  <span>Nguồn</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </>
            )}
          </p>
        </div>

        <p className="mt-3.5 rounded-xl bg-amber-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 dark:bg-amber-400/10 dark:text-slate-200">
          <strong className="text-amber-800 dark:text-amber-300">Hành động hôm nay:</strong>{' '}
          {activeQuote.practical_takeaway ||
            'Hoàn thành đúng 1 phiên Focus 25 phút cho việc khó nhất trước khi mở mạng xã hội.'}
        </p>
      </section>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
        <Link
          to="/focus"
          className="glass-panel motion-card flex items-center justify-between rounded-2xl p-4 hover:border-emerald-400/60"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-300">
              <Timer className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Tập trung thực tế</p>
              <p className="num-tabular text-lg font-semibold">
                {focusTotal} <span className="text-xs font-normal text-slate-500">phút</span>
              </p>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
        </Link>

        <a
          href="#today-habits"
          className="glass-panel motion-card flex items-center justify-between rounded-2xl p-4 hover:border-amber-400/60"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-300">
              <Flame className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Streak cao nhất đang giữ</p>
              <p className="num-tabular text-lg font-semibold">
                {bestCurrentStreak}{' '}
                <span className="text-xs font-normal text-slate-500">ngày</span>
              </p>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
        </a>

        <Link
          to="/schedule"
          className="glass-panel motion-card flex items-center justify-between rounded-2xl p-4 hover:border-sky-400/60"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-300">
              <ListTodo className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Việc chờ xếp giờ (Backlog)</p>
              <p className="num-tabular text-lg font-semibold">{backlogCount}</p>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
