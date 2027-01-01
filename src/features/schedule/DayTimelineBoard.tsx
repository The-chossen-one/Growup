import { memo, useEffect, useMemo, useState } from 'react';
import { CalendarClock, CheckSquare, Play, Plus, Square } from 'lucide-react';
import {
  TIMELINE_END_HOUR,
  TIMELINE_START_HOUR,
  buildDayTimelineLayout,
  computeCurrentTimeMarker,
} from '../../lib/dayTimeline';
import type { TaskRecord } from '../../lib/types';

interface DayTimelineBoardProps {
  selectedDate: string;
  todayKey: string;
  dayTasks: TaskRecord[];
  backlogTasks: TaskRecord[];
  busy: boolean;
  onToggleTaskDone: (task: TaskRecord) => void;
  onStartFocus: (task: TaskRecord) => void;
  onPickSlotForNewTask: (startHm: string) => void;
  onAssignTaskToSlot?: (task: TaskRecord, startHm: string) => void;
}

const HOURS = Array.from(
  { length: TIMELINE_END_HOUR - TIMELINE_START_HOUR },
  (_, idx) => TIMELINE_START_HOUR + idx,
);

function getBlockStyle(priority: number, isDone: boolean): string {
  if (isDone) {
    return 'border-emerald-400/50 bg-emerald-500/12 text-emerald-900 dark:text-emerald-200 opacity-75';
  }
  if (priority === 1) {
    return 'border-rose-500/70 bg-rose-500/15 text-rose-950 dark:text-rose-100';
  }
  if (priority === 2) {
    return 'border-amber-500/70 bg-amber-500/18 text-amber-950 dark:text-amber-100';
  }
  return 'border-sky-500/60 bg-sky-500/15 text-sky-950 dark:text-sky-100';
}

export const DayTimelineBoard = memo(function DayTimelineBoard({
  selectedDate,
  todayKey,
  dayTasks,
  backlogTasks,
  busy,
  onToggleTaskDone,
  onStartFocus,
  onPickSlotForNewTask,
  onAssignTaskToSlot,
}: DayTimelineBoardProps) {
  const [selectedSlotHm, setSelectedSlotHm] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => new Date());

  useEffect(() => {
    if (selectedDate !== todayKey) return;
    const id = window.setInterval(() => setNowTick(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, [selectedDate, todayKey]);

  const layout = useMemo(() => buildDayTimelineLayout(dayTasks), [dayTasks]);
  const timeMarker = useMemo(
    () => (selectedDate === todayKey ? computeCurrentTimeMarker(nowTick) : null),
    [selectedDate, todayKey, nowTick],
  );

  const assignableTasks = useMemo(() => {
    const seen = new Set<string>();
    const list: TaskRecord[] = [];
    for (const t of [...layout.unscheduledTasks, ...backlogTasks]) {
      if (t.status === 'done' || seen.has(t.id)) continue;
      seen.add(t.id);
      list.push(t);
    }
    return list;
  }, [layout.unscheduledTasks, backlogTasks]);

  const handleSelectSlot = (startHm: string) => {
    setSelectedSlotHm(startHm);
    onPickSlotForNewTask(startHm);
  };

  return (
    <div className="mt-3 space-y-3">
      {/* Free gaps summary & 1-click slot selection */}
      <div className="rounded-xl border border-stone-200/80 bg-white/55 p-3 dark:border-slate-800 dark:bg-slate-950/45">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
            <CalendarClock className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
            <span>Khoảng trống khả dụng (&gt;= 30 phút):</span>
          </p>
          <span className="text-[11px] text-slate-500">
            Bấm khung giờ để điền sẵn giờ hoặc gắn nhanh việc từ Backlog
          </span>
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {!layout.freeGaps.length ? (
            <span className="text-[11px] text-slate-500">Lịch ngày này đã kín khung 08:00–22:00.</span>
          ) : (
            layout.freeGaps.map((gap) => {
              const active = selectedSlotHm === gap.startHm;
              return (
                <button
                  key={`${gap.startHm}-${gap.endHm}`}
                  type="button"
                  onClick={() => handleSelectSlot(gap.startHm)}
                  className={`num-tabular rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'border-amber-500 bg-amber-500/20 text-amber-900 dark:text-amber-200'
                      : 'border-emerald-400/45 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-200'
                  }`}
                >
                  Trống {gap.startHm}–{gap.endHm} ({gap.durationMin}p)
                </button>
              );
            })
          )}
        </div>

        {selectedSlotHm && onAssignTaskToSlot && assignableTasks.length > 0 && (
          <div className="mt-2.5 border-t border-stone-200/70 pt-2 dark:border-slate-800">
            <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
              Gắn nhanh việc chờ vào khung {selectedSlotHm}:
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {assignableTasks.slice(0, 6).map((task) => (
                <button
                  key={task.id}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    onAssignTaskToSlot(task, selectedSlotHm);
                    setSelectedSlotHm(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:border-amber-400 hover:bg-amber-500/10 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <Plus className="h-3 w-3 text-amber-500" aria-hidden="true" />
                  <span className="max-w-[160px] truncate">{task.title}</span>
                  <span className="num-tabular text-[10px] text-slate-500">({task.estimated_minutes}p)</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 06:00 -> 23:00 Vertical Visual Grid */}
      <div className="overflow-x-auto">
        <div className="relative min-w-[340px] rounded-xl border border-stone-200/80 bg-white/60 p-2 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="relative h-[748px] pl-12">
            {/* Hour rows */}
            {HOURS.map((hour, idx) => {
              const hm = `${String(hour).padStart(2, '0')}:00`;
              const topPct = (idx / HOURS.length) * 100;
              const heightPct = 100 / HOURS.length;
              return (
                <button
                  key={hour}
                  type="button"
                  onClick={() => handleSelectSlot(hm)}
                  title={`Chọn khung ${hm} để thêm nhiệm vụ mới`}
                  style={{ top: `${topPct}%`, height: `${heightPct}%` }}
                  className="group absolute inset-x-0 flex items-start border-t border-stone-200/70 text-left hover:bg-amber-500/6 dark:border-slate-800/80"
                >
                  <span className="num-tabular -mt-2 w-12 shrink-0 pr-2 text-right text-[10px] font-semibold text-slate-400 group-hover:text-amber-600 dark:group-hover:text-amber-300">
                    {hm}
                  </span>
                </button>
              );
            })}
            <span className="num-tabular pointer-events-none absolute bottom-0 left-0 w-12 pr-2 text-right text-[10px] font-semibold text-slate-400">
              {String(TIMELINE_END_HOUR).padStart(2, '0')}:00
            </span>

            {/* Positioned task blocks layer */}
            <div className="pointer-events-none absolute inset-y-0 right-1 left-12">
              {timeMarker && (
                <div
                  style={{ top: `${timeMarker.topPct}%` }}
                  className="absolute inset-x-0 z-20 flex items-center"
                >
                  <span className="num-tabular -ml-11 rounded bg-rose-600 px-1 py-0.5 text-[9px] font-bold text-white shadow-xs">
                    {timeMarker.timeHm}
                  </span>
                  <div className="h-0.5 flex-1 bg-rose-500 shadow-xs" />
                </div>
              )}

              {layout.blocks.map((b) => {
                const isDone = b.task.status === 'done';
                const leftPct = (b.colIndex / b.colCount) * 100;
                const widthPct = 100 / b.colCount;
                return (
                  <div
                    key={b.task.id}
                    style={{
                      top: `${b.topPct}%`,
                      height: `${b.heightPct}%`,
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                    }}
                    className="pointer-events-auto absolute z-10 p-0.5"
                  >
                    <div
                      className={`flex h-full flex-col justify-between overflow-hidden rounded-lg border-l-4 px-2 py-1 text-[11px] shadow-xs ${getBlockStyle(b.task.priority, isDone)}`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onToggleTaskDone(b.task)}
                          className="flex min-w-0 flex-1 items-center gap-1 text-left"
                        >
                          {isDone ? (
                            <CheckSquare className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Square className="h-3.5 w-3.5 shrink-0 opacity-70" />
                          )}
                          <span className={`truncate font-semibold ${isDone ? 'line-through' : ''}`}>
                            {b.task.title}
                          </span>
                        </button>
                        {!isDone && (
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Tập trung vào ${b.task.title}`}
                            onClick={() => onStartFocus(b.task)}
                            className="shrink-0 rounded bg-slate-900/85 p-1 text-white hover:bg-slate-900 dark:bg-amber-400 dark:text-slate-950"
                          >
                            <Play className="h-2.5 w-2.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <p className="num-tabular truncate text-[10px] opacity-80">
                        {b.startHm}–{b.endHm} • P{b.task.priority}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {layout.unscheduledTasks.length > 0 && (
        <p className="text-[11px] text-slate-500">
          Còn {layout.unscheduledTasks.length} việc trong ngày chưa gắn giờ — hãy bấm một ô trống phía trên hoặc nút &quot;Tự động xếp giờ&quot;.
        </p>
      )}
    </div>
  );
});
