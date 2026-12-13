import { useState, type FormEvent } from 'react';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { formatDateDmy } from '../../lib/calendar';
import {
  computeDaysRemaining,
  loadMilestones,
  saveMilestones,
  type MilestoneItem,
} from '../../lib/productivityUtils';
import { shiftDateKey } from '../../lib/schedule';

interface MilestoneCountdownWidgetProps {
  userId: string;
  todayKey: string;
}

export function MilestoneCountdownWidget({ userId, todayKey }: MilestoneCountdownWidgetProps) {
  const [items, setItems] = useState<MilestoneItem[]>(() => loadMilestones(userId));
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [targetDate, setTargetDate] = useState(() => shiftDateKey(todayKey, 14));
  const [note, setNote] = useState('');

  const persist = (next: MilestoneItem[]) => {
    const sorted = [...next].sort((a, b) => a.targetDate.localeCompare(b.targetDate));
    setItems(sorted);
    saveMilestones(userId, sorted);
  };

  const handleAdd = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim() || !targetDate) return;
    persist([
      ...items,
      { id: `ms-${Date.now()}`, title: title.trim(), targetDate, note: note.trim() },
    ]);
    setTitle('');
    setNote('');
    setShowAdd(false);
  };

  return (
    <section className="glass-panel rounded-2xl p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
          <CalendarClock className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
          <span>Đếm ngược mốc quan trọng ({items.length})</span>
        </h2>
        <button
          type="button"
          onClick={() => setShowAdd((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          <span>{showAdd ? 'Đóng' : 'Ghim mốc'}</span>
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-12">
          <input aria-label="Tên mốc quan trọng" type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="VD: Thi cuối kỳ, Nộp đồ án, Trả thẻ tín dụng..." className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5 dark:border-slate-700 dark:bg-slate-950" />
          <input aria-label="Ngày diễn ra mốc" type="date" required value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className="num-tabular rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-950" />
          <input aria-label="Ghi chú mốc" type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Lưu ý nhỏ..." className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950" />
          <button type="submit" className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white sm:col-span-2 dark:bg-amber-400 dark:text-slate-950">
            Lưu mốc
          </button>
        </form>
      )}

      {!items.length ? (
        <p className="mt-2.5 text-xs text-slate-500">
          Chưa ghim mốc nào. Bấm "Ghim mốc" để đếm ngược kỳ thi, deadline hoặc ngày quan trọng.
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {items.map((item) => {
            const days = computeDaysRemaining(item.targetDate, todayKey);
            const urgent = days >= 0 && days <= 3;
            const past = days < 0;
            const badge =
              days === 0
                ? 'Hôm nay'
                : days > 0
                  ? `Còn ${days} ngày`
                  : `Quá ${Math.abs(days)} ngày`;
            return (
              <div
                key={item.id}
                className={`flex items-start justify-between gap-2 rounded-xl border p-3 text-xs ${
                  urgent
                    ? 'border-rose-400/60 bg-rose-50/75 dark:border-rose-500/40 dark:bg-rose-950/35'
                    : past
                      ? 'border-stone-200 bg-stone-50/60 opacity-75 dark:border-slate-800 dark:bg-slate-950/40'
                      : 'border-stone-200/80 bg-white/65 dark:border-slate-800 dark:bg-slate-950/55'
                }`}
              >
                <div className="min-w-0">
                  <span
                    className={`num-tabular inline-block rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                      urgent
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : past
                          ? 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {badge}
                  </span>
                  <p className="mt-1 truncate font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </p>
                  <p className="num-tabular text-[11px] text-slate-500">
                    {formatDateDmy(item.targetDate)}
                    {item.note ? ` • ${item.note}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Xóa mốc ${item.title}`}
                  onClick={() => persist(items.filter((x) => x.id !== item.id))}
                  className="shrink-0 rounded p-1 text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
