import { useState, type FormEvent } from 'react';
import { Play } from 'lucide-react';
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
  const [minutes, setMinutes] = useState(25);
  const [mode, setMode] = useState<FocusMode>('pomodoro');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const targetId = selectedTaskId || tasks[0]?.id || '';
    await onStart(targetId, minutes, mode);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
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
            value={selectedTaskId || tasks[0]?.id || ''}
            onChange={(e) => setSelectedTaskId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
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
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.minutes}
                type="button"
                onClick={() => {
                  setMinutes(preset.minutes);
                  setMode(preset.mode);
                }}
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  minutes === preset.minutes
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
              Tùy chỉnh (phút)
            </label>
            <input
              id="focus-custom-min"
              type="number"
              min={5}
              max={180}
              value={minutes}
              onChange={(e) => {
                setMinutes(Number(e.target.value));
                setMode('custom');
              }}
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
