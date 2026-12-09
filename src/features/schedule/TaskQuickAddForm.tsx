import { useState, type FormEvent } from 'react';
import { CalendarPlus } from 'lucide-react';
import type { GoalRecord } from '../../lib/domainTypes';
import type { TaskCategory } from '../../lib/types';
import type { CreateTaskInput } from './taskService';

export const CATEGORY_LABELS: Record<TaskCategory, string> = {
  work: 'Công việc',
  health: 'Sức khỏe / Tập luyện',
  study: 'Học tập',
  finance: 'Tài chính',
  personal: 'Cá nhân',
};

interface TaskQuickAddFormProps {
  selectedDate: string;
  dayGoals?: GoalRecord[];
  busy: boolean;
  onCreate: (input: CreateTaskInput) => Promise<boolean>;
}

export function TaskQuickAddForm({
  selectedDate,
  dayGoals = [],
  busy,
  onCreate,
}: TaskQuickAddFormProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('work');
  const [priority, setPriority] = useState<1 | 2 | 3 | 4>(2);
  const [estimatedMinutes, setEstimatedMinutes] = useState(30);
  const [putInBacklog, setPutInBacklog] = useState(false);
  const [startTimeHm, setStartTimeHm] = useState('');
  const [goalId, setGoalId] = useState('');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ok = await onCreate({
      title,
      category,
      priority,
      estimated_minutes: estimatedMinutes,
      scheduled_date: putInBacklog ? null : selectedDate,
      start_time_hm: putInBacklog ? undefined : startTimeHm,
      goal_id: goalId || null,
    });
    if (ok) {
      setTitle('');
      setStartTimeHm('');
      setGoalId('');
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="glass-panel grid grid-cols-1 gap-3 rounded-2xl p-4 md:grid-cols-12"
    >
      <div className="md:col-span-4">
        <label htmlFor="task-title" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
          Nhiệm vụ mới
        </label>
        <input
          id="task-title"
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ví dụ: Tập thân trên Calisthenics..."
          className="w-full rounded-xl border border-stone-300 bg-white/80 px-3 py-2 text-sm outline-none transition focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/80"
        />
      </div>

      <div className="md:col-span-2">
        <label htmlFor="task-cat" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
          Phân loại
        </label>
        <select
          id="task-cat"
          value={category}
          onChange={(e) => setCategory(e.target.value as TaskCategory)}
          className="w-full rounded-xl border border-stone-300 bg-white/80 px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950/80"
        >
          {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>

      <div className="md:col-span-2">
        <label htmlFor="task-prio" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
          Cấp nhiệm vụ
        </label>
        <select
          id="task-prio"
          value={priority}
          onChange={(e) => setPriority(Number(e.target.value) as 1 | 2 | 3 | 4)}
          className="w-full rounded-xl border border-stone-300 bg-white/80 px-2 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950/80"
        >
          <option value={1}>P1 — Ưu tiên</option>
          <option value={2}>P2 — Chính</option>
          <option value={3}>P3 — Phụ</option>
          <option value={4}>P4 — Sau cùng</option>
        </select>
      </div>

      <div className="md:col-span-1">
        <label htmlFor="task-min" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
          Phút
        </label>
        <input
          id="task-min"
          type="number"
          min={5}
          max={360}
          value={estimatedMinutes}
          onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
          className="num-tabular w-full rounded-xl border border-stone-300 bg-white/80 px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950/80"
        />
      </div>

      <div className="md:col-span-2">
        <label htmlFor="task-start" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
          Giờ bắt đầu (tùy chọn)
        </label>
        <input
          id="task-start"
          type="time"
          disabled={putInBacklog}
          value={startTimeHm}
          onChange={(e) => setStartTimeHm(e.target.value)}
          className="num-tabular w-full rounded-xl border border-stone-300 bg-white/80 px-2.5 py-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950/80"
        />
      </div>

      <div className="flex items-end md:col-span-1">
        <button
          type="submit"
          disabled={busy}
          className="flex w-full items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-slate-800 active:scale-95 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950 dark:hover:bg-amber-300"
        >
          <CalendarPlus className="h-4 w-4" aria-hidden="true" />
          <span className="md:hidden">Thêm</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-12">
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <input
            type="checkbox"
            checked={putInBacklog}
            onChange={(e) => setPutInBacklog(e.target.checked)}
          />
          <span>Đưa vào Backlog (chờ tự động xếp giờ sau)</span>
        </label>

        {dayGoals.length > 0 && (
          <div className="flex items-center gap-2">
            <label htmlFor="task-goal" className="text-xs text-slate-500">
              Gắn mục tiêu:
            </label>
            <select
              id="task-goal"
              value={goalId}
              onChange={(e) => setGoalId(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white/80 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950/80"
            >
              <option value="">Không gắn</option>
              {dayGoals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </form>
  );
}
