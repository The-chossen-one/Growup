import { useEffect, useState, type FormEvent } from 'react';
import {
  BellRing, CalendarClock, Check, CheckSquare, ChevronLeft, ChevronRight, Flag, ListChecks, Pencil, Plus,
  Sparkles, Square, StickyNote, Target, Trash2,
} from 'lucide-react';
import {
  formatDateDmy, getPriorityTier, parseGoalTier, shiftDateByDays, sortTasksByImportance,
  type GoalTier, type TaskImportanceTier,
} from '../../lib/calendar';
import type { GoalRecord } from '../../lib/domainTypes';
import { buildIcsForDayTasks, downloadIcsFile } from '../../lib/scheduleAlarm';
import {
  computeSubtaskSummary, loadAllTaskSubtasks, saveTaskSubtasks, syncTaskSubtasks,
  type TaskSubtaskItem,
} from '../../lib/subtasksAndMetrics';
import type { TaskCategory, TaskRecord } from '../../lib/types';
import { CapacityGuardBanner } from './CapacityGuardBanner';
import { DayTimelineBoard } from './DayTimelineBoard';
import type { DayNoteEntry } from './schedulePlannerService';
import { CATEGORY_LABELS } from './TaskQuickAddForm';
import { TaskRowItem } from './TaskRowItem';
import type { CreateTaskInput } from './taskService';

interface DailyScheduleViewProps {
  userId?: string;
  selectedDate: string;
  todayKey: string;
  dayTasks: TaskRecord[];
  backlogTasks: TaskRecord[];
  dayGoals: GoalRecord[];
  dayNote?: DayNoteEntry;
  lightestNextDate?: string | null;
  busy: boolean;
  onSelectDate: (dateKey: string) => void;
  onJumpToday: () => void;
  onCreateTask: (input: CreateTaskInput) => Promise<boolean>;
  onAutoSchedule: () => void;
  onAssignTaskToSlot?: (task: TaskRecord, startHm: string) => void;
  onToggleTaskDone: (task: TaskRecord) => void;
  onStartFocus: (task: TaskRecord) => void;
  onCarryOver: (task: TaskRecord) => void;
  onDeferTasks?: (tasks: TaskRecord[], targetDate: string) => void;
  onDeleteTask: (taskId: string) => void;
  onCreateGoal: (title: string, tier: GoalTier) => Promise<boolean>;
  onUpdateGoalTitle: (goalId: string, title: string) => Promise<boolean>;
  onToggleGoalDone: (goal: GoalRecord) => void;
  onDeleteGoal: (goalId: string) => void;
  onSaveDayNote: (dateKey: string, text: string) => Promise<boolean>;
}

const TASK_BOARDS: { tier: TaskImportanceTier; priority: 1 | 2 | 3; label: string; hint: string; ring: string; badge: string }[] = [
  { tier: 'urgent', priority: 1, label: '1. Ưu tiên (P1)', hint: 'Quan trọng nhất — làm đầu tiên', ring: 'border-rose-400/60', badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300' },
  { tier: 'main', priority: 2, label: '2. Nhiệm vụ Chính (P2)', hint: 'Trọng tâm trong ngày', ring: 'border-amber-400/60', badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' },
  { tier: 'sub', priority: 3, label: '3. Nhiệm vụ Phụ (P3–P4)', hint: 'Làm sau cùng khi rảnh', ring: 'border-slate-400/50', badge: 'bg-slate-500/15 text-slate-600 dark:text-slate-300' },
];

export function DailyScheduleView({
  userId, selectedDate, todayKey, dayTasks, backlogTasks, dayGoals, dayNote, lightestNextDate, busy,
  onSelectDate, onJumpToday, onCreateTask, onAutoSchedule, onAssignTaskToSlot, onToggleTaskDone,
  onStartFocus, onCarryOver, onDeferTasks, onDeleteTask, onCreateGoal, onUpdateGoalTitle,
  onToggleGoalDone, onDeleteGoal, onSaveDayNote,
}: DailyScheduleViewProps) {
  const [activeGoalBoard, setActiveGoalBoard] = useState<GoalTier | null>(null);
  const [goalDrafts, setGoalDrafts] = useState<Record<GoalTier, string>>({ main: '', sub: '' });
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [editingGoalText, setEditingGoalText] = useState('');

  const [selectedTaskTier, setSelectedTaskTier] = useState<TaskImportanceTier>('main');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskCat, setTaskCat] = useState<TaskCategory>('work');
  const [taskMin, setTaskMin] = useState(30);
  const [taskStart, setTaskStart] = useState('');
  const [taskGoalId, setTaskGoalId] = useState('');
  const [putInBacklog, setPutInBacklog] = useState(false);
  const [subtasksMap, setSubtasksMap] = useState<Record<string, TaskSubtaskItem[]>>(() =>
    userId ? loadAllTaskSubtasks(userId) : {},
  );
  const [openSubtaskId, setOpenSubtaskId] = useState<string | null>(null);
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'timeline'>('list');

  useEffect(() => {
    if (!userId) return;
    let mounted = true;
    setSubtasksMap(loadAllTaskSubtasks(userId));
    void syncTaskSubtasks(userId).then((merged) => { if (mounted) setSubtasksMap(merged); });
    return () => { mounted = false; };
  }, [userId]);

  const handleAddSubtask = (taskId: string) => {
    const clean = subtaskDraft.trim();
    if (!userId || !clean) return;
    const current = subtasksMap[taskId] ?? [];
    const nextItem: TaskSubtaskItem = { id: `sub-${Date.now().toString(36)}`, title: clean.slice(0, 120), done: false };
    setSubtasksMap(saveTaskSubtasks(userId, taskId, [...current, nextItem]));
    setSubtaskDraft('');
  };

  const handleToggleSubtask = (taskId: string, subId: string) => {
    if (!userId) return;
    const next = (subtasksMap[taskId] ?? []).map((item) =>
      item.id === subId ? { ...item, done: !item.done } : item,
    );
    setSubtasksMap(saveTaskSubtasks(userId, taskId, next));
  };

  const handleDeleteSubtask = (taskId: string, subId: string) => {
    if (!userId) return;
    const next = (subtasksMap[taskId] ?? []).filter((item) => item.id !== subId);
    setSubtasksMap(saveTaskSubtasks(userId, taskId, next));
  };

  const [noteDraft, setNoteDraft] = useState(dayNote?.text ?? '');
  useEffect(() => {
    setNoteDraft(dayNote?.text ?? '');
  }, [selectedDate, dayNote?.text]);

  useEffect(() => {
    setTaskGoalId('');
  }, [selectedDate]);

  const sortedTasks = sortTasksByImportance(dayTasks);
  const mainGoals = dayGoals.filter((g) => parseGoalTier(g.description).tier === 'main');
  const subGoals = dayGoals.filter((g) => parseGoalTier(g.description).tier === 'sub');
  const activeBoardMeta = TASK_BOARDS.find((b) => b.tier === selectedTaskTier) ?? TASK_BOARDS[0];

  const handleGoalAdd = async (tier: GoalTier, e: FormEvent) => {
    e.preventDefault();
    const ok = await onCreateGoal(goalDrafts[tier], tier);
    if (ok) setGoalDrafts((prev) => ({ ...prev, [tier]: '' }));
  };

  const handleGoalRename = async (goalId: string) => {
    const ok = await onUpdateGoalTitle(goalId, editingGoalText);
    if (ok) setEditingGoalId(null);
  };

  const handleTaskSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const ok = await onCreateTask({
      title: taskTitle,
      category: taskCat,
      priority: activeBoardMeta.priority,
      estimated_minutes: taskMin,
      scheduled_date: putInBacklog ? null : selectedDate,
      start_time_hm: putInBacklog ? undefined : taskStart,
      goal_id: taskGoalId || null,
    });
    if (ok) {
      setTaskTitle('');
      setTaskStart('');
      setTaskGoalId('');
    }
  };

  return (
    <div className="space-y-5">
      {userId && onDeferTasks && (
        <CapacityGuardBanner
          userId={userId}
          dayTasks={dayTasks}
          lightestNextDate={lightestNextDate ?? null}
          busy={busy}
          onDeferLowPriority={onDeferTasks}
        />
      )}
      {/* Date bar + direct day note */}
      <div className="glass-panel flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" aria-label="Ngày trước" onClick={() => onSelectDate(shiftDateByDays(selectedDate, -1))} className="rounded-lg border border-stone-300 p-1.5 hover:bg-stone-100 dark:border-slate-700 dark:hover:bg-slate-800">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="num-tabular rounded-xl border border-stone-300 bg-white/85 px-3 py-1.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-950/85">
            {formatDateDmy(selectedDate)}
          </span>
          <button type="button" aria-label="Ngày sau" onClick={() => onSelectDate(shiftDateByDays(selectedDate, 1))} className="rounded-lg border border-stone-300 p-1.5 hover:bg-stone-100 dark:border-slate-700 dark:hover:bg-slate-800">
            <ChevronRight className="h-4 w-4" />
          </button>
          <button type="button" onClick={onJumpToday} className="rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-500/25 dark:text-amber-300">
            {selectedDate === todayKey ? 'Hôm nay' : 'Về Hôm nay'}
          </button>
          <button
            type="button"
            disabled={!dayTasks.some((t) => Boolean(t.scheduled_start))}
            onClick={() => downloadIcsFile(`novalife-${selectedDate}.ics`, buildIcsForDayTasks(dayTasks, selectedDate))}
            title="Xuất lịch có khung giờ ra tệp .ics để liên kết Đồng hồ / Lịch điện thoại & laptop"
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-stone-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <BellRing className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" aria-hidden="true" />
            <span>Đồng bộ Lịch (.ics)</span>
          </button>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); void onSaveDayNote(selectedDate, noteDraft); }} className="flex flex-1 items-center gap-2 lg:max-w-md">
          <StickyNote className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
          <input aria-label="Lưu ý nhỏ ngày đang chọn" type="text" maxLength={180} value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} placeholder="Ghi lưu ý nhỏ cho ngày này..." className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white/85 px-3 py-1.5 text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/85" />
          <button type="submit" disabled={busy} className="shrink-0 rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">
            Lưu ý
          </button>
        </form>
      </div>

      {/* Click-directly-into-board Main / Sub Goals */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {([
          { tier: 'main' as GoalTier, title: 'Bảng Mục tiêu Chính', items: mainGoals, pill: 'bg-amber-500/15 text-amber-800 dark:text-amber-300', border: 'border-amber-400/60' },
          { tier: 'sub' as GoalTier, title: 'Bảng Mục tiêu Phụ', items: subGoals, pill: 'bg-sky-500/15 text-sky-700 dark:text-sky-300', border: 'border-sky-400/60' },
        ]).map((board) => {
          const isOpen = activeGoalBoard === board.tier;
          return (
            <section
              key={board.tier}
              onClick={() => setActiveGoalBoard(board.tier)}
              className={`glass-panel motion-card cursor-pointer rounded-2xl p-4 transition ${isOpen ? `ring-2 ring-amber-500/70 ${board.border}` : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-xs font-semibold">
                  <Target className="h-4 w-4 text-amber-500" aria-hidden="true" />
                  <span className={`rounded-md px-2 py-0.5 ${board.pill}`}>{board.title}</span>
                </h2>
                <span className="text-[11px] text-slate-500">
                  {isOpen ? 'Đang chỉnh sửa trực tiếp' : 'Bấm vào bảng để thêm/sửa'}
                </span>
              </div>

              <ul className="mt-3 space-y-1.5">
                {board.items.map((goal) => {
                  const done = goal.status === 'completed';
                  const editing = editingGoalId === goal.id;
                  return (
                    <li key={goal.id} onClick={(e) => e.stopPropagation()} className="flex items-center justify-between gap-2 rounded-lg bg-white/50 px-2.5 py-1.5 text-xs dark:bg-slate-950/40">
                      {editing ? (
                        <div className="flex flex-1 items-center gap-1.5">
                          <input aria-label="Sửa tên mục tiêu" type="text" autoFocus value={editingGoalText} onChange={(e) => setEditingGoalText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void handleGoalRename(goal.id); }} className="min-w-0 flex-1 rounded border border-amber-400 bg-white px-2 py-0.5 text-xs dark:bg-slate-950" />
                          <button type="button" onClick={() => void handleGoalRename(goal.id)} className="rounded bg-emerald-600 p-1 text-white" aria-label="Lưu tên mục tiêu">
                            <Check className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <button type="button" onClick={() => onToggleGoalDone(goal)} aria-label="Đổi trạng thái mục tiêu">
                            {done ? <CheckSquare className="h-3.5 w-3.5 text-emerald-500" /> : <Square className="h-3.5 w-3.5 text-slate-400" />}
                          </button>
                          <button type="button" onClick={() => { setEditingGoalId(goal.id); setEditingGoalText(goal.title); }} className={`min-w-0 flex-1 truncate text-left hover:underline ${done ? 'text-slate-400 line-through' : 'font-medium text-slate-800 dark:text-slate-200'}`} title="Bấm trực tiếp để sửa tên mục tiêu">
                            {goal.title}
                          </button>
                        </div>
                      )}
                      {!editing && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button type="button" aria-label="Sửa mục tiêu" onClick={() => { setEditingGoalId(goal.id); setEditingGoalText(goal.title); }} className="rounded p-1 text-slate-400 hover:text-amber-500">
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button type="button" aria-label="Xóa mục tiêu" onClick={() => onDeleteGoal(goal.id)} className="rounded p-1 text-slate-400 hover:text-rose-500">
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
                {!board.items.length && !isOpen && (
                  <li className="text-[11px] text-slate-500">Chưa có mục tiêu — bấm trực tiếp vào bảng này để thêm.</li>
                )}
              </ul>

              {isOpen && (
                <form onSubmit={(e) => void handleGoalAdd(board.tier, e)} onClick={(e) => e.stopPropagation()} className="mt-3 flex gap-1.5 border-t border-stone-200/70 pt-2.5 dark:border-slate-800">
                  <input aria-label={`Thêm vào ${board.title}`} type="text" autoFocus required value={goalDrafts[board.tier]} onChange={(e) => setGoalDrafts((prev) => ({ ...prev, [board.tier]: e.target.value }))} placeholder={`Nhập nhanh vào ${board.title.toLowerCase()}...`} className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950" />
                  <button type="submit" disabled={busy} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-400 dark:text-slate-950">
                    <Plus className="h-3.5 w-3.5" />
                    <span>Thêm</span>
                  </button>
                </form>
              )}
            </section>
          );
        })}
      </div>

      {/* Selectable Task Tier Boards */}
      <section className="glass-panel rounded-2xl p-4">
        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Chọn bảng mức độ để thêm nhiệm vụ (Ưu tiên -&gt; Chính -&gt; Phụ)
        </p>
        <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {TASK_BOARDS.map((b) => {
            const active = selectedTaskTier === b.tier;
            const count = sortedTasks.filter((t) => getPriorityTier(t.priority) === b.tier).length;
            return (
              <button
                key={b.tier}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedTaskTier(b.tier)}
                className={`rounded-xl border p-3 text-left transition ${
                  active ? `${b.ring} bg-amber-500/10 ring-2 ring-amber-500/60` : 'border-stone-200 bg-white/50 hover:bg-stone-100/70 dark:border-slate-800 dark:bg-slate-950/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${b.badge}`}>{b.label}</span>
                  <span className="num-tabular text-xs font-bold">{count}</span>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">{b.hint}</p>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleTaskSubmit} className="mt-3 grid grid-cols-1 gap-2.5 border-t border-stone-200/70 pt-3 md:grid-cols-12 dark:border-slate-800">
          <input aria-label="Tên nhiệm vụ mới" type="text" required value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder={`Thêm vào ${activeBoardMeta.label}...`} className="rounded-xl border border-stone-300 bg-white/85 px-3 py-2 text-xs md:col-span-4 dark:border-slate-700 dark:bg-slate-950/85" />
          <select aria-label="Phân loại" value={taskCat} onChange={(e) => setTaskCat(e.target.value as TaskCategory)} className="rounded-xl border border-stone-300 bg-white/85 px-2.5 py-2 text-xs md:col-span-2 dark:border-slate-700 dark:bg-slate-950/85">
            {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input aria-label="Số phút dự kiến" type="number" min={5} max={360} value={taskMin} onChange={(e) => setTaskMin(Number(e.target.value))} className="num-tabular rounded-xl border border-stone-300 bg-white/85 px-2.5 py-2 text-xs md:col-span-1 dark:border-slate-700 dark:bg-slate-950/85" />
          <input aria-label="Giờ bắt đầu" type="time" disabled={putInBacklog} value={taskStart} onChange={(e) => setTaskStart(e.target.value)} className="num-tabular rounded-xl border border-stone-300 bg-white/85 px-2.5 py-2 text-xs disabled:opacity-50 md:col-span-2 dark:border-slate-700 dark:bg-slate-950/85" />
          <select aria-label="Gắn mục tiêu ngày" value={taskGoalId} onChange={(e) => setTaskGoalId(e.target.value)} className="rounded-xl border border-stone-300 bg-white/85 px-2 py-2 text-xs md:col-span-2 dark:border-slate-700 dark:bg-slate-950/85">
            <option value="">Gắn mục tiêu...</option>
            {dayGoals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
          <button type="submit" disabled={busy} className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 md:col-span-1 dark:bg-amber-400 dark:text-slate-950">
            Thêm
          </button>
          <label className="flex items-center gap-2 text-xs text-slate-500 md:col-span-12">
            <input type="checkbox" checked={putInBacklog} onChange={(e) => setPutInBacklog(e.target.checked)} />
            <span>Đưa vào Backlog (chờ tự động xếp giờ)</span>
          </label>
        </form>
      </section>

      {/* Priority-ordered Execution Board */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="glass-panel rounded-2xl p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <Flag className="h-4 w-4 text-rose-500" aria-hidden="true" />
                <span>Bảng thực hiện nhiệm vụ ({formatDateDmy(selectedDate)})</span>
              </h2>
              <p className="text-[11px] text-slate-500">Thứ tự thực hiện: Ưu tiên (P1) &gt; Chính (P2) &gt; Phụ (P3–P4)</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex rounded-xl border border-stone-300 p-0.5 dark:border-slate-700" role="group" aria-label="Chế độ xem lịch ngày">
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${viewMode === 'list' ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}
                >
                  Danh sách ưu tiên
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('timeline')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${viewMode === 'timeline' ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}
                >
                  <CalendarClock className="h-3 w-3" aria-hidden="true" />
                  <span>Trục giờ 06:00–23:00</span>
                </button>
              </div>
              <button type="button" disabled={busy} onClick={onAutoSchedule} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tự động xếp giờ</span>
              </button>
            </div>
          </div>
          {viewMode === 'timeline' ? (
            <DayTimelineBoard
              selectedDate={selectedDate}
              todayKey={todayKey}
              dayTasks={dayTasks}
              backlogTasks={backlogTasks}
              busy={busy}
              onToggleTaskDone={onToggleTaskDone}
              onStartFocus={onStartFocus}
              onPickSlotForNewTask={(hm) => {
                setPutInBacklog(false);
                setTaskStart(hm);
              }}
              onAssignTaskToSlot={onAssignTaskToSlot}
            />
          ) : !sortedTasks.length ? (
            <p className="mt-4 text-xs text-slate-500">Chưa có nhiệm vụ nào cho ngày {formatDateDmy(selectedDate)}.</p>
          ) : (
            <div role="list" className="mt-3 space-y-2">
              {sortedTasks.map((task, idx) => {
                const subItems = subtasksMap[task.id] ?? [];
                const subSum = computeSubtaskSummary(subItems);
                const subOpen = openSubtaskId === task.id;
                return (
                  <div key={task.id} role="listitem" className="flex items-start gap-2">
                    <span className="num-tabular mt-3 w-6 shrink-0 text-center text-[11px] font-bold text-slate-400">#{idx + 1}</span>
                    <div className="min-w-0 flex-1">
                      <ul className="list-none p-0">
                        <TaskRowItem task={task} busy={busy} allowCarryOver onToggleDone={onToggleTaskDone} onStartFocus={onStartFocus} onCarryOver={onCarryOver} onDelete={onDeleteTask} />
                      </ul>
                      {userId && (
                        <div className="mt-1 pl-2">
                          <button
                            type="button"
                            onClick={() => { setOpenSubtaskId(subOpen ? null : task.id); setSubtaskDraft(''); }}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-stone-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <ListChecks className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {subSum.total > 0 ? `Việc con: ${subSum.done}/${subSum.total} (${subSum.pct}%)` : 'Thêm việc con'}
                            </span>
                          </button>
                          {subOpen && (
                            <div className="mt-1.5 space-y-1.5 rounded-lg border border-stone-200/80 bg-white/60 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                              {subItems.length > 0 && (
                                <ul className="space-y-1">
                                  {subItems.map((sub) => (
                                    <li key={sub.id} className="flex items-center justify-between gap-2">
                                      <button
                                        type="button"
                                        onClick={() => handleToggleSubtask(task.id, sub.id)}
                                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                                      >
                                        {sub.done ? (
                                          <CheckSquare className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                                        ) : (
                                          <Square className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                                        )}
                                        <span className={sub.done ? 'truncate text-slate-400 line-through' : 'truncate text-slate-800 dark:text-slate-200'}>
                                          {sub.title}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        aria-label="Xóa việc con"
                                        onClick={() => handleDeleteSubtask(task.id, sub.id)}
                                        className="rounded p-0.5 text-slate-400 hover:text-rose-500"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              <div className="flex gap-1.5">
                                <input
                                  aria-label={`Thêm việc con cho ${task.title}`}
                                  type="text"
                                  value={subtaskDraft}
                                  onChange={(e) => setSubtaskDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleAddSubtask(task.id);
                                    }
                                  }}
                                  placeholder="Nhập bước nhỏ rồi bấm Thêm..."
                                  className="min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleAddSubtask(task.id)}
                                  className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-amber-400 dark:text-slate-950"
                                >
                                  Thêm
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="glass-panel rounded-2xl p-5">
          <h2 className="text-sm font-semibold">Backlog chờ xếp ({backlogTasks.length})</h2>
          {!backlogTasks.length ? (
            <p className="mt-4 text-xs text-slate-500">Backlog đang trống.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {sortTasksByImportance(backlogTasks).map((task) => (
                <TaskRowItem key={task.id} task={task} busy={busy} allowCarryOver={false} onToggleDone={onToggleTaskDone} onStartFocus={onStartFocus} onDelete={onDeleteTask} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
