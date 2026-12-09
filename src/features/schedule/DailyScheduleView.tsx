import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckSquare, ChevronLeft, ChevronRight, Flag, Sparkles, Square, StickyNote, Target, Trash2,
} from 'lucide-react';
import {
  getPriorityTier, parseGoalTier, shiftDateByDays, sortTasksByImportance,
  type GoalTier, type TaskImportanceTier,
} from '../../lib/calendar';
import type { GoalRecord } from '../../lib/domainTypes';
import type { TaskRecord } from '../../lib/types';
import type { DayNoteEntry } from './schedulePlannerService';
import { TaskQuickAddForm } from './TaskQuickAddForm';
import { TaskRowItem } from './TaskRowItem';
import type { CreateTaskInput } from './taskService';

interface DailyScheduleViewProps {
  selectedDate: string;
  todayKey: string;
  dayTasks: TaskRecord[];
  backlogTasks: TaskRecord[];
  dayGoals: GoalRecord[];
  dayNote?: DayNoteEntry;
  busy: boolean;
  onSelectDate: (dateKey: string) => void;
  onJumpToday: () => void;
  onCreateTask: (input: CreateTaskInput) => Promise<boolean>;
  onAutoSchedule: () => void;
  onToggleTaskDone: (task: TaskRecord) => void;
  onStartFocus: (task: TaskRecord) => void;
  onCarryOver: (task: TaskRecord) => void;
  onDeleteTask: (taskId: string) => void;
  onCreateGoal: (title: string, tier: GoalTier) => Promise<boolean>;
  onToggleGoalDone: (goal: GoalRecord) => void;
  onDeleteGoal: (goalId: string) => void;
  onSaveDayNote: (dateKey: string, text: string) => Promise<boolean>;
}

const TIER_META: Record<TaskImportanceTier, { title: string; badge: string; accent: string }> = {
  urgent: {
    title: 'Nhiệm vụ Ưu tiên (Làm đầu tiên)',
    badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
    accent: 'border-l-rose-500',
  },
  main: {
    title: 'Nhiệm vụ Chính (Trọng tâm)',
    badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
    accent: 'border-l-amber-500',
  },
  sub: {
    title: 'Nhiệm vụ Phụ (Làm sau cùng)',
    badge: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
    accent: 'border-l-slate-400',
  },
};

export function DailyScheduleView({
  selectedDate, todayKey, dayTasks, backlogTasks, dayGoals, dayNote, busy,
  onSelectDate, onJumpToday, onCreateTask, onAutoSchedule, onToggleTaskDone,
  onStartFocus, onCarryOver, onDeleteTask, onCreateGoal, onToggleGoalDone,
  onDeleteGoal, onSaveDayNote,
}: DailyScheduleViewProps) {
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTier, setGoalTier] = useState<GoalTier>('main');
  const [noteDraft, setNoteDraft] = useState(dayNote?.text ?? '');

  useEffect(() => {
    setNoteDraft(dayNote?.text ?? '');
  }, [selectedDate, dayNote?.text]);

  const sortedTasks = sortTasksByImportance(dayTasks);
  const groupedTasks: Record<TaskImportanceTier, TaskRecord[]> = {
    urgent: sortedTasks.filter((t) => getPriorityTier(t.priority) === 'urgent'),
    main: sortedTasks.filter((t) => getPriorityTier(t.priority) === 'main'),
    sub: sortedTasks.filter((t) => getPriorityTier(t.priority) === 'sub'),
  };

  const mainGoals = dayGoals.filter((g) => parseGoalTier(g.description).tier === 'main');
  const subGoals = dayGoals.filter((g) => parseGoalTier(g.description).tier === 'sub');

  const handleGoalSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const ok = await onCreateGoal(goalTitle, goalTier);
    if (ok) setGoalTitle('');
  };

  const handleNoteSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await onSaveDayNote(selectedDate, noteDraft);
  };

  return (
    <div className="space-y-5">
      <div className="glass-panel flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" aria-label="Ngày trước" onClick={() => onSelectDate(shiftDateByDays(selectedDate, -1))} className="rounded-lg border border-stone-300 p-1.5 hover:bg-stone-100 dark:border-slate-700 dark:hover:bg-slate-800">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input aria-label="Chọn ngày xem lịch" type="date" value={selectedDate} onChange={(e) => { if (e.target.value) onSelectDate(e.target.value); }} className="num-tabular rounded-xl border border-stone-300 bg-white/85 px-3 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950/85" />
          <button type="button" aria-label="Ngày sau" onClick={() => onSelectDate(shiftDateByDays(selectedDate, 1))} className="rounded-lg border border-stone-300 p-1.5 hover:bg-stone-100 dark:border-slate-700 dark:hover:bg-slate-800">
            <ChevronRight className="h-4 w-4" />
          </button>
          <button type="button" onClick={onJumpToday} className="rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-500/25 dark:text-amber-300">
            {selectedDate === todayKey ? 'Đang xem Hôm nay' : 'Về Hôm nay'}
          </button>
        </div>

        <form onSubmit={handleNoteSubmit} className="flex flex-1 items-center gap-2 lg:max-w-md">
          <StickyNote className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
          <input aria-label="Lưu ý nhỏ cho ngày đang chọn" type="text" maxLength={180} value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} placeholder="Ghi lưu ý nhỏ cho ngày này (hiện trên lịch tuần/tháng)..." className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white/85 px-3 py-1.5 text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/85" />
          <button type="submit" disabled={busy} className="shrink-0 rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">
            Lưu ý
          </button>
        </form>
      </div>

      {/* Daily Main & Sub Goals */}
      <section className="glass-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Target className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
            <span>Mục tiêu ngày {selectedDate} (Chính / Phụ)</span>
          </h2>
          <span className="num-tabular text-xs text-slate-500">
            Hoàn thành: {dayGoals.filter((g) => g.status === 'completed').length}/{dayGoals.length}
          </span>
        </div>

        <form onSubmit={handleGoalSubmit} className="mt-3 flex flex-wrap gap-2">
          <select
            aria-label="Cấp độ mục tiêu"
            value={goalTier}
            onChange={(e) => setGoalTier(e.target.value as GoalTier)}
            className="rounded-xl border border-stone-300 bg-white/85 px-2.5 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950/85"
          >
            <option value="main">Mục tiêu chính</option>
            <option value="sub">Mục tiêu phụ</option>
          </select>
          <input
            aria-label="Tên mục tiêu trong ngày"
            type="text"
            required
            value={goalTitle}
            onChange={(e) => setGoalTitle(e.target.value)}
            placeholder="Ví dụ: Hoàn thành báo cáo quý, Tập đủ 45 phút..."
            className="min-w-[180px] flex-1 rounded-xl border border-stone-300 bg-white/85 px-3 py-2 text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/85"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
          >
            Thêm mục tiêu
          </button>
        </form>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {[
            { label: 'Mục tiêu chính', items: mainGoals, pill: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' },
            { label: 'Mục tiêu phụ', items: subGoals, pill: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
          ].map((col) => (
            <div key={col.label} className="rounded-xl border border-stone-200/80 bg-white/50 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <p className="mb-2 flex items-center justify-between text-xs font-semibold">
                <span className={`rounded-md px-2 py-0.5 text-[11px] ${col.pill}`}>{col.label}</span>
                <span className="num-tabular text-[11px] text-slate-500">{col.items.length}</span>
              </p>
              {!col.items.length ? (
                <p className="text-[11px] text-slate-500">Chưa có mục tiêu nào.</p>
              ) : (
                <ul className="space-y-1.5">
                  {col.items.map((goal) => {
                    const done = goal.status === 'completed';
                    return (
                      <li key={goal.id} className="flex items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => onToggleGoalDone(goal)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          {done ? (
                            <CheckSquare className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          ) : (
                            <Square className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          )}
                          <span className={`truncate ${done ? 'text-slate-400 line-through' : 'font-medium text-slate-800 dark:text-slate-200'}`}>
                            {goal.title}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label="Xóa mục tiêu"
                          onClick={() => onDeleteGoal(goal.id)}
                          className="rounded p-1 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      <TaskQuickAddForm selectedDate={selectedDate} dayGoals={dayGoals} busy={busy} onCreate={onCreateTask} />

      {/* Priority-ordered Daily Tasks + Backlog */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="glass-panel rounded-2xl p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Flag className="h-4 w-4 text-rose-500" aria-hidden="true" />
                <span>Nhiệm vụ ngày {selectedDate} ({sortedTasks.length})</span>
              </h2>
              <p className="text-[11px] text-slate-500">
                Tự động sắp xếp: Ưu tiên (P1) làm trước -&gt; Chính (P2) -&gt; Phụ (P3–P4) sau cùng
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onAutoSchedule}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 active:scale-95 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tự động xếp giờ</span>
            </button>
          </div>

          {!sortedTasks.length ? (
            <p className="mt-4 text-xs text-slate-500">Chưa có nhiệm vụ nào cho ngày {selectedDate}.</p>
          ) : (
            <div className="mt-4 space-y-4">
              {(['urgent', 'main', 'sub'] as const).map((tier) => {
                const items = groupedTasks[tier];
                if (!items.length) return null;
                const meta = TIER_META[tier];
                return (
                  <div key={tier} className={`border-l-2 pl-3 ${meta.accent}`}>
                    <p className="mb-2 flex items-center gap-2 text-xs font-semibold">
                      <span className={`rounded-md px-2 py-0.5 text-[11px] ${meta.badge}`}>{meta.title}</span>
                      <span className="num-tabular text-[11px] text-slate-400">{items.length}</span>
                    </p>
                    <ul className="space-y-2">
                      {items.map((task) => (
                        <TaskRowItem
                          key={task.id}
                          task={task}
                          busy={busy}
                          allowCarryOver
                          onToggleDone={onToggleTaskDone}
                          onStartFocus={onStartFocus}
                          onCarryOver={onCarryOver}
                          onDelete={onDeleteTask}
                        />
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="glass-panel rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Backlog chờ xếp ({backlogTasks.length})
          </h2>
          {!backlogTasks.length ? (
            <p className="mt-4 text-xs text-slate-500">Backlog đang trống.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {sortTasksByImportance(backlogTasks).map((task) => (
                <TaskRowItem
                  key={task.id}
                  task={task}
                  busy={busy}
                  allowCarryOver={false}
                  onToggleDone={onToggleTaskDone}
                  onStartFocus={onStartFocus}
                  onDelete={onDeleteTask}
                />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
