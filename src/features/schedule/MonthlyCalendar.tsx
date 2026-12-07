import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  buildMonthCalendarCells,
  formatVietnameseMonthTitle,
  parseMonthKey,
  shiftMonthKey,
} from '../../lib/calendar';
import type { DayTaskStat } from './taskService';

const WEEKDAY_HEADERS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

interface MonthlyCalendarProps {
  monthKey: string;
  selectedDate: string;
  todayKey: string;
  dayStats: Record<string, DayTaskStat>;
  onMonthChange: (nextMonthKey: string) => void;
  onSelectDate: (dateKey: string) => void;
  onJumpToday: () => void;
}

export function MonthlyCalendar({
  monthKey,
  selectedDate,
  todayKey,
  dayStats,
  onMonthChange,
  onSelectDate,
  onJumpToday,
}: MonthlyCalendarProps) {
  const cells = buildMonthCalendarCells(monthKey);
  const { year, month } = parseMonthKey(monthKey);
  const yearOptions = Array.from({ length: 7 }, (_, i) => year - 2 + i);

  return (
    <section className="rounded-2xl border border-stone-200/90 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#0E1422]">
      {/* Calendar Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5 dark:border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-300">
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {formatVietnameseMonthTitle(monthKey)}
            </h2>
            <p className="text-[11px] text-slate-500">
              Bấm trực tiếp vào một ngày để xem và sắp xếp lịch
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-label="Tháng trước"
            onClick={() => onMonthChange(shiftMonthKey(monthKey, -1))}
            className="rounded-lg border border-stone-300 p-1.5 text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <select
            aria-label="Chọn tháng"
            value={month}
            onChange={(e) =>
              onMonthChange(`${year}-${String(Number(e.target.value)).padStart(2, '0')}`)
            }
            className="num-tabular rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
          >
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
              <option key={m} value={m}>
                Tháng {m}
              </option>
            ))}
          </select>

          <select
            aria-label="Chọn năm"
            value={year}
            onChange={(e) =>
              onMonthChange(`${Number(e.target.value)}-${String(month).padStart(2, '0')}`)
            }
            className="num-tabular rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-label="Tháng sau"
            onClick={() => onMonthChange(shiftMonthKey(monthKey, 1))}
            className="rounded-lg border border-stone-300 p-1.5 text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onJumpToday}
            className="ml-1 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-500/25 dark:bg-amber-400/15 dark:text-amber-300"
          >
            Hôm nay
          </button>
        </div>
      </div>

      {/* Weekday Row (T2 -> CN) */}
      <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
        {WEEKDAY_HEADERS.map((dayLabel, idx) => (
          <div
            key={dayLabel}
            className={`py-1 text-[11px] font-semibold uppercase tracking-wide ${
              idx >= 5 ? 'text-amber-700/80 dark:text-amber-300/80' : 'text-slate-500'
            }`}
          >
            {dayLabel}
          </div>
        ))}
      </div>

      {/* Full Month Day Grid */}
      <div className="mt-1 grid grid-cols-7 gap-1.5">
        {cells.map((cell) => {
          const isSelected = cell.dateKey === selectedDate;
          const isToday = cell.dateKey === todayKey;
          const stat = dayStats[cell.dateKey];
          const allDone = Boolean(stat && stat.total > 0 && stat.done === stat.total);
          const hasPending = Boolean(stat && stat.total > stat.done);

          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => onSelectDate(cell.dateKey)}
              aria-pressed={isSelected}
              className={`flex min-h-[54px] flex-col items-center justify-between rounded-xl border p-1.5 text-left transition sm:min-h-[64px] sm:p-2 ${
                isSelected
                  ? 'border-amber-500 bg-slate-900 text-white shadow-xs dark:border-amber-400 dark:bg-amber-400 dark:text-slate-950'
                  : isToday
                    ? 'border-amber-500/70 bg-amber-50/70 text-slate-900 hover:bg-amber-50 dark:border-amber-400/60 dark:bg-amber-400/10 dark:text-white'
                    : cell.inCurrentMonth
                      ? 'border-stone-200/80 bg-stone-50/40 text-slate-800 hover:border-stone-300 hover:bg-stone-100/80 dark:border-slate-800/80 dark:bg-slate-950/50 dark:text-slate-200 dark:hover:bg-slate-900'
                      : 'border-transparent bg-transparent text-slate-400 opacity-50 hover:opacity-80 dark:text-slate-600'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span className="num-tabular text-xs font-semibold sm:text-sm">
                  {cell.dayNumber}
                </span>
                {isToday && (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isSelected ? 'bg-amber-300 dark:bg-slate-950' : 'bg-amber-500'
                    }`}
                    title="Hôm nay"
                  />
                )}
              </div>

              <div className="mt-1 flex w-full items-center justify-center gap-1">
                {stat && stat.total > 0 ? (
                  <span
                    className={`num-tabular inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                      isSelected
                        ? 'bg-white/15 text-white dark:bg-slate-950/15 dark:text-slate-950'
                        : allDone
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        allDone
                          ? 'bg-emerald-500'
                          : hasPending
                            ? 'bg-amber-500'
                            : 'bg-slate-400'
                      }`}
                    />
                    <span className="hidden sm:inline">
                      {stat.done}/{stat.total}
                    </span>
                    <span className="sm:hidden">{stat.total}</span>
                  </span>
                ) : (
                  <span className="h-3" aria-hidden="true" />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Compact Legend */}
      <div className="mt-3.5 flex flex-wrap items-center gap-4 border-t border-stone-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800/80">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
          <span>Có việc cần làm</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
          <span>Hoàn thành hết</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-xs border border-amber-500 bg-amber-500/20" aria-hidden="true" />
          <span>Hôm nay ({todayKey})</span>
        </span>
      </div>
    </section>
  );
}
