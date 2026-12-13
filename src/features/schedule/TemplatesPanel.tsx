import { useState, type FormEvent } from 'react';
import { BookmarkCheck, Play, Plus, Trash2 } from 'lucide-react';
import {
  loadScheduleTemplates,
  saveScheduleTemplates,
  type ScheduleTemplate,
} from '../../lib/productivityUtils';
import type { TaskCategory } from '../../lib/types';
import type { BulkTaskPayload } from './schedulePlannerService';

interface TemplatesPanelProps {
  userId: string;
  selectedDates: string[];
  busy: boolean;
  onApplyTask: (dates: string[], payload: BulkTaskPayload) => Promise<boolean>;
}

export function TemplatesPanel({ userId, selectedDates, busy, onApplyTask }: TemplatesPanelProps) {
  const [templates, setTemplates] = useState<ScheduleTemplate[]>(() =>
    loadScheduleTemplates(userId),
  );
  const [showNew, setShowNew] = useState(false);
  const [tplName, setTplName] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskMinutes, setTaskMinutes] = useState(45);
  const [taskStart, setTaskStart] = useState('08:30');
  const [taskCat, setTaskCat] = useState<TaskCategory>('work');
  const [applyingId, setApplyingId] = useState<string | null>(null);

  const persist = (next: ScheduleTemplate[]) => {
    setTemplates(next);
    saveScheduleTemplates(userId, next);
  };

  const handleAddTemplate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!tplName.trim() || !taskTitle.trim()) return;
    const item: ScheduleTemplate = {
      id: `tpl-${Date.now()}`,
      name: tplName.trim(),
      tasks: [
        {
          title: taskTitle.trim(),
          category: taskCat,
          priority: 1,
          estimatedMinutes: Math.max(5, Math.min(360, taskMinutes)),
          startTimeHm: taskStart || undefined,
        },
      ],
    };
    persist([item, ...templates]);
    setTplName('');
    setTaskTitle('');
    setShowNew(false);
  };

  const handleApply = async (tpl: ScheduleTemplate) => {
    if (!selectedDates.length) return;
    setApplyingId(tpl.id);
    try {
      for (const task of tpl.tasks) {
        await onApplyTask(selectedDates, {
          title: task.title,
          category: task.category,
          priority: task.priority,
          estimatedMinutes: task.estimatedMinutes,
          startTimeHm: task.startTimeHm,
        });
      }
    } finally {
      setApplyingId(null);
    }
  };

  return (
    <section className="glass-panel rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <BookmarkCheck className="h-4 w-4 text-sky-600 dark:text-sky-300" aria-hidden="true" />
            <span>Bộ mẫu lịch lặp nhanh (1 chạm cho {selectedDates.length} ngày đã chọn)</span>
          </h2>
          <p className="text-[11px] text-slate-500">
            Lưu sẵn các bộ lịch cố định rồi áp đồng loạt vào các ngày bạn đã tích ở Bước 1.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNew((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{showNew ? 'Đóng' : 'Tạo mẫu mới'}</span>
        </button>
      </div>

      {showNew && (
        <form onSubmit={handleAddTemplate} className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-stone-200/80 bg-white/70 p-3 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-950/60">
          <input aria-label="Tên bộ mẫu" type="text" required value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Tên mẫu (VD: Lịch học tối)" className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-950" />
          <input aria-label="Tên nhiệm vụ mẫu" type="text" required value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Nhiệm vụ chính trong mẫu..." className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4 dark:border-slate-700 dark:bg-slate-950" />
          <select aria-label="Nhóm mẫu" value={taskCat} onChange={(e) => setTaskCat(e.target.value as TaskCategory)} className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950">
            <option value="work">Công việc</option>
            <option value="study">Học tập</option>
            <option value="health">Sức khỏe</option>
            <option value="personal">Cá nhân</option>
          </select>
          <input aria-label="Số phút mẫu" type="number" min={5} max={360} value={taskMinutes} onChange={(e) => setTaskMinutes(Number(e.target.value))} className="num-tabular rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs sm:col-span-1 dark:border-slate-700 dark:bg-slate-950" />
          <input aria-label="Giờ mẫu" type="time" value={taskStart} onChange={(e) => setTaskStart(e.target.value)} className="num-tabular rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950" />
          <div className="sm:col-span-12">
            <button type="submit" className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-amber-400 dark:text-slate-950">
              Lưu bộ mẫu
            </button>
          </div>
        </form>
      )}

      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {templates.map((tpl) => (
          <div key={tpl.id} className="flex items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/60 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/50">
            <div className="min-w-0">
              <p className="truncate font-semibold text-slate-900 dark:text-slate-100">{tpl.name}</p>
              <p className="truncate text-[11px] text-slate-500">
                {tpl.tasks.map((t) => `${t.title} (${t.estimatedMinutes}p)`).join(' • ')}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={busy || !selectedDates.length || applyingId === tpl.id}
                onClick={() => void handleApply(tpl)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-40 dark:bg-amber-400 dark:text-slate-950"
              >
                <Play className="h-3 w-3" aria-hidden="true" />
                <span>{applyingId === tpl.id ? 'Đang áp...' : 'Áp mẫu'}</span>
              </button>
              <button
                type="button"
                aria-label={`Xóa mẫu ${tpl.name}`}
                onClick={() => persist(templates.filter((x) => x.id !== tpl.id))}
                className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
