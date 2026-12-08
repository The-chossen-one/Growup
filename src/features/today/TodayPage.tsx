import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, Play, Square } from 'lucide-react';
import { formatTimeHm } from '../../lib/schedule';
import { useTodayKey } from '../../lib/useTodayKey';
import type { TaskRecord } from '../../lib/types';
import { getOrSyncDailyQuote } from '../ai/aiService';
import { useAuth } from '../auth/AuthContext';
import { startFocusSession } from '../focus/focusService';
import { listHabits } from '../habits/habitService';
import { listBacklogTasks, listTasksByDate, toggleTaskDone } from '../schedule/taskService';
import { TodayHeroCard } from './TodayHeroCard';
import { TodaySidebarColumn } from './TodaySidebarColumn';

const PRIORITY_RAIL: Record<1 | 2 | 3 | 4, string> = {
  1: 'border-l-rose-500',
  2: 'border-l-amber-500',
  3: 'border-l-teal-500',
  4: 'border-l-slate-400',
};

const PRIORITY_BADGE: Record<1 | 2 | 3 | 4, string> = {
  1: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  2: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  3: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300',
  4: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

export function TodayPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const todayKey = useTodayKey();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
  const nextPriorityTask =
    [...tasks]
      .filter((t) => t.status !== 'done')
      .sort((a, b) => a.priority - b.priority)[0] ?? null;

  const handleToggle = async (task: TaskRecord) => {
    setErrorMsg(null);
    try {
      await toggleTaskDone(task);
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không cập nhật được trạng thái nhiệm vụ.');
    }
  };

  const handleFocus = async (task: TaskRecord) => {
    if (!user) return;
    setErrorMsg(null);
    try {
      await startFocusSession(user.id, task.id, Math.min(60, Math.max(15, task.estimated_minutes)));
      await queryClient.invalidateQueries({ queryKey: ['focus'] });
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      navigate('/focus');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không khởi tạo được phiên Focus.');
    }
  };

  return (
    <div className="space-y-5">
      {errorMsg && (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </p>
      )}
      <TodayHeroCard
        doneCount={doneCount}
        totalCount={totalCount}
        completionPct={completionPct}
        bestCurrentStreak={bestCurrentStreak}
        nextPriorityTask={nextPriorityTask}
        onStartNextFocus={(task) => void handleFocus(task)}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="glass-panel animate-fade-up stagger-1 rounded-2xl p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3 dark:border-slate-800/80">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Danh sách thực thi hôm nay
              </h2>
              <p className="text-[11px] text-slate-500">
                Ưu tiên bấm Focus để đo thời gian làm thực chất
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-medium">
              <Link to="/schedule" className="text-amber-700 hover:underline dark:text-amber-300">
                Xếp lịch
              </Link>
              <Link to="/review" className="text-emerald-700 hover:underline dark:text-emerald-300">
                Chốt cuối ngày
              </Link>
            </div>
          </div>

          {!tasks.length ? (
            <div className="mt-5 rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-6 text-center dark:border-slate-700 dark:bg-slate-950/50">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Lịch hôm nay đang trống
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Thêm 3 việc quan trọng nhất hoặc để Gemini Pro lên lịch cho bạn.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Link
                  to="/schedule"
                  className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-amber-400 dark:text-slate-950"
                >
                  Tạo nhiệm vụ mới
                </Link>
                <Link
                  to="/ai"
                  className="rounded-lg border border-stone-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Nhờ Gemini Pro lên lịch
                </Link>
              </div>
            </div>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {tasks.map((task) => {
                const isDone = task.status === 'done';
                const focusPct = Math.min(
                  100,
                  Math.round((task.actual_focus_minutes / Math.max(1, task.estimated_minutes)) * 100),
                );
                return (
                  <li
                    key={task.id}
                    className={`motion-card flex items-center justify-between gap-3 rounded-xl border border-stone-200/80 border-l-4 bg-white/55 p-3 dark:border-slate-800/80 dark:bg-slate-950/45 ${PRIORITY_RAIL[task.priority]}`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <button
                        type="button"
                        aria-label={isDone ? 'Bỏ hoàn thành' : 'Đánh dấu hoàn thành'}
                        onClick={() => void handleToggle(task)}
                        className="mt-0.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                      >
                        {isDone ? (
                          <CheckSquare className="h-4 w-4 text-emerald-500" />
                        ) : (
                          <Square className="h-4 w-4" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${PRIORITY_BADGE[task.priority]}`}>
                            P{task.priority}
                          </span>
                          <p
                            className={`truncate text-sm font-medium ${
                              isDone ? 'text-slate-400 line-through' : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {task.title}
                          </p>
                        </div>
                        <p className="num-tabular mt-1 text-[11px] text-slate-500">
                          {task.scheduled_start
                            ? `${formatTimeHm(task.scheduled_start)} - ${formatTimeHm(task.scheduled_end)}`
                            : 'Chưa gắn giờ'}{' '}
                          • Tập trung {task.actual_focus_minutes}/{task.estimated_minutes} phút
                        </p>
                        <div className="mt-1.5 h-1 w-full max-w-[180px] overflow-hidden rounded-full bg-stone-200 dark:bg-slate-800">
                          <div
                            className="h-full bg-emerald-500 transition-all"
                            style={{ width: `${focusPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {!isDone && (
                      <button
                        type="button"
                        onClick={() => void handleFocus(task)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 dark:bg-amber-400/15 dark:text-amber-300 dark:hover:bg-amber-400/25"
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

        <TodaySidebarColumn
          quote={quoteQuery.data ?? null}
          todayKey={todayKey}
          focusTotal={focusTotal}
          bestCurrentStreak={bestCurrentStreak}
          backlogCount={backlogQuery.data?.length ?? 0}
        />
      </div>
    </div>
  );
}
