import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckSquare, Plus, Save, Square, StickyNote, Target, Trash2,
} from 'lucide-react';
import {
  formatDateDmy, formatVietnameseMonthTitle, getMonthWeekSlots, getPriorityTier,
  parseGoalTier, sortTasksByImportance, type GoalTier, type WeekDayInfo,
} from '../../lib/calendar';
import type { GoalRecord } from '../../lib/domainTypes';
import type { TaskRecord } from '../../lib/types';
import type { DayNoteEntry } from './schedulePlannerService';
import type { CreateTaskInput } from './taskService';

interface WeeklyScheduleViewProps {
  monthKey: string;
  weekDays: WeekDayInfo[];
  todayKey: string;
  selectedDate: string;
  weekTasks: TaskRecord[];
  weekGoals: GoalRecord[];
  dayNotes: Record<string, DayNoteEntry>;
  busy: boolean;
  onSelectDate: (dateKey: string) => void;
  onJumpThisWeek: () => void;
  onToggleTaskDone: (task: TaskRecord) => void;
  onDeleteTask: (taskId: string) => void;
  onCreateTaskForDate: (input: CreateTaskInput) => Promise<boolean>;
  onCreateGoalForDate: (dateKey: string, title: string, tier: GoalTier) => Promise<boolean>;
  onToggleGoalDone: (goal: GoalRecord) => void;
  onDeleteGoal: (goalId: string) => void;
  onSaveDayNote: (dateKey: string, text: string) => Promise<boolean>;
}

const PRIO_BADGE = {
  urgent: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  main: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  sub: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
};
const PRIO_SHORT = { urgent: 'Ưu tiên', main: 'Chính', sub: 'Phụ' };

export function WeeklyScheduleView({
  monthKey, weekDays, todayKey, selectedDate, weekTasks, weekGoals, dayNotes, busy,
  onSelectDate, onJumpThisWeek, onToggleTaskDone, onDeleteTask,
  onCreateTaskForDate, onCreateGoalForDate, onToggleGoalDone, onDeleteGoal, onSaveDayNote,
}: WeeklyScheduleViewProps) {
  const weekSlots = getMonthWeekSlots(monthKey);
  const weekDateSet = new Set(weekDays.map((d) => d.dateKey));
  const activeWeekIdx =
    weekSlots.find((s) => weekDateSet.has(s.anchorDate))?.weekIndex ?? 1;

  const [openDayKey, setOpenDayKey] = useState<string | null>(selectedDate);
  const [lockedDayKey, setLockedDayKey] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [quickKind, setQuickKind] = useState<'task' | 'goal'>('task');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPrio, setQuickPrio] = useState<1 | 2 | 3>(1);
  const [quickGoalTier, setQuickGoalTier] = useState<GoalTier>('main');

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const d of weekDays) next[d.dateKey] = dayNotes[d.dateKey]?.text ?? '';
    setNoteDrafts(next);
  }, [weekDays, dayNotes]);

  const handleDirectAdd = async (dateKey: string, e: FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    const ok =
      quickKind === 'task'
        ? await onCreateTaskForDate({
            title: quickTitle,
            category: 'work',
            priority: quickPrio,
            estimated_minutes: 30,
            scheduled_date: dateKey,
          })
        : await onCreateGoalForDate(dateKey, quickTitle, quickGoalTier);
    if (ok) setQuickTitle('');
  };

  return (
    <div className="space-y-4">
      {/* Week 1 - 4 (5) switcher */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Lịch Tuần {activeWeekIdx} — {formatVietnameseMonthTitle(monthKey)}
          </h2>
          <p className="text-[11px] text-slate-500">
            Rê chuột hoặc chạm thẳng vào bất kỳ bảng ngày nào để mở khung chỉnh sửa trực tiếp
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {weekSlots.map((slot) => (
            <button
              key={slot.weekIndex}
              type="button"
              onClick={() => onSelectDate(slot.anchorDate)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                slot.weekIndex === activeWeekIdx
                  ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                  : 'border border-stone-300 bg-white/75 text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {slot.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onJumpThisWeek}
            className="rounded-xl bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-500/25 dark:text-amber-300"
          >
            Tuần này
          </button>
        </div>
      </div>

      {/* 7-day interactive boards (hover or tap to expand direct edit) */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4">
        {weekDays.map((day) => {
          const isToday = day.dateKey === todayKey;
          const isExpanded = openDayKey === day.dateKey || lockedDayKey === day.dateKey;
          const tasks = sortTasksByImportance(weekTasks.filter((t) => t.scheduled_date === day.dateKey));
          const goals = weekGoals.filter((g) => g.target_date === day.dateKey);
          const doneTasks = tasks.filter((t) => t.status === 'done').length;
          const draft = noteDrafts[day.dateKey] ?? '';
          const noteDirty = draft.trim() !== (dayNotes[day.dateKey]?.text ?? '').trim();

          return (
            <article
              key={day.dateKey}
              onMouseEnter={() => { if (!lockedDayKey) setOpenDayKey(day.dateKey); }}
              onClick={() => { setOpenDayKey(day.dateKey); setLockedDayKey(day.dateKey); }}
              className={`glass-panel motion-card flex cursor-pointer flex-col justify-between rounded-2xl p-4 transition ${
                isToday
                  ? 'ring-2 ring-amber-500/80 dark:ring-amber-400/75'
                  : isExpanded
                    ? 'border-amber-400/70 ring-1 ring-amber-400/40'
                    : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 border-b border-stone-200/70 pb-2 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`num-tabular text-xs font-bold ${day.isWeekend ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-slate-100'}`}>
                      {day.weekdayShort} • {formatDateDmy(day.dateKey)}
                    </span>
                    {isToday && (
                      <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white dark:bg-amber-400 dark:text-slate-950">
                        HÔM NAY
                      </span>
                    )}
                  </div>
                  <span className="num-tabular text-[11px] font-medium text-slate-500">{doneTasks}/{tasks.length}</span>
                </div>

                {goals.length > 0 && (
                  <div className="mt-2.5 space-y-1">
                    <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-amber-700 dark:text-amber-300">
                      <Target className="h-3 w-3" /> Mục tiêu ({goals.length})
                    </p>
                    {goals.map((g) => {
                      const done = g.status === 'completed';
                      const { tier } = parseGoalTier(g.description);
                      return (
                        <div key={g.id} onClick={(e) => e.stopPropagation()} className="flex items-center gap-1 rounded-lg bg-amber-500/8 px-2 py-1 text-[11px]">
                          <button type="button" onClick={() => onToggleGoalDone(g)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                            {done ? <CheckSquare className="h-3 w-3 shrink-0 text-emerald-500" /> : <Square className="h-3 w-3 shrink-0 text-amber-600" />}
                            <span className={`truncate ${done ? 'text-slate-400 line-through' : 'font-medium'}`}>
                              [{tier === 'main' ? 'Chính' : 'Phụ'}] {g.title}
                            </span>
                          </button>
                          {isExpanded && (
                            <button type="button" aria-label="Xóa mục tiêu" onClick={() => onDeleteGoal(g.id)} className="text-slate-400 hover:text-rose-500">
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="mt-2.5 space-y-1">
                  {!tasks.length ? (
                    <p className="text-[11px] text-slate-400">Trống lịch — chạm/rê chuột để thêm nhanh.</p>
                  ) : (
                    tasks.map((t) => {
                      const done = t.status === 'done';
                      const tier = getPriorityTier(t.priority);
                      return (
                        <div key={t.id} onClick={(e) => e.stopPropagation()} className="flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs hover:bg-stone-100/70 dark:hover:bg-slate-800/60">
                          <button type="button" onClick={() => onToggleTaskDone(t)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                            {done ? <CheckSquare className="h-3.5 w-3.5 shrink-0 text-emerald-500" /> : <Square className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
                            <span className={`truncate ${done ? 'text-slate-400 line-through' : ''}`}>{t.title}</span>
                          </button>
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${PRIO_BADGE[tier]}`}>{PRIO_SHORT[tier]}</span>
                          {isExpanded && (
                            <button type="button" aria-label="Xóa nhiệm vụ" onClick={() => onDeleteTask(t.id)} className="text-slate-400 hover:text-rose-500">
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Direct inline editor when hovered or tapped */}
                {isExpanded && (
                  <form
                    onSubmit={(e) => void handleDirectAdd(day.dateKey, e)}
                    onClick={(e) => e.stopPropagation()}
                    className="animate-fade-up mt-3 space-y-2 rounded-xl border border-amber-400/40 bg-amber-500/5 p-2.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <select aria-label="Loại thêm nhanh" value={quickKind} onChange={(e) => setQuickKind(e.target.value as 'task' | 'goal')} className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-950">
                        <option value="task">Nhiệm vụ</option>
                        <option value="goal">Mục tiêu</option>
                      </select>
                      {quickKind === 'task' ? (
                        <select aria-label="Mức ưu tiên" value={quickPrio} onChange={(e) => setQuickPrio(Number(e.target.value) as 1 | 2 | 3)} className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950">
                          <option value={1}>Ưu tiên (P1)</option>
                          <option value={2}>Chính (P2)</option>
                          <option value={3}>Phụ (P3)</option>
                        </select>
                      ) : (
                        <select aria-label="Cấp mục tiêu" value={quickGoalTier} onChange={(e) => setQuickGoalTier(e.target.value as GoalTier)} className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950">
                          <option value="main">Chính</option>
                          <option value="sub">Phụ</option>
                        </select>
                      )}
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        aria-label={`Thêm trực tiếp vào ${formatDateDmy(day.dateKey)}`}
                        type="text"
                        value={quickTitle}
                        onFocus={() => setLockedDayKey(day.dateKey)}
                        onChange={(e) => setQuickTitle(e.target.value)}
                        placeholder={quickKind === 'task' ? 'Tên nhiệm vụ...' : 'Tên mục tiêu...'}
                        className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950"
                      />
                      <button type="submit" disabled={busy || !quickTitle.trim()} className="rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-40 dark:bg-amber-400 dark:text-slate-950">
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Inline small reminder note */}
              <div onClick={(e) => e.stopPropagation()} className="mt-3 border-t border-stone-200/70 pt-2.5 dark:border-slate-800">
                <label className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-500">
                  <StickyNote className="h-3 w-3 text-amber-500" /> Lưu ý nhỏ
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    aria-label={`Lưu ý nhỏ ngày ${formatDateDmy(day.dateKey)}`}
                    type="text"
                    maxLength={180}
                    value={draft}
                    onFocus={() => setLockedDayKey(day.dateKey)}
                    onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [day.dateKey]: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void onSaveDayNote(day.dateKey, draft); } }}
                    placeholder="Ghi lưu ý cho ngày này..."
                    className="min-w-0 flex-1 rounded-lg border border-stone-200 bg-white/80 px-2 py-1 text-[11px] outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/80"
                  />
                  <button type="button" disabled={busy || !noteDirty} aria-label="Lưu ghi chú ngày" onClick={() => void onSaveDayNote(day.dateKey, draft)} className="rounded-lg bg-slate-900 p-1.5 text-white disabled:opacity-35 dark:bg-amber-400 dark:text-slate-950">
                    <Save className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
