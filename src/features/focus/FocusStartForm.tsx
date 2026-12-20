import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Play } from 'lucide-react';
import type { FocusMode, TaskRecord } from '../../lib/types';

const PRESETS = [
  { label: '25 phút', minutes: 25, mode: 'pomodoro' as FocusMode },
  { label: '45 phút', minutes: 45, mode: 'custom' as FocusMode },
  { label: '60 phút', minutes: 60, mode: 'custom' as FocusMode },
];

interface FocusStartFormProps {
  tasks: TaskRecord[];
  busy: boolean;
  onStart: (taskId: string, minutes: number, mode: FocusMode) => Promise<void>;
}

export function FocusStartForm({ tasks, busy, onStart }: FocusStartFormProps) {
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [minutesText, setMinutesText] = useState('25');
  const [mode, setMode] = useState<FocusMode>('pomodoro');

  const effectiveTaskId = tasks.some((t) => t.id === selectedTaskId)
    ? selectedTaskId
    : tasks[0]?.id || '';
  const parsedMinutes = Math.min(180, Math.max(5, Number(minutesText) || 25));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await onStart(effectiveTaskId, parsedMinutes, mode);
  };

  return (
    <section className="glass-panel animate-fade-up rounded-2xl p-6">
      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
        Bắt đầu phiên tập trung mới
      </h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Chọn đúng 1 việc cần làm ngay. Trạng thái đếm giờ tự động đồng bộ giữa điện thoại và máy tính.
      </p>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label htmlFor="focus-task" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Nhiệm vụ thực hiện
          </label>
          <select
            id="focus-task"
            value={effectiveTaskId}
            onChange={(e) => setSelectedTaskId(e.target.value)}
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            {!tasks.length ? (
              <option value="">Chưa có nhiệm vụ chưa hoàn thành</option>
            ) : (
              tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  [P{task.priority}] {task.title} ({task.estimated_minutes} phút)
                </option>
              ))
            )}
          </select>
          {!tasks.length && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
              <span>Bạn chưa có nhiệm vụ nào cho hôm nay hoặc Backlog để gắn với phiên tập trung.</span>
              <Link
                to="/schedule"
                className="inline-flex items-center gap-1 font-semibold underline hover:opacity-80"
              >
                <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tạo nhiệm vụ ngay</span>
              </Link>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.minutes}
                type="button"
                onClick={() => {
                  setMinutesText(String(preset.minutes));
                  setMode(preset.mode);
                }}
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  parsedMinutes === preset.minutes
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="focus-custom-min" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Tùy chỉnh (5–180 phút)
            </label>
            <input
              id="focus-custom-min"
              type="text"
              inputMode="numeric"
              value={minutesText}
              onChange={(e) => {
                setMinutesText(e.target.value.replace(/\D/g, '').slice(0, 3));
                setMode('custom');
              }}
              onBlur={() => setMinutesText(String(parsedMinutes))}
              className="num-tabular w-28 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy || !tasks.length}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
        >
          <Play className="h-4 w-4" aria-hidden="true" />
          <span>Bắt đầu tập trung</span>
        </button>
      </form>
    </section>
  );
}
