import { ArrowRight, CheckSquare, Play, Square, Trash2 } from 'lucide-react';
import { formatTimeHm } from '../../lib/schedule';
import type { TaskRecord } from '../../lib/types';
import { CATEGORY_LABELS } from './TaskQuickAddForm';

interface TaskRowItemProps {
  task: TaskRecord;
  busy: boolean;
  allowCarryOver: boolean;
  onToggleDone: (task: TaskRecord) => void;
  onStartFocus: (task: TaskRecord) => void;
  onCarryOver?: (task: TaskRecord) => void;
  onDelete: (taskId: string) => void;
}

export function TaskRowItem({
  task,
  busy,
  allowCarryOver,
  onToggleDone,
  onStartFocus,
  onCarryOver,
  onDelete,
}: TaskRowItemProps) {
  const isDone = task.status === 'done';
  const isMissed = task.status === 'missed';

  return (
    <li
      className={`flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between ${
        isMissed
          ? 'border-rose-400/70 bg-rose-50/70 dark:border-rose-500/40 dark:bg-rose-950/30'
          : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/60'
      }`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <button
          type="button"
          aria-label={isDone ? 'Bỏ đánh dấu hoàn thành' : 'Đánh dấu hoàn thành'}
          onClick={() => onToggleDone(task)}
          className="mt-0.5 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
        >
          {isDone ? <CheckSquare className="h-4 w-4 text-emerald-600" /> : <Square className="h-4 w-4" />}
        </button>
        <div className="min-w-0">
          <p className={`text-sm font-medium ${isDone ? 'text-slate-400 line-through' : isMissed ? 'text-rose-800 dark:text-rose-200' : 'text-slate-900 dark:text-slate-100'}`}>
            {task.title}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              P{task.priority}
            </span>
            {isMissed && (
              <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                Không hoàn thành (Quá giờ)
              </span>
            )}
            <span>{CATEGORY_LABELS[task.category]}</span>
            {task.scheduled_start && task.scheduled_end && (
              <span className="num-tabular font-medium text-slate-700 dark:text-slate-300">
                {formatTimeHm(task.scheduled_start)} - {formatTimeHm(task.scheduled_end)}
              </span>
            )}
            <span className="num-tabular">
              Tập trung: {task.actual_focus_minutes}/{task.estimated_minutes} phút
            </span>
            {task.missed_count > 0 && !isMissed && (
              <span className="text-amber-700 dark:text-amber-400">Trễ/Dời {task.missed_count} lần</span>
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {!isDone && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onStartFocus(task)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Play className="h-3 w-3" aria-hidden="true" />
            <span>Tập trung</span>
          </button>
        )}
        {allowCarryOver && !isDone && onCarryOver && (
          <button
            type="button"
            disabled={busy}
            title="Dời sang ngày mai"
            onClick={() => onCarryOver(task)}
            className="rounded-md border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          aria-label="Xóa nhiệm vụ"
          onClick={() => onDelete(task.id)}
          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
