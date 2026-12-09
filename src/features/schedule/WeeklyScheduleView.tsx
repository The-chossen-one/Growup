import { useEffect, useState } from 'react';
import {
  CheckSquare, ChevronLeft, ChevronRight, Save, Square, StickyNote, Target,
} from 'lucide-react';
import {
  getPriorityTier, parseGoalTier, shiftDateByDays, sortTasksByImportance,
  type WeekDayInfo,
} from '../../lib/calendar';
import type { GoalRecord } from '../../lib/domainTypes';
import type { TaskRecord } from '../../lib/types';
import type { DayNoteEntry } from './schedulePlannerService';

interface WeeklyScheduleViewProps {
  weekDays: WeekDayInfo[];
  todayKey: string;
  selectedDate: string;
  weekTasks: TaskRecord[];
  weekGoals: GoalRecord[];
  dayNotes: Record<string, DayNoteEntry>;
  busy: boolean;
  onShiftWeek: (deltaDays: number) => void;
  onJumpThisWeek: () => void;
  onOpenDay: (dateKey: string) => void;
  onToggleTaskDone: (task: TaskRecord) => void;
  onToggleGoalDone: (goal: GoalRecord) => void;
  onSaveDayNote: (dateKey: string, text: string) => Promise<boolean>;
}

const PRIO_BADGE: Record<'urgent' | 'main' | 'sub', string> = {
  urgent: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  main: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  sub: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
};

const PRIO_SHORT: Record<'urgent' | 'main' | 'sub', string> = {
  urgent: 'Ưu tiên',
  main: 'Chính',
  sub: 'Phụ',
};

export function WeeklyScheduleView({
  weekDays, todayKey, selectedDate, weekTasks, weekGoals, dayNotes, busy,
  onShiftWeek, onJumpThisWeek, onOpenDay, onToggleTaskDone, onToggleGoalDone, onSaveDayNote,
}: WeeklyScheduleViewProps) {
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const day of weekDays) {
      next[day.dateKey] = dayNotes[day.dateKey]?.text ?? '';
    }
    setNoteDrafts(next);
  }, [weekDays, dayNotes]);

  const startLabel = weekDays[0]?.dateKey ?? '';
  const endLabel = weekDays[6]?.dateKey ?? '';

  return (
    <div className="space-y-4">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Lịch tuần ({startLabel} -&gt; {endLabel})
          </h2>
          <p className="text-[11px] text-slate-500">
            Hiển thị mục tiêu &amp; nhiệm vụ từng ngày; ghi chú lưu ý nhỏ trực tiếp trên từng thẻ ngày
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Tuần trước"
            onClick={() => onShiftWeek(-7)}
            className="rounded-lg border border-stone-300 p-1.5 hover:bg-stone-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onJumpThisWeek}
            className="rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-500/25 dark:text-amber-300"
          >
            Tuần này
          </button>
          <button
            type="button"
            aria-label="Tuần sau"
            onClick={() => onShiftWeek(7)}
            className="rounded-lg border border-stone-300 p-1.5 hover:bg-stone-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 7-day board */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4">
        {weekDays.map((day) => {
          const isToday = day.dateKey === todayKey;
          const isSelected = day.dateKey === selectedDate;
          const isArrived = day.dateKey <= todayKey;
          const tasks = sortTasksByImportance(
            weekTasks.filter((t) => t.scheduled_date === day.dateKey),
          );
          const goals = weekGoals.filter((g) => g.target_date === day.dateKey);
          const doneTasks = tasks.filter((t) => t.status === 'done').length;
          const draft = noteDrafts[day.dateKey] ?? '';
          const savedText = dayNotes[day.dateKey]?.text ?? '';
          const noteDirty = draft.trim() !== savedText.trim();

          return (
            <article
              key={day.dateKey}
              className={`glass-panel motion-card flex flex-col justify-between rounded-2xl p-4 ${
                isToday
                  ? 'ring-2 ring-amber-500/80 dark:ring-amber-400/70'
                  : isSelected
                    ? 'border-amber-400/60'
                    : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 border-b border-stone-200/70 pb-2.5 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onOpenDay(day.dateKey)}
                    className="text-left hover:underline"
                    title="Mở chi tiết Lịch ngày này"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className={`text-xs font-bold ${day.isWeekend ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-slate-100'}`}>
                        {day.weekdayShort} • {day.dateKey.slice(5)}
                      </span>
                      {isToday && (
                        <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white dark:bg-amber-400 dark:text-slate-950">
                          HÔM NAY
                        </span>
                      )}
                    </div>
                  </button>
                  <span className="num-tabular text-[11px] font-medium text-slate-500">
                    {doneTasks}/{tasks.length} việc
                  </span>
                </div>

                {/* Day Goals */}
                {goals.length > 0 && (
                  <div className="mt-2.5 space-y-1">
                    <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                      <Target className="h-3 w-3" aria-hidden="true" />
                      <span>Mục tiêu ({goals.length})</span>
                    </p>
                    {goals.map((g) => {
                      const done = g.status === 'completed';
                      const { tier } = parseGoalTier(g.description);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => onToggleGoalDone(g)}
                          className="flex w-full items-start gap-1.5 rounded-lg bg-amber-500/8 px-2 py-1 text-left text-[11px] hover:bg-amber-500/15"
                        >
                          {done ? (
                            <CheckSquare className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                          ) : (
                            <Square className="mt-0.5 h-3 w-3 shrink-0 text-amber-600 dark:text-amber-300" />
                          )}
                          <span className={`min-w-0 flex-1 ${done ? 'text-slate-400 line-through' : 'font-medium text-slate-800 dark:text-slate-200'}`}>
                            [{tier === 'main' ? 'Chính' : 'Phụ'}] {g.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Day Tasks */}
                <div className="mt-2.5 space-y-1">
                  {!tasks.length ? (
                    <p className="text-[11px] text-slate-400">
                      {isArrived ? 'Chưa có nhiệm vụ nào.' : 'Trống lịch.'}
                    </p>
                  ) : (
                    tasks.map((t) => {
                      const done = t.status === 'done';
                      const tier = getPriorityTier(t.priority);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onToggleTaskDone(t)}
                          className="flex w-full items-start gap-1.5 rounded-lg px-1.5 py-1 text-left text-xs hover:bg-stone-100/70 dark:hover:bg-slate-800/60"
                        >
                          {done ? (
                            <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          ) : (
                            <Square className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                          )}
                          <span className={`min-w-0 flex-1 truncate ${done ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-200'}`}>
                            {t.title}
                          </span>
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${PRIO_BADGE[tier]}`}>
                            {PRIO_SHORT[tier]}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Inline small day reminder note */}
              <div className="mt-3 border-t border-stone-200/70 pt-2.5 dark:border-slate-800">
                <label className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  <StickyNote className="h-3 w-3 text-amber-500" aria-hidden="true" />
                  <span>Lưu ý nhỏ</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    aria-label={`Lưu ý nhỏ ngày ${day.dateKey}`}
                    type="text"
                    maxLength={180}
                    value={draft}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({ ...prev, [day.dateKey]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void onSaveDayNote(day.dateKey, draft);
                      }
                    }}
                    placeholder="Ghi lưu ý cho ngày này..."
                    className="min-w-0 flex-1 rounded-lg border border-stone-200 bg-white/80 px-2 py-1 text-[11px] outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/80"
                  />
                  <button
                    type="button"
                    disabled={busy || !noteDirty}
                    aria-label={`Lưu ghi chú ngày ${day.dateKey}`}
                    onClick={() => void onSaveDayNote(day.dateKey, draft)}
                    className="rounded-lg bg-slate-900 p-1.5 text-white transition hover:bg-slate-800 disabled:opacity-35 dark:bg-amber-400 dark:text-slate-950"
                  >
                    <Save className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Quick shortcut hint */}
      <p className="text-[11px] text-slate-500">
        Gợi ý: Bấm vào tiêu đề ngày bất kỳ (VD: {weekDays[0]?.weekdayShort} • {weekDays[0]?.dateKey.slice(5)}) để mở chi tiết Lịch ngày và tự động xếp giờ, hoặc qua ngày {shiftDateByDays(todayKey, 1)} để chuẩn bị sớm.
      </p>
    </div>
  );
}
