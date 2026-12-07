import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookMarked, CheckSquare, ExternalLink, Flame, Play, Square } from 'lucide-react';
import { formatTimeHm } from '../../lib/schedule';
import { formatLocalDateKey } from '../../lib/timezone';
import type { TaskRecord } from '../../lib/types';
import { getOrSyncDailyQuote, isSafeHttpUrl } from '../ai/aiService';
import { useAuth } from '../auth/AuthContext';
import { startFocusSession } from '../focus/focusService';
import { listHabits } from '../habits/habitService';
import { listBacklogTasks, listTasksByDate, toggleTaskDone } from '../schedule/taskService';

export function TodayPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const todayKey = formatLocalDateKey(new Date());

  const dayQuery = useQuery({
    queryKey: ['tasks', 'day', user?.id, todayKey],
    queryFn: () => (user ? listTasksByDate(user.id, todayKey) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const backlogQuery = useQuery({
    queryKey: ['tasks', 'backlog', user?.id],
    queryFn: () => (user ? listBacklogTasks(user.id) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const habitsQuery = useQuery({
    queryKey: ['habits', 'list', user?.id],
    queryFn: () => (user ? listHabits(user.id) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const quoteQuery = useQuery({
    queryKey: ['quote', 'daily', user?.id, todayKey],
    queryFn: () => (user ? getOrSyncDailyQuote(user.id, todayKey) : Promise.resolve(null)),
    enabled: Boolean(user),
    staleTime: 60 * 60 * 1000,
    retry: 0,
  });

  const tasks = dayQuery.data ?? [];
  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const totalCount = tasks.length;
  const completionPct = totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100);
  const focusTotal = tasks.reduce((sum, t) => sum + t.actual_focus_minutes, 0);
  const bestCurrentStreak = (habitsQuery.data ?? []).reduce(
    (max, h) => Math.max(max, h.current_streak),
    0,
  );
  const quote = quoteQuery.data;

  const handleToggle = async (task: TaskRecord) => {
    await toggleTaskDone(task);
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
  };

  const handleFocus = async (task: TaskRecord) => {
    if (!user) return;
    await startFocusSession(user.id, task.id, Math.min(60, Math.max(15, task.estimated_minutes)));
    await queryClient.invalidateQueries({ queryKey: ['focus'] });
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    navigate('/focus');
  };

  return (
    <div className="space-y-5">
      {/* Practical Daily Book Quote */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
          <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Trích dẫn thực dụng ngày {todayKey}</span>
        </div>
        {quote ? (
          <div className="mt-2.5 space-y-2">
            <blockquote className="text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100">
              “{quote.quote_text}”
            </blockquote>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              — <strong>{quote.author}</strong>, <em>{quote.book_or_source}</em>
              {quote.source_url && isSafeHttpUrl(quote.source_url) && (
                <>
                  {' '}
                  <a
                    href={quote.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 underline"
                  >
                    <span>Nguồn</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </>
              )}
            </p>
            {quote.practical_takeaway && (
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                <strong>Hành động hôm nay:</strong> {quote.practical_takeaway}
              </p>
            )}
          </div>
        ) : (
          <p className="mt-2 text-xs text-slate-500">
            “Bạn không vươn tới tầm mức mục tiêu của mình; bạn rơi xuống tầm mức hệ thống của mình.” — James Clear, Atomic Habits.
          </p>
        )}
      </section>

      {/* Utilitarian summary cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Tiến độ hôm nay</p>
          <p className="num-tabular mt-1 text-xl font-semibold">
            {doneCount}/{totalCount}{' '}
            <span className="text-xs font-normal text-slate-500">({completionPct}%)</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Tập trung thực tế</p>
          <p className="num-tabular mt-1 text-xl font-semibold">
            {focusTotal} <span className="text-xs font-normal text-slate-500">phút</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="flex items-center gap-1 text-xs text-slate-500">
            <Flame className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            <span>Streak đang giữ</span>
          </p>
          <p className="num-tabular mt-1 text-xl font-semibold">
            {bestCurrentStreak} <span className="text-xs font-normal text-slate-500">ngày</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Việc chờ xếp giờ</p>
          <p className="num-tabular mt-1 text-xl font-semibold">{backlogQuery.data?.length ?? 0}</p>
        </div>
      </div>

      {/* Today's schedule execution list */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Danh sách thực thi hôm nay
          </h2>
          <div className="flex items-center gap-3 text-xs font-medium">
            <Link to="/schedule" className="text-slate-600 underline hover:text-slate-900 dark:text-slate-300">
              Xếp lịch
            </Link>
            <Link to="/review" className="text-slate-600 underline hover:text-slate-900 dark:text-slate-300">
              Đối soát cuối ngày
            </Link>
          </div>
        </div>

        {!tasks.length ? (
          <p className="mt-4 text-xs text-slate-500">
            Chưa có lịch trình hôm nay. Chuyển sang phân hệ Lịch & Nhiệm vụ để tạo việc hoặc nhờ Trợ lý Gemini Pro lên lịch.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {tasks.map((task) => {
              const isDone = task.status === 'done';
              return (
                <li key={task.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      aria-label={isDone ? 'Bỏ hoàn thành' : 'Đánh dấu hoàn thành'}
                      onClick={() => void handleToggle(task)}
                      className="text-slate-600 hover:text-slate-900 dark:text-slate-300"
                    >
                      {isDone ? (
                        <CheckSquare className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <p
                        className={`truncate text-sm font-medium ${
                          isDone ? 'text-slate-400 line-through' : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {task.title}
                      </p>
                      <p className="num-tabular text-[11px] text-slate-500">
                        {task.scheduled_start
                          ? `${formatTimeHm(task.scheduled_start)} - ${formatTimeHm(task.scheduled_end)}`
                          : 'Chưa gắn giờ'}{' '}
                        | Tập trung: {task.actual_focus_minutes}/{task.estimated_minutes} phút
                      </p>
                    </div>
                  </div>

                  {!isDone && (
                    <button
                      type="button"
                      onClick={() => void handleFocus(task)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      <span>Focus</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
