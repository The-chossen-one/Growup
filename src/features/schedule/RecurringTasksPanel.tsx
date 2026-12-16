import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronRight, Play, Plus, Repeat, Trash2 } from 'lucide-react';
import {
  describeRecurringRule,
  findDueRecurringRules,
  loadRecurringRules,
  saveRecurringRules,
  syncRecurringRulesFromCloud,
  type RecurringFrequency,
  type RecurringTaskRule,
} from '../../lib/recurringTasks';
import type { TaskCategory, TaskRecord } from '../../lib/types';
import type { CreateTaskInput } from './taskService';

const WEEKDAY_BTNS = [
  { day: 1, label: 'T2' }, { day: 2, label: 'T3' }, { day: 3, label: 'T4' },
  { day: 4, label: 'T5' }, { day: 5, label: 'T6' }, { day: 6, label: 'T7' }, { day: 7, label: 'CN' },
];

interface RecurringTasksPanelProps {
  userId: string;
  selectedDate: string;
  existingTasksForDate: TaskRecord[];
  busy: boolean;
  onCreateTask: (input: CreateTaskInput) => Promise<boolean>;
}

export function RecurringTasksPanel({
  userId, selectedDate, existingTasksForDate, busy, onCreateTask,
}: RecurringTasksPanelProps) {
  const [rules, setRules] = useState<RecurringTaskRule[]>(() => loadRecurringRules(userId));
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('health');
  const [priority, setPriority] = useState<1 | 2 | 3 | 4>(2);
  const [minutes, setMinutes] = useState(45);
  const [startTimeHm, setStartTimeHm] = useState('');
  const [frequency, setFrequency] = useState<RecurringFrequency>('weekdays');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [dayOfMonth, setDayOfMonth] = useState(5);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setRules(loadRecurringRules(userId));
    void syncRecurringRulesFromCloud(userId).then((synced) => { if (active) setRules(synced); });
    return () => { active = false; };
  }, [userId]);

  const persist = (next: RecurringTaskRule[]) => {
    setRules(next);
    saveRecurringRules(userId, next);
  };

  const dueRules = findDueRecurringRules(rules, selectedDate, existingTasksForDate.map((t) => t.title));

  const toggleDay = (d: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(d)
        ? prev.length > 1 ? prev.filter((x) => x !== d) : prev
        : [...prev, d].sort((a, b) => a - b),
    );
  };

  const handleAddRule = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    persist([
      {
        id: `rec-${Date.now().toString(36)}`,
        title: clean,
        category,
        priority,
        estimatedMinutes: Math.min(360, Math.max(5, Math.round(minutes || 30))),
        startTimeHm: /^\d{2}:\d{2}$/.test(startTimeHm) ? startTimeHm : undefined,
        frequency,
        daysOfWeek,
        dayOfMonth: Math.min(31, Math.max(1, Math.round(dayOfMonth || 1))),
        enabled: true,
        createdAt: new Date().toISOString(),
      },
      ...rules,
    ]);
    setTitle('');
    setStartTimeHm('');
    setNotice(`Đã thêm lịch lặp "${clean}".`);
  };

  const handleGenerateDue = async () => {
    if (!dueRules.length) return;
    setRunning(true);
    setNotice(null);
    let created = 0;
    const generatedIds = new Set<string>();
    try {
      for (const rule of dueRules) {
        const ok = await onCreateTask({
          title: rule.title,
          category: rule.category,
          priority: rule.priority,
          estimated_minutes: rule.estimatedMinutes,
          scheduled_date: selectedDate,
          start_time_hm: rule.startTimeHm,
        });
        if (ok) {
          created += 1;
          generatedIds.add(rule.id);
        }
      }
      if (generatedIds.size > 0) {
        persist(rules.map((r) => (generatedIds.has(r.id) ? { ...r, lastGeneratedDate: selectedDate } : r)));
        setNotice(`Đã tự sinh ${created} nhiệm vụ lặp cho ngày ${selectedDate}.`);
      }
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="glass-panel rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="flex items-center gap-2 text-left text-sm font-semibold text-slate-900 dark:text-slate-100"
        >
          {expanded ? <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" /> : <ChevronRight className="h-4 w-4 text-slate-500" aria-hidden="true" />}
          <Repeat className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
          <span>Nhiệm vụ lặp lại tự động ({rules.length})</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {dueRules.length > 0 && (
            <button
              type="button"
              disabled={busy || running}
              onClick={() => void handleGenerateDue()}
              className="theme-accent-btn inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-semibold shadow-xs transition active:scale-95 disabled:opacity-50"
            >
              <Play className="h-3 w-3" aria-hidden="true" />
              <span>{running ? 'Đang sinh...' : `Sinh ${dueRules.length} việc ngày ${selectedDate.slice(5)}`}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="rounded-xl border border-stone-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {expanded ? 'Thu gọn' : 'Quản lý lịch lặp'}
          </button>
        </div>
      </div>

      {notice && (
        <p role="status" className="mt-2.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          {notice}
        </p>
      )}

      {expanded && (
        <div className="mt-3.5 space-y-3.5 border-t border-stone-200/70 pt-3.5 dark:border-slate-800">
          <form onSubmit={handleAddRule} className="space-y-2.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input aria-label="Tên nhiệm vụ lặp lại" type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="VD: Tập Calisthenics, Đọc sách 30p, Đóng tiền nhà..." className="rounded-xl border border-stone-300 bg-white/85 px-3 py-2 text-xs sm:col-span-5 dark:border-slate-700 dark:bg-slate-950" />
              <select aria-label="Nhóm việc lặp" value={category} onChange={(e) => setCategory(e.target.value as TaskCategory)} className="rounded-xl border border-stone-300 bg-white/85 px-2.5 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950">
                <option value="health">Sức khỏe</option>
                <option value="work">Công việc</option>
                <option value="study">Học tập</option>
                <option value="finance">Tài chính</option>
                <option value="personal">Cá nhân</option>
              </select>
              <select aria-label="Mức ưu tiên việc lặp" value={priority} onChange={(e) => setPriority(Number(e.target.value) as 1 | 2 | 3 | 4)} className="rounded-xl border border-stone-300 bg-white/85 px-2.5 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950">
                <option value={1}>P1 Ưu tiên</option>
                <option value={2}>P2 Chính</option>
                <option value={3}>P3 Phụ</option>
                <option value={4}>P4 Thấp</option>
              </select>
              <input aria-label="Thời lượng phút" type="number" min={5} max={360} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className="num-tabular rounded-xl border border-stone-300 bg-white/85 px-2.5 py-2 text-xs sm:col-span-1 dark:border-slate-700 dark:bg-slate-950" />
              <input aria-label="Giờ bắt đầu tùy chọn" type="time" value={startTimeHm} onChange={(e) => setStartTimeHm(e.target.value)} className="num-tabular rounded-xl border border-stone-300 bg-white/85 px-2 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select aria-label="Chu kỳ lặp" value={frequency} onChange={(e) => setFrequency(e.target.value as RecurringFrequency)} className="rounded-xl border border-stone-300 bg-white/85 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                  <option value="daily">Hằng ngày</option>
                  <option value="weekdays">Theo thứ trong tuần</option>
                  <option value="monthly">Ngày cố định hằng tháng</option>
                </select>

                {frequency === 'weekdays' && (
                  <div className="flex flex-wrap gap-1">
                    {WEEKDAY_BTNS.map((d) => (
                      <button
                        key={d.day}
                        type="button"
                        onClick={() => toggleDay(d.day)}
                        className={`h-7 min-w-[30px] rounded-lg border px-1.5 text-[11px] font-semibold transition ${
                          daysOfWeek.includes(d.day)
                            ? 'theme-accent-btn border-transparent'
                            : 'border-stone-300 bg-white/70 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                )}

                {frequency === 'monthly' && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <span>Ngày</span>
                    <input aria-label="Ngày trong tháng" type="number" min={1} max={31} value={dayOfMonth} onChange={(e) => setDayOfMonth(Number(e.target.value))} className="num-tabular w-16 rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  </label>
                )}
              </div>

              <button type="submit" className="theme-accent-btn inline-flex min-h-[36px] items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Lưu quy tắc lặp</span>
              </button>
            </div>
          </form>

          {rules.length === 0 ? (
            <p className="text-xs text-slate-500">
              Chưa có nhiệm vụ lặp nào. Thêm lịch tập, đọc sách hoặc hóa đơn định kỳ để tự sinh chỉ với 1 chạm.
            </p>
          ) : (
            <ul className="space-y-2">
              {rules.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/60 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                  <div className="min-w-0">
                    <p className={`font-semibold ${r.enabled ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 line-through'}`}>
                      [P{r.priority}] {r.title}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {describeRecurringRule(r)} • {r.estimatedMinutes} phút{r.startTimeHm ? ` • ${r.startTimeHm}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => persist(rules.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)))} className="rounded-lg border border-stone-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300">
                      {r.enabled ? 'Tạm tắt' : 'Bật lại'}
                    </button>
                    <button type="button" aria-label={`Xóa lịch lặp ${r.title}`} onClick={() => persist(rules.filter((x) => x.id !== r.id))} className="rounded-lg p-1.5 text-slate-400 hover:text-rose-500">
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
