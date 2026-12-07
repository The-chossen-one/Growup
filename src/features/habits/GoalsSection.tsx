import { useState, type FormEvent } from 'react';
import { Target, Trash2 } from 'lucide-react';
import type { GoalRecord, GoalStatus } from '../../lib/domainTypes';
import { computeGoalProgress } from '../../lib/habits';
import type { TaskRecord } from '../../lib/types';

interface GoalsSectionProps {
  goals: GoalRecord[];
  linkedTasks: Pick<TaskRecord, 'goal_id' | 'status'>[];
  busy: boolean;
  onCreate: (title: string, description: string, targetDate: string | null) => Promise<void>;
  onStatusChange: (goalId: string, status: GoalStatus) => Promise<void>;
  onDelete: (goalId: string) => Promise<void>;
}

export function GoalsSection({
  goals,
  linkedTasks,
  busy,
  onCreate,
  onStatusChange,
  onDelete,
}: GoalsSectionProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetDate, setTargetDate] = useState('');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await onCreate(title, description, targetDate || null);
    setTitle('');
    setDescription('');
    setTargetDate('');
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
        <Target className="h-4 w-4" aria-hidden="true" />
        <span>Mục tiêu dài hạn ({goals.length})</span>
      </h2>

      <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-12">
        <input
          aria-label="Tên mục tiêu dài hạn"
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ví dụ: Đạt 15 lần Pull-up chuẩn form trong 3 tháng"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs md:col-span-5 dark:border-slate-700 dark:bg-slate-950"
        />
        <input
          aria-label="Mô tả tiêu chí đạt được"
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Tiêu chí đo lường cụ thể..."
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs md:col-span-4 dark:border-slate-700 dark:bg-slate-950"
        />
        <input
          aria-label="Hạn hoàn thành mục tiêu"
          type="date"
          value={targetDate}
          onChange={(e) => setTargetDate(e.target.value)}
          className="num-tabular rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs md:col-span-2 dark:border-slate-700 dark:bg-slate-950"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 md:col-span-1 dark:bg-slate-100 dark:text-slate-900"
        >
          Thêm
        </button>
      </form>

      {!goals.length ? (
        <p className="mt-4 text-xs text-slate-500">Chưa có mục tiêu dài hạn nào.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {goals.map((goal) => {
            const progress = computeGoalProgress(goal.id, linkedTasks);
            return (
              <li
                key={goal.id}
                className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {goal.title}
                    </p>
                    {goal.description && (
                      <p className="mt-0.5 text-xs text-slate-500">{goal.description}</p>
                    )}
                    <p className="num-tabular mt-1 text-[11px] text-slate-500">
                      Hạn: {goal.target_date ?? 'Chưa đặt'} | Nhiệm vụ liên kết: {progress.completed}/{progress.total} ({progress.pct}%)
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Trạng thái mục tiêu ${goal.title}`}
                      value={goal.status}
                      onChange={(e) => void onStatusChange(goal.id, e.target.value as GoalStatus)}
                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="active">Đang thực hiện</option>
                      <option value="paused">Tạm dừng</option>
                      <option value="completed">Hoàn thành</option>
                    </select>
                    <button
                      type="button"
                      aria-label="Xóa mục tiêu"
                      onClick={() => void onDelete(goal.id)}
                      className="rounded p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {progress.total > 0 && (
                  <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full bg-slate-900 dark:bg-slate-100"
                      style={{ width: `${progress.pct}%` }}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
