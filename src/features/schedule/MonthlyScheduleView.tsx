import { CheckCircle2, StickyNote, Target, TrendingUp } from 'lucide-react';
import { groupMonthWeeks, parseGoalTier, sortTasksByImportance } from '../../lib/calendar';
import type { GoalRecord } from '../../lib/domainTypes';
import { computeGoalProgress } from '../../lib/habits';
import type { TaskRecord } from '../../lib/types';
import { MonthlyCalendar } from './MonthlyCalendar';
import type { DayNoteEntry } from './schedulePlannerService';
import type { DayTaskStat } from './taskService';

interface MonthlyScheduleViewProps {
  monthKey: string;
  selectedDate: string;
  todayKey: string;
  monthTasks: TaskRecord[];
  monthGoals: GoalRecord[];
  dayNotes: Record<string, DayNoteEntry>;
  busy: boolean;
  onMonthChange: (nextMonthKey: string) => void;
  onSelectDate: (dateKey: string) => void;
  onJumpToday: () => void;
  onOpenDayDetail: (dateKey: string) => void;
  onSaveDayNote: (dateKey: string, text: string) => Promise<boolean>;
}

export function MonthlyScheduleView({
  monthKey, selectedDate, todayKey, monthTasks, monthGoals, dayNotes, busy,
  onMonthChange, onSelectDate, onJumpToday, onOpenDayDetail, onSaveDayNote,
}: MonthlyScheduleViewProps) {
  const dayStats: Record<string, DayTaskStat> = {};
  for (const t of monthTasks) {
    if (!t.scheduled_date) continue;
    const entry = dayStats[t.scheduled_date] ?? { total: 0, done: 0 };
    entry.total += 1;
    if (t.status === 'done') entry.done += 1;
    dayStats[t.scheduled_date] = entry;
  }

  const goalStats: Record<string, DayTaskStat> = {};
  for (const g of monthGoals) {
    if (!g.target_date) continue;
    const entry = goalStats[g.target_date] ?? { total: 0, done: 0 };
    entry.total += 1;
    if (g.status === 'completed') entry.done += 1;
    goalStats[g.target_date] = entry;
  }

  const totalTasks = monthTasks.length;
  const doneTasks = monthTasks.filter((t) => t.status === 'done').length;
  const taskPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const goalProgressRows = monthGoals.map((goal) => {
    const linked = computeGoalProgress(goal.id, monthTasks);
    const pct = goal.status === 'completed' ? 100 : linked.total > 0 ? linked.pct : 0;
    return { goal, linked, pct, tier: parseGoalTier(goal.description).tier };
  });

  const doneGoals = goalProgressRows.filter((r) => r.pct === 100).length;
  const avgGoalPct =
    goalProgressRows.length > 0
      ? Math.round(goalProgressRows.reduce((s, r) => s + r.pct, 0) / goalProgressRows.length)
      : 0;

  const weeks = groupMonthWeeks(monthKey);
  const selectedDayTasks = sortTasksByImportance(
    monthTasks.filter((t) => t.scheduled_date === selectedDate),
  );
  const selectedDayGoals = monthGoals.filter((g) => g.target_date === selectedDate);
  const selectedDayNote = dayNotes[selectedDate]?.text ?? '';

  return (
    <div className="space-y-5">
      <MonthlyCalendar
        monthKey={monthKey}
        selectedDate={selectedDate}
        todayKey={todayKey}
        dayStats={dayStats}
        goalStats={goalStats}
        dayNotes={dayNotes}
        busy={busy}
        onMonthChange={onMonthChange}
        onSelectDate={onSelectDate}
        onJumpToday={onJumpToday}
        onSaveDayNote={onSaveDayNote}
      />

      {/* Monthly monitoring KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="glass-panel motion-card rounded-2xl p-4">
          <p className="text-[11px] text-slate-500">Nhiệm vụ đã hoàn thiện</p>
          <p className="num-tabular mt-1 text-lg font-bold text-slate-900 dark:text-white">
            {doneTasks}/{totalTasks}
          </p>
        </div>
        <div className="glass-panel motion-card rounded-2xl p-4">
          <p className="text-[11px] text-slate-500">Tỷ lệ thành công việc</p>
          <p className="num-tabular mt-1 text-lg font-bold text-emerald-600 dark:text-emerald-400">
            {taskPct}%
          </p>
        </div>
        <div className="glass-panel motion-card rounded-2xl p-4">
          <p className="text-[11px] text-slate-500">Mục tiêu đạt 100%</p>
          <p className="num-tabular mt-1 text-lg font-bold text-amber-600 dark:text-amber-300">
            {doneGoals}/{monthGoals.length}
          </p>
        </div>
        <div className="glass-panel motion-card rounded-2xl p-4">
          <p className="text-[11px] text-slate-500">Tiến độ mục tiêu tháng</p>
          <p className="num-tabular mt-1 text-lg font-bold text-sky-600 dark:text-sky-400">
            {avgGoalPct}%
          </p>
        </div>
      </div>

      {/* Detailed Weekly breakdown + Selected Day & Goal progress */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="glass-panel rounded-2xl p-5 lg:col-span-7">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <TrendingUp className="h-4 w-4 text-emerald-500" aria-hidden="true" />
            <span>Giám sát tiến độ từng tuần trong tháng {monthKey}</span>
          </h3>
          <div className="mt-3 space-y-3">
            {weeks.map((wk) => {
              const set = new Set(wk.dates);
              const wTasks = monthTasks.filter((t) => t.scheduled_date && set.has(t.scheduled_date));
              const wDone = wTasks.filter((t) => t.status === 'done').length;
              const wPct = wTasks.length ? Math.round((wDone / wTasks.length) * 100) : 0;
              const wGoals = monthGoals.filter((g) => g.target_date && set.has(g.target_date));
              const wNotes = wk.dates
                .map((d) => dayNotes[d])
                .filter((n): n is DayNoteEntry => Boolean(n && n.text));

              return (
                <div
                  key={wk.weekIndex}
                  className="rounded-xl border border-stone-200/80 bg-white/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Tuần {wk.weekIndex} ({wk.startDate.slice(5)} -&gt; {wk.endDate.slice(5)})
                    </span>
                    <span className="num-tabular text-slate-600 dark:text-slate-300">
                      Việc xong: <strong>{wDone}/{wTasks.length}</strong> ({wPct}%) • Mục tiêu: {wGoals.length}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200/80 dark:bg-slate-800">
                    <div
                      className={`h-full transition-all duration-500 ${
                        wPct >= 70 ? 'bg-emerald-500' : wPct > 0 ? 'bg-amber-500' : 'bg-slate-400'
                      }`}
                      style={{ width: `${wPct}%` }}
                    />
                  </div>
                  {wNotes.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {wNotes.map((n) => (
                        <button
                          key={n.dateKey}
                          type="button"
                          onClick={() => onSelectDate(n.dateKey)}
                          className="inline-flex max-w-full items-center gap-1 rounded-md bg-amber-500/12 px-2 py-0.5 text-[11px] text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
                        >
                          <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{n.dateKey.slice(5)}: {n.text}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <div className="space-y-5 lg:col-span-5">
          {/* Selected day details */}
          <section className="glass-panel rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Chi tiết ngày {selectedDate}
              </h3>
              <button
                type="button"
                onClick={() => onOpenDayDetail(selectedDate)}
                className="text-xs font-medium text-amber-700 hover:underline dark:text-amber-300"
              >
                Mở Lịch ngày
              </button>
            </div>
            {selectedDayNote && (
              <p className="mt-2.5 flex items-start gap-1.5 rounded-xl bg-amber-500/12 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{selectedDayNote}</span>
              </p>
            )}
            {selectedDayGoals.length > 0 && (
              <ul className="mt-3 space-y-1 text-xs">
                {selectedDayGoals.map((g) => (
                  <li key={g.id} className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <Target className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                    <span className={g.status === 'completed' ? 'line-through text-slate-400' : 'font-medium'}>
                      [{parseGoalTier(g.description).tier === 'main' ? 'Chính' : 'Phụ'}] {g.title}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {!selectedDayTasks.length ? (
              <p className="mt-3 text-xs text-slate-500">Không có nhiệm vụ nào trong ngày này.</p>
            ) : (
              <ul className="mt-3 space-y-1.5 text-xs">
                {selectedDayTasks.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2">
                    <span className={`flex min-w-0 items-center gap-1.5 ${t.status === 'done' ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-200'}`}>
                      <CheckCircle2
                        className={`h-3.5 w-3.5 shrink-0 ${t.status === 'done' ? 'text-emerald-500' : 'text-slate-400'}`}
                      />
                      <span className="truncate">{t.title}</span>
                    </span>
                    <span className="num-tabular shrink-0 text-[11px] text-slate-500">P{t.priority}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Goal progress monitor */}
          <section className="glass-panel rounded-2xl p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Target className="h-4 w-4 text-amber-500" aria-hidden="true" />
              <span>Tiến độ hoàn thành mục tiêu ({goalProgressRows.length})</span>
            </h3>
            {!goalProgressRows.length ? (
              <p className="mt-3 text-xs text-slate-500">Chưa có mục tiêu nào gắn trong tháng này.</p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {goalProgressRows.map(({ goal, linked, pct, tier }) => (
                  <li key={goal.id} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                        [{tier === 'main' ? 'Chính' : 'Phụ'}] {goal.title}
                      </span>
                      <span className="num-tabular shrink-0 font-semibold text-emerald-600 dark:text-emerald-400">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-stone-200/80 dark:bg-slate-800">
                      <div className="h-full bg-emerald-500 transition-all duration-500" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="num-tabular text-[10px] text-slate-500">
                      Ngày: {goal.target_date} • Việc liên kết: {linked.completed}/{linked.total}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
