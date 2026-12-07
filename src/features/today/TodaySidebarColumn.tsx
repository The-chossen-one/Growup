import { Link } from 'react-router-dom';
import { ArrowUpRight, BookMarked, ExternalLink, Flame, ListTodo, Timer } from 'lucide-react';
import type { DailyQuoteRecord } from '../../lib/domainTypes';
import { isSafeHttpUrl } from '../ai/aiService';

interface TodaySidebarColumnProps {
  quote: DailyQuoteRecord | null;
  focusTotal: number;
  bestCurrentStreak: number;
  backlogCount: number;
}

export function TodaySidebarColumn({
  quote,
  focusTotal,
  bestCurrentStreak,
  backlogCount,
}: TodaySidebarColumnProps) {
  return (
    <div className="space-y-5 lg:col-span-5">
      <section className="rounded-2xl border border-stone-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#0E1422]">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
          <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Trích dẫn sách thực dụng</span>
        </div>

        <div className="mt-3 border-l-2 border-amber-500 pl-3.5">
          <blockquote className="text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100">
            “
            {quote?.quote_text ??
              'Bạn không vươn tới tầm mức mục tiêu của mình; bạn rơi xuống tầm mức hệ thống của mình.'}
            ”
          </blockquote>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            — <strong>{quote?.author ?? 'James Clear'}</strong>,{' '}
            <em>{quote?.book_or_source ?? 'Atomic Habits'}</em>
            {quote?.source_url && isSafeHttpUrl(quote.source_url) && (
              <>
                {' '}
                <a
                  href={quote.source_url}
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

        <p className="mt-3.5 rounded-xl bg-amber-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 dark:bg-amber-400/10 dark:text-slate-200">
          <strong className="text-amber-800 dark:text-amber-300">Hành động hôm nay:</strong>{' '}
          {quote?.practical_takeaway ||
            'Hoàn thành đúng 1 phiên Focus 25 phút cho việc khó nhất trước khi mở mạng xã hội.'}
        </p>
      </section>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
        <Link
          to="/focus"
          className="flex items-center justify-between rounded-2xl border border-stone-200/90 bg-white p-4 transition hover:border-emerald-400/60 dark:border-slate-800 dark:bg-[#0E1422]"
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

        <Link
          to="/habits"
          className="flex items-center justify-between rounded-2xl border border-stone-200/90 bg-white p-4 transition hover:border-amber-400/60 dark:border-slate-800 dark:bg-[#0E1422]"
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
        </Link>

        <Link
          to="/schedule"
          className="flex items-center justify-between rounded-2xl border border-stone-200/90 bg-white p-4 transition hover:border-sky-400/60 dark:border-slate-800 dark:bg-[#0E1422]"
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
