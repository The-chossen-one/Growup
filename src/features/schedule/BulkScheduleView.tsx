import { useState, type FormEvent } from 'react';
import { CalendarRange, CheckSquare, Layers, StickyNote, Target } from 'lucide-react';
import {
  buildMonthCalendarCells, getWeekDays, groupMonthWeeks, type GoalTier,
} from '../../lib/calendar';
import type { TaskCategory } from '../../lib/types';
import type { BulkTaskPayload } from './schedulePlannerService';
import { CATEGORY_LABELS } from './TaskQuickAddForm';

type BulkMode = 'task' | 'goal' | 'note';

const QUICK_NOTE_PRESETS = [
  'Ưu tiên hoàn thành việc P1 trước 11h',
  'Ngày tập luyện — chuẩn bị đồ sớm',
  'Học sâu 2 phiên Focus không điện thoại',
  'Tổng kết tiến độ & rà soát chi tiêu tối',
];

interface BulkScheduleViewProps {
  monthKey: string;
  todayKey: string;
  busy: boolean;
  onBulkCreateTasks: (dates: string[], payload: BulkTaskPayload) => Promise<boolean>;
  onBulkCreateGoals: (dates: string[], title: string, tier: GoalTier) => Promise<boolean>;
  onBulkSaveNotes: (dates: string[], text: string) => Promise<boolean>;
}

export function BulkScheduleView({
  monthKey, todayKey, busy, onBulkCreateTasks, onBulkCreateGoals, onBulkSaveNotes,
}: BulkScheduleViewProps) {
  const monthCells = buildMonthCalendarCells(monthKey).filter((c) => c.inCurrentMonth);
  const monthWeeks = groupMonthWeeks(monthKey);
  const [selectedDates, setSelectedDates] = useState<string[]>(() =>
    getWeekDays(todayKey).map((d) => d.dateKey),
  );
  const [mode, setMode] = useState<BulkMode>('task');

  const [taskTitle, setTaskTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('work');
  const [priority, setPriority] = useState<1 | 2 | 3 | 4>(2);
  const [estimatedMinutes, setEstimatedMinutes] = useState(30);
  const [startTimeHm, setStartTimeHm] = useState('');

  const [goalTitle, setGoalTitle] = useState('');
  const [goalTier, setGoalTier] = useState<GoalTier>('main');
  const [noteText, setNoteText] = useState('');

  const selectedSet = new Set(selectedDates);
  const toggleDate = (dateKey: string) => {
    setSelectedDates((prev) =>
      prev.includes(dateKey)
        ? prev.filter((d) => d !== dateKey)
        : [...prev, dateKey].sort(),
    );
  };

  const toggleWeekDates = (dates: string[]) => {
    const allSelected = dates.length > 0 && dates.every((d) => selectedSet.has(d));
    setSelectedDates((prev) => {
      if (allSelected) {
        const drop = new Set(dates);
        return prev.filter((d) => !drop.has(d));
      }
      const merged = new Set([...prev, ...dates]);
      return [...merged].sort();
    });
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedDates.length) return;
    if (mode === 'task') {
      const ok = await onBulkCreateTasks(selectedDates, {
        title: taskTitle,
        category,
        priority,
        estimatedMinutes,
        startTimeHm,
      });
      if (ok) {
        setTaskTitle('');
        setStartTimeHm('');
      }
    } else if (mode === 'goal') {
      const ok = await onBulkCreateGoals(selectedDates, goalTitle, goalTier);
      if (ok) setGoalTitle('');
    } else {
      const ok = await onBulkSaveNotes(selectedDates, noteText);
      if (ok) setNoteText('');
    }
  };

  return (
    <div className="space-y-5">
      {/* Step 1: Multi-date selector */}
      <section className="glass-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <CalendarRange className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
              <span>Bước 1: Chọn các ngày cần xếp lịch chung ({selectedDates.length} ngày)</span>
            </h2>
            <p className="text-[11px] text-slate-500">
              Chọn nhanh theo Tuần 1–4 hoặc bấm tích trực tiếp từng ngày trong tháng {monthKey}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {monthWeeks.map((wk) => {
              const allIn = wk.dates.length > 0 && wk.dates.every((d) => selectedSet.has(d));
              return (
                <button
                  key={wk.weekIndex}
                  type="button"
                  aria-pressed={allIn}
                  onClick={() => toggleWeekDates(wk.dates)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    allIn
                      ? 'border-amber-500 bg-slate-900 text-white dark:border-amber-400 dark:bg-amber-400 dark:text-slate-950'
                      : 'border-stone-300 bg-white/75 text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900/75 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  Tuần {wk.weekIndex}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSelectedDates(monthCells.map((c) => c.dateKey))}
              className="rounded-lg border border-stone-300 bg-white/75 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900/75 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cả tháng
            </button>
            <button
              type="button"
              onClick={() => setSelectedDates([])}
              className="rounded-lg border border-stone-300 bg-white/75 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900/75 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Bỏ chọn
            </button>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-7 gap-1.5">
          {monthCells.map((cell) => {
            const checked = selectedSet.has(cell.dateKey);
            return (
              <button
                key={cell.dateKey}
                type="button"
                aria-pressed={checked}
                onClick={() => toggleDate(cell.dateKey)}
                className={`num-tabular rounded-xl border py-2 text-xs font-semibold transition ${
                  checked
                    ? 'border-amber-500 bg-slate-900 text-white dark:border-amber-400 dark:bg-amber-400 dark:text-slate-950'
                    : cell.dateKey === todayKey
                      ? 'border-amber-500/60 bg-amber-500/10 text-amber-900 dark:text-amber-300'
                      : 'border-stone-200 bg-white/60 text-slate-700 hover:bg-stone-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300'
                }`}
              >
                {cell.dayNumber}
              </button>
            );
          })}
        </div>
      </section>

      {/* Step 2: Bulk Action Form */}
      <form onSubmit={handleSubmit} className="glass-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Layers className="h-4 w-4 text-emerald-500" aria-hidden="true" />
            <span>Bước 2: Sắp xếp đồng loạt hoặc gắn lưu ý nhanh</span>
          </h2>
          <div className="inline-flex rounded-xl border border-stone-200 p-0.5 dark:border-slate-700">
            {[
              { key: 'task', label: 'Nhiệm vụ chung', icon: CheckSquare },
              { key: 'goal', label: 'Mục tiêu chung', icon: Target },
              { key: 'note', label: 'Chỉ gắn lưu ý nhanh', icon: StickyNote },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setMode(item.key as BulkMode)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    mode === item.key
                      ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {mode === 'task' && (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
            <input aria-label="Tên nhiệm vụ xếp chung" type="text" required value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Ví dụ: Tập Calisthenics 45p, Đọc sách 30p..." className="rounded-xl border border-stone-300 bg-white/85 px-3 py-2 text-xs md:col-span-4 dark:border-slate-700 dark:bg-slate-950/85" />
            <select aria-label="Phân loại nhiệm vụ" value={category} onChange={(e) => setCategory(e.target.value as TaskCategory)} className="rounded-xl border border-stone-300 bg-white/85 px-2.5 py-2 text-xs md:col-span-2 dark:border-slate-700 dark:bg-slate-950/85">
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select aria-label="Mức ưu tiên nhiệm vụ" value={priority} onChange={(e) => setPriority(Number(e.target.value) as 1 | 2 | 3 | 4)} className="rounded-xl border border-stone-300 bg-white/85 px-2.5 py-2 text-xs md:col-span-2 dark:border-slate-700 dark:bg-slate-950/85">
              <option value={1}>P1 — Ưu tiên</option>
              <option value={2}>P2 — Chính</option>
              <option value={3}>P3 — Phụ</option>
              <option value={4}>P4 — Sau cùng</option>
            </select>
            <input aria-label="Thời lượng phút" type="number" min={5} max={360} value={estimatedMinutes} onChange={(e) => setEstimatedMinutes(Number(e.target.value))} className="num-tabular rounded-xl border border-stone-300 bg-white/85 px-3 py-2 text-xs md:col-span-2 dark:border-slate-700 dark:bg-slate-950/85" />
            <input aria-label="Giờ bắt đầu tùy chọn" type="time" value={startTimeHm} onChange={(e) => setStartTimeHm(e.target.value)} className="num-tabular rounded-xl border border-stone-300 bg-white/85 px-2.5 py-2 text-xs md:col-span-2 dark:border-slate-700 dark:bg-slate-950/85" />
          </div>
        )}

        {mode === 'goal' && (
          <div className="mt-4 flex flex-wrap gap-2.5">
            <select
              aria-label="Cấp độ mục tiêu chung"
              value={goalTier}
              onChange={(e) => setGoalTier(e.target.value as GoalTier)}
              className="rounded-xl border border-stone-300 bg-white/85 px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950/85"
            >
              <option value="main">Mục tiêu chính</option>
              <option value="sub">Mục tiêu phụ</option>
            </select>
            <input
              aria-label="Tên mục tiêu xếp chung"
              type="text"
              required
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder="Ví dụ: Hoàn thành 100% kế hoạch P1 trước 18h..."
              className="min-w-[200px] flex-1 rounded-xl border border-stone-300 bg-white/85 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950/85"
            />
          </div>
        )}

        {mode === 'note' && (
          <div className="mt-4 space-y-2.5">
            <input
              aria-label="Nội dung lưu ý gắn lên bảng lịch"
              type="text"
              maxLength={180}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Nhập lưu ý ngắn gắn lên lịch cho tất cả ngày đã chọn (để trống để xóa lưu ý)..."
              className="w-full rounded-xl border border-stone-300 bg-white/85 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950/85"
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK_NOTE_PRESETS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setNoteText(sample)}
                  className="rounded-lg border border-stone-200 bg-stone-50/70 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4">
          <button
            type="submit"
            disabled={busy || !selectedDates.length}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 active:scale-95 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950 dark:hover:bg-amber-300"
          >
            {mode === 'task'
              ? `Xếp nhiệm vụ cho ${selectedDates.length} ngày`
              : mode === 'goal'
                ? `Tạo mục tiêu cho ${selectedDates.length} ngày`
                : `Gắn lưu ý lên lịch cho ${selectedDates.length} ngày`}
          </button>
        </div>
      </form>
    </div>
  );
}
