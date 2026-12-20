import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckSquare, Layers, Pencil, Plus, Save, Square, StickyNote, Target, Trash2,
} from 'lucide-react';
import {
  formatDateDmy, formatVietnameseMonthTitle, getMonthWeekSlots, getPriorityTier,
  parseGoalTier, sortTasksByImportance, type GoalTier, type WeekDayInfo,
} from '../../lib/calendar';
import type { GoalRecord } from '../../lib/domainTypes';
import type { TaskRecord } from '../../lib/types';
import type { BulkEditWeekParams, BulkTaskPayload, DayNoteEntry } from './schedulePlannerService';
import type { CreateTaskInput } from './taskService';

interface WeeklyScheduleViewProps {
  monthKey: string; weekDays: WeekDayInfo[]; todayKey: string; selectedDate: string;
  weekTasks: TaskRecord[]; weekGoals: GoalRecord[]; dayNotes: Record<string, DayNoteEntry>; busy: boolean;
  onSelectDate: (dateKey: string) => void; onJumpThisWeek: () => void;
  onToggleTaskDone: (task: TaskRecord) => void; onDeleteTask: (taskId: string) => void;
  onCreateTaskForDate: (input: CreateTaskInput) => Promise<boolean>;
  onCreateGoalForDate: (dateKey: string, title: string, tier: GoalTier) => Promise<boolean>;
  onToggleGoalDone: (goal: GoalRecord) => void; onDeleteGoal: (goalId: string) => void;
  onSaveDayNote: (dateKey: string, text: string) => Promise<boolean>;
  onBulkAddTasks: (dates: string[], payload: BulkTaskPayload) => Promise<boolean>;
  onBulkAddGoals: (dates: string[], title: string, tier: GoalTier) => Promise<boolean>;
  onBulkAddNotes: (dates: string[], text: string) => Promise<boolean>;
  onBulkEditItems: (params: BulkEditWeekParams) => Promise<boolean>;
  onBulkDeleteItems: (taskIds: string[], goalIds: string[]) => Promise<boolean>;
}

const PRIO_BADGE = {
  urgent: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  main: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  sub: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
};
const PRIO_SHORT = { urgent: 'Ưu tiên', main: 'Chính', sub: 'Phụ' };
const INPUT_CLS = 'rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950';

export function WeeklyScheduleView({
  monthKey, weekDays, todayKey, selectedDate, weekTasks, weekGoals, dayNotes, busy,
  onSelectDate, onJumpThisWeek, onToggleTaskDone, onDeleteTask, onCreateTaskForDate,
  onCreateGoalForDate, onToggleGoalDone, onDeleteGoal, onSaveDayNote,
  onBulkAddTasks, onBulkAddGoals, onBulkAddNotes, onBulkEditItems, onBulkDeleteItems,
}: WeeklyScheduleViewProps) {
  const weekSlots = getMonthWeekSlots(monthKey);
  const weekDateSet = new Set(weekDays.map((d) => d.dateKey));
  const activeWeekIdx = weekSlots.find((s) => weekDateSet.has(s.anchorDate))?.weekIndex ?? 1;

  const [openDayKey, setOpenDayKey] = useState<string | null>(selectedDate);
  const [lockedDayKey, setLockedDayKey] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [quick, setQuick] = useState<{ kind: 'task' | 'goal'; title: string; prio: 1 | 2 | 3; tier: GoalTier }>({
    kind: 'task', title: '', prio: 1, tier: 'main',
  });

  const [batchMode, setBatchMode] = useState(false);
  const [batchTab, setBatchTab] = useState<'add' | 'edit'>('add');
  const [checkedDays, setCheckedDays] = useState<string[]>([]);
  const [checkedTasks, setCheckedTasks] = useState<string[]>([]);
  const [checkedGoals, setCheckedGoals] = useState<string[]>([]);
  const [batchAdd, setBatchAdd] = useState<{ kind: 'task' | 'goal' | 'note'; text: string; prio: 1 | 2 | 3; tier: GoalTier }>({
    kind: 'task', text: '', prio: 1, tier: 'main',
  });
  const [batchEdit, setBatchEdit] = useState<{ status: '' | 'done' | 'active'; prio: '' | '1' | '2' | '3'; date: string; title: string }>({
    status: '', prio: '', date: '', title: '',
  });
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);

  useEffect(() => {
    setConfirmBatchDelete(false);
  }, [checkedTasks, checkedGoals, batchMode, batchTab]);

  const weekStartKey = weekDays[0]?.dateKey ?? '';
  useEffect(() => {
    setCheckedTasks([]);
    setCheckedGoals([]);
    setConfirmBatchDelete(false);
    setCheckedDays(batchMode ? weekDays.map((d) => d.dateKey) : []);
  }, [weekStartKey]);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const d of weekDays) next[d.dateKey] = dayNotes[d.dateKey]?.text ?? '';
    setNoteDrafts(next);
  }, [weekDays, dayNotes]);

  const toggleId = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const totalCheckedItems = checkedTasks.length + checkedGoals.length;

  const handleDirectAdd = async (dateKey: string, e: FormEvent) => {
    e.preventDefault();
    if (!quick.title.trim()) return;
    const ok = quick.kind === 'task'
      ? await onCreateTaskForDate({ title: quick.title, category: 'work', priority: quick.prio, estimated_minutes: 30, scheduled_date: dateKey })
      : await onCreateGoalForDate(dateKey, quick.title, quick.tier);
    if (ok) setQuick((p) => ({ ...p, title: '' }));
  };

  const handleBatchAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!checkedDays.length) return;
    const ok = batchAdd.kind === 'task'
      ? await onBulkAddTasks(checkedDays, { title: batchAdd.text, category: 'work', priority: batchAdd.prio, estimatedMinutes: 30 })
      : batchAdd.kind === 'goal'
        ? await onBulkAddGoals(checkedDays, batchAdd.text, batchAdd.tier)
        : await onBulkAddNotes(checkedDays, batchAdd.text);
    if (ok) setBatchAdd((p) => ({ ...p, text: '' }));
  };

  const handleBatchEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!totalCheckedItems) return;
    const ok = await onBulkEditItems({
      taskIds: checkedTasks,
      goalIds: checkedGoals,
      status: batchEdit.status || undefined,
      priority: batchEdit.prio ? (Number(batchEdit.prio) as 1 | 2 | 3) : undefined,
      targetDate: batchEdit.date || undefined,
      titleOverride: batchEdit.title.trim() || undefined,
    });
    if (ok) {
      setCheckedTasks([]);
      setCheckedGoals([]);
      setBatchEdit({ status: '', prio: '', date: '', title: '' });
    }
  };

  const handleBatchDelete = async () => {
    if (!totalCheckedItems) return;
    if (!confirmBatchDelete) {
      setConfirmBatchDelete(true);
      return;
    }
    setConfirmBatchDelete(false);
    if (await onBulkDeleteItems(checkedTasks, checkedGoals)) {
      setCheckedTasks([]);
      setCheckedGoals([]);
    }
  };

  return (
    <div className="space-y-4">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Lịch Tuần {activeWeekIdx} — {formatVietnameseMonthTitle(monthKey)}
          </h2>
          <p className="text-[11px] text-slate-500">
            {batchMode ? 'Tích chọn ngày (để thêm) hoặc tích mục tiêu/nhiệm vụ (để sửa/xóa hàng loạt)' : 'Rê chuột hoặc chạm vào bảng ngày để chỉnh sửa trực tiếp'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {weekSlots.map((slot) => (
            <button key={slot.weekIndex} type="button" onClick={() => onSelectDate(slot.anchorDate)} className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${slot.weekIndex === activeWeekIdx ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950' : 'border border-stone-300 bg-white/75 text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'}`}>
              {slot.label}
            </button>
          ))}
          <button type="button" onClick={onJumpThisWeek} className="rounded-xl bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-500/25 dark:text-amber-300">
            Tuần này
          </button>
          <button type="button" aria-pressed={batchMode} onClick={() => { setBatchMode((p) => !p); setCheckedDays(weekDays.map((d) => d.dateKey)); setCheckedTasks([]); setCheckedGoals([]); }} className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${batchMode ? 'border-amber-500 bg-amber-500 text-white dark:bg-amber-400 dark:text-slate-950' : 'border-stone-300 bg-white/80 text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'}`}>
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{batchMode ? 'Tắt hàng loạt' : 'Thêm / Sửa / Xóa hàng loạt'}</span>
          </button>
        </div>
      </div>

      {batchMode && (
        <section className="glass-panel animate-fade-up space-y-3 rounded-2xl border-amber-400/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-stone-200 p-0.5 dark:border-slate-700">
              <button type="button" onClick={() => setBatchTab('add')} className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold ${batchTab === 'add' ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}>
                <Plus className="h-3.5 w-3.5" /> Thêm hàng loạt ({checkedDays.length} ngày)
              </button>
              <button type="button" onClick={() => setBatchTab('edit')} className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold ${batchTab === 'edit' ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}>
                <Pencil className="h-3.5 w-3.5" /> Sửa / Xóa đã tích ({totalCheckedItems} mục)
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {batchTab === 'add' ? (
                <>
                  <button type="button" onClick={() => setCheckedDays(weekDays.map((d) => d.dateKey))} className="rounded-lg border border-stone-300 px-2 py-1 hover:bg-stone-100 dark:border-slate-700">Tích cả tuần</button>
                  <button type="button" onClick={() => setCheckedDays([])} className="rounded-lg border border-stone-300 px-2 py-1 hover:bg-stone-100 dark:border-slate-700">Bỏ chọn ngày</button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => { setCheckedTasks(weekTasks.map((t) => t.id)); setCheckedGoals(weekGoals.map((g) => g.id)); }} className="rounded-lg border border-stone-300 px-2 py-1 hover:bg-stone-100 dark:border-slate-700">Tích tất cả mục</button>
                  <button type="button" onClick={() => { setCheckedTasks([]); setCheckedGoals([]); }} className="rounded-lg border border-stone-300 px-2 py-1 hover:bg-stone-100 dark:border-slate-700">Bỏ tích mục</button>
                  <button type="button" disabled={busy || !totalCheckedItems} onClick={() => void handleBatchDelete()} className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold text-white disabled:opacity-40 ${confirmBatchDelete ? 'animate-pulse bg-rose-700 ring-2 ring-rose-300' : 'bg-rose-600 hover:bg-rose-700'}`}><Trash2 className="h-3 w-3" /> {confirmBatchDelete ? `Bấm lại để xóa ${totalCheckedItems} mục` : `Xóa (${totalCheckedItems})`}</button>
                  {confirmBatchDelete && (
                    <button type="button" onClick={() => setConfirmBatchDelete(false)} className="rounded-lg border border-stone-300 px-2 py-1 hover:bg-stone-100 dark:border-slate-700">Hủy</button>
                  )}
                </>
              )}
            </div>
          </div>

          {batchTab === 'add' ? (
            <form onSubmit={handleBatchAdd} className="flex flex-wrap items-center gap-2">
              <select aria-label="Loại thêm hàng loạt" value={batchAdd.kind} onChange={(e) => setBatchAdd((p) => ({ ...p, kind: e.target.value as 'task' | 'goal' | 'note' }))} className={`${INPUT_CLS} font-medium`}><option value="task">Nhiệm vụ</option><option value="goal">Mục tiêu</option><option value="note">Lưu ý nhỏ</option></select>
              {batchAdd.kind === 'task' && <select aria-label="Mức ưu tiên hàng loạt" value={batchAdd.prio} onChange={(e) => setBatchAdd((p) => ({ ...p, prio: Number(e.target.value) as 1 | 2 | 3 }))} className={INPUT_CLS}><option value={1}>Ưu tiên (P1)</option><option value={2}>Chính (P2)</option><option value={3}>Phụ (P3)</option></select>}
              {batchAdd.kind === 'goal' && <select aria-label="Cấp mục tiêu hàng loạt" value={batchAdd.tier} onChange={(e) => setBatchAdd((p) => ({ ...p, tier: e.target.value as GoalTier }))} className={INPUT_CLS}><option value="main">Mục tiêu chính</option><option value="sub">Mục tiêu phụ</option></select>}
              <input aria-label="Nội dung thêm hàng loạt" type="text" required={batchAdd.kind !== 'note'} value={batchAdd.text} onChange={(e) => setBatchAdd((p) => ({ ...p, text: e.target.value }))} placeholder="Nhập nội dung thêm cho các ngày đã tích..." className={`${INPUT_CLS} min-w-[180px] flex-1`} />
              <button type="submit" disabled={busy || !checkedDays.length} className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-amber-400 dark:text-slate-950">Thêm cho {checkedDays.length} ngày</button>
            </form>
          ) : (
            <form onSubmit={handleBatchEdit} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <select aria-label="Đổi trạng thái hàng loạt" value={batchEdit.status} onChange={(e) => setBatchEdit((p) => ({ ...p, status: e.target.value as '' | 'done' | 'active' }))} className={`${INPUT_CLS} sm:col-span-2`}><option value="">Trạng thái: Giữ</option><option value="done">Đánh dấu Xong</option><option value="active">Đưa về Chưa xong</option></select>
              <select aria-label="Đổi mức độ hàng loạt" value={batchEdit.prio} onChange={(e) => setBatchEdit((p) => ({ ...p, prio: e.target.value as '' | '1' | '2' | '3' }))} className={`${INPUT_CLS} sm:col-span-2`}><option value="">Ưu tiên: Giữ</option><option value="1">Ưu tiên (P1)</option><option value="2">Chính (P2)</option><option value="3">Phụ (P3)</option></select>
              <select aria-label="Dời ngày hàng loạt" value={batchEdit.date} onChange={(e) => setBatchEdit((p) => ({ ...p, date: e.target.value }))} className={`${INPUT_CLS} num-tabular sm:col-span-3`}><option value="">Dời ngày: Giữ nguyên</option>{weekDays.map((d) => <option key={d.dateKey} value={d.dateKey}>Sang {d.weekdayShort} ({formatDateDmy(d.dateKey)})</option>)}</select>
              <input aria-label="Đổi tên mới tùy chọn" type="text" value={batchEdit.title} onChange={(e) => setBatchEdit((p) => ({ ...p, title: e.target.value }))} placeholder="Đổi tên mới (bỏ trống nếu giữ)..." className={`${INPUT_CLS} sm:col-span-3`} />
              <button type="submit" disabled={busy || !totalCheckedItems || (!batchEdit.status && !batchEdit.prio && !batchEdit.date && !batchEdit.title.trim())} className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40 sm:col-span-2 dark:bg-amber-400 dark:text-slate-950">Áp dụng sửa</button>
            </form>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4">
        {weekDays.map((day) => {
          const isToday = day.dateKey === todayKey;
          const isExpanded = !batchMode && (openDayKey === day.dateKey || lockedDayKey === day.dateKey);
          const dayChecked = checkedDays.includes(day.dateKey);
          const tasks = sortTasksByImportance(weekTasks.filter((t) => t.scheduled_date === day.dateKey));
          const goals = weekGoals.filter((g) => g.target_date === day.dateKey);
          const doneTasks = tasks.filter((t) => t.status === 'done').length;
          const draft = noteDrafts[day.dateKey] ?? '';
          const noteDirty = draft.trim() !== (dayNotes[day.dateKey]?.text ?? '').trim();

          return (
            <article key={day.dateKey} onMouseEnter={() => { if (!batchMode && !lockedDayKey) setOpenDayKey(day.dateKey); }} onClick={() => { if (!batchMode) { setOpenDayKey(day.dateKey); setLockedDayKey(day.dateKey); } }} className={`glass-panel motion-card flex cursor-pointer flex-col justify-between rounded-2xl p-4 transition ${isToday ? 'ring-2 ring-amber-500/80 dark:ring-amber-400/75' : dayChecked && batchMode ? 'border-amber-500 ring-1 ring-amber-500/50' : isExpanded ? 'border-amber-400/70 ring-1 ring-amber-400/40' : ''}`}>
              <div>
                <div className="flex items-center justify-between gap-2 border-b border-stone-200/70 pb-2 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {batchMode && <input type="checkbox" aria-label={`Tích chọn ngày ${formatDateDmy(day.dateKey)}`} checked={dayChecked} onChange={() => setCheckedDays((p) => toggleId(p, day.dateKey))} onClick={(e) => e.stopPropagation()} className="h-3.5 w-3.5 accent-amber-500" />}
                    <span className={`num-tabular text-xs font-bold ${day.isWeekend ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-slate-100'}`}>
                      {day.weekdayShort} • {formatDateDmy(day.dateKey)}
                    </span>
                    {isToday && <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white dark:bg-amber-400 dark:text-slate-950">HÔM NAY</span>}
                  </div>
                  <span className="num-tabular text-[11px] font-medium text-slate-500">{doneTasks}/{tasks.length}</span>
                </div>

                {goals.length > 0 && (
                  <div className="mt-2.5 space-y-1">
                    <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-amber-700 dark:text-amber-300"><Target className="h-3 w-3" /> Mục tiêu ({goals.length})</p>
                    {goals.map((g) => {
                      const done = g.status === 'completed';
                      const { tier } = parseGoalTier(g.description);
                      const picked = checkedGoals.includes(g.id);
                      return (
                        <div key={g.id} onClick={(e) => e.stopPropagation()} className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] ${picked ? 'bg-amber-500/25 ring-1 ring-amber-500/50' : 'bg-amber-500/8'}`}>
                          {batchMode ? (
                            <input type="checkbox" aria-label={`Tích chọn mục tiêu ${g.title}`} checked={picked} onChange={() => { setCheckedGoals((p) => toggleId(p, g.id)); setBatchTab('edit'); }} className="h-3.5 w-3.5 accent-amber-500" />
                          ) : (
                            <button type="button" onClick={() => onToggleGoalDone(g)}>{done ? <CheckSquare className="h-3 w-3 text-emerald-500" /> : <Square className="h-3 w-3 text-amber-600" />}</button>
                          )}
                          <span className={`min-w-0 flex-1 truncate ${done ? 'text-slate-400 line-through' : 'font-medium'}`}>[{tier === 'main' ? 'Chính' : 'Phụ'}] {g.title}</span>
                          {isExpanded && <button type="button" aria-label="Xóa mục tiêu" onClick={() => onDeleteGoal(g.id)} className="text-slate-400 hover:text-rose-500"><Trash2 className="h-3 w-3" /></button>}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="mt-2.5 space-y-1">
                  {!tasks.length ? (
                    <p className="text-[11px] text-slate-400">{batchMode ? 'Chưa có nhiệm vụ.' : 'Trống lịch — chạm/rê chuột để thêm.'}</p>
                  ) : (
                    tasks.map((t) => {
                      const done = t.status === 'done';
                      const tier = getPriorityTier(t.priority);
                      const picked = checkedTasks.includes(t.id);
                      return (
                        <div key={t.id} onClick={(e) => e.stopPropagation()} className={`flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs ${picked ? 'bg-amber-500/20 ring-1 ring-amber-500/50' : 'hover:bg-stone-100/70 dark:hover:bg-slate-800/60'}`}>
                          {batchMode ? (
                            <input type="checkbox" aria-label={`Tích chọn nhiệm vụ ${t.title}`} checked={picked} onChange={() => { setCheckedTasks((p) => toggleId(p, t.id)); setBatchTab('edit'); }} className="h-3.5 w-3.5 accent-amber-500" />
                          ) : (
                            <button type="button" onClick={() => onToggleTaskDone(t)}>{done ? <CheckSquare className="h-3.5 w-3.5 text-emerald-500" /> : <Square className="h-3.5 w-3.5 text-slate-400" />}</button>
                          )}
                          <span className={`min-w-0 flex-1 truncate ${done ? 'text-slate-400 line-through' : ''}`}>{t.title}</span>
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${PRIO_BADGE[tier]}`}>{PRIO_SHORT[tier]}</span>
                          {isExpanded && <button type="button" aria-label="Xóa nhiệm vụ" onClick={() => onDeleteTask(t.id)} className="text-slate-400 hover:text-rose-500"><Trash2 className="h-3 w-3" /></button>}
                        </div>
                      );
                    })
                  )}
                </div>

                {isExpanded && (
                  <form onSubmit={(e) => void handleDirectAdd(day.dateKey, e)} onClick={(e) => e.stopPropagation()} className="animate-fade-up mt-3 space-y-2 rounded-xl border border-amber-400/40 bg-amber-500/5 p-2.5">
                    <div className="flex items-center gap-1.5">
                      <select aria-label="Loại thêm nhanh" value={quick.kind} onChange={(e) => setQuick((p) => ({ ...p, kind: e.target.value as 'task' | 'goal' }))} className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-950">
                        <option value="task">Nhiệm vụ</option><option value="goal">Mục tiêu</option>
                      </select>
                      {quick.kind === 'task' ? (
                        <select aria-label="Mức ưu tiên" value={quick.prio} onChange={(e) => setQuick((p) => ({ ...p, prio: Number(e.target.value) as 1 | 2 | 3 }))} className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950">
                          <option value={1}>Ưu tiên (P1)</option><option value={2}>Chính (P2)</option><option value={3}>Phụ (P3)</option>
                        </select>
                      ) : (
                        <select aria-label="Cấp mục tiêu" value={quick.tier} onChange={(e) => setQuick((p) => ({ ...p, tier: e.target.value as GoalTier }))} className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950">
                          <option value="main">Chính</option><option value="sub">Phụ</option>
                        </select>
                      )}
                    </div>
                    <div className="flex gap-1.5">
                      <input aria-label={`Thêm trực tiếp vào ${formatDateDmy(day.dateKey)}`} type="text" value={quick.title} onFocus={() => setLockedDayKey(day.dateKey)} onChange={(e) => setQuick((p) => ({ ...p, title: e.target.value }))} placeholder={quick.kind === 'task' ? 'Tên nhiệm vụ...' : 'Tên mục tiêu...'} className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950" />
                      <button type="submit" disabled={busy || !quick.title.trim()} className="rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-40 dark:bg-amber-400 dark:text-slate-950"><Plus className="h-3.5 w-3.5" /></button>
                    </div>
                  </form>
                )}
              </div>

              <div onClick={(e) => e.stopPropagation()} className="mt-3 border-t border-stone-200/70 pt-2.5 dark:border-slate-800">
                <label className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-500"><StickyNote className="h-3 w-3 text-amber-500" /> Lưu ý nhỏ</label>
                <div className="flex items-center gap-1.5">
                  <input aria-label={`Lưu ý nhỏ ngày ${formatDateDmy(day.dateKey)}`} type="text" maxLength={180} value={draft} onFocus={() => setLockedDayKey(day.dateKey)} onChange={(e) => setNoteDrafts((p) => ({ ...p, [day.dateKey]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void onSaveDayNote(day.dateKey, draft); } }} placeholder="Ghi lưu ý cho ngày này..." className="min-w-0 flex-1 rounded-lg border border-stone-200 bg-white/80 px-2 py-1 text-[11px] outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/80" />
                  <button type="button" disabled={busy || !noteDirty} aria-label="Lưu ghi chú ngày" onClick={() => void onSaveDayNote(day.dateKey, draft)} className="rounded-lg bg-slate-900 p-1.5 text-white disabled:opacity-35 dark:bg-amber-400 dark:text-slate-950"><Save className="h-3 w-3" /></button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
