import { memo, useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Pencil, Save, StickyNote, X } from 'lucide-react';
import {
  buildMonthCalendarCells,
  formatVietnameseMonthTitle,
  parseMonthKey,
  shiftMonthKey,
} from '../../lib/calendar';
import type { DayNoteEntry } from './schedulePlannerService';
import type { DayTaskStat } from './taskService';

const WEEKDAY_HEADERS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

interface MonthlyCalendarProps {
  monthKey: string;
  selectedDate: string;
  todayKey: string;
  dayStats: Record<string, DayTaskStat>;
  goalStats?: Record<string, DayTaskStat>;
  dayNotes?: Record<string, DayNoteEntry>;
  busy?: boolean;
  onMonthChange: (nextMonthKey: string) => void;
  onSelectDate: (dateKey: string) => void;
  onJumpToday: () => void;
  onSaveDayNote?: (dateKey: string, text: string) => Promise<boolean>;
}

export const MonthlyCalendar = memo(function MonthlyCalendar({
  monthKey,
  selectedDate,
  todayKey,
  dayStats,
  goalStats = {},
  dayNotes = {},
  busy = false,
  onMonthChange,
  onSelectDate,
  onJumpToday,
  onSaveDayNote,
}: MonthlyCalendarProps) {
  const cells = useMemo(() => buildMonthCalendarCells(monthKey), [monthKey]);
  const { year, month } = parseMonthKey(monthKey);
  const yearOptions = useMemo(() => Array.from({ length: 7 }, (_, i) => year - 2 + i), [year]);
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');

  const startInlineNote = (dateKey: string) => {
    setEditingDate(dateKey);
    setNoteText(dayNotes[dateKey]?.text ?? '');
    onSelectDate(dateKey);
  };

  const handleSaveInlineNote = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingDate || !onSaveDayNote) return;
    const ok = await onSaveDayNote(editingDate, noteText);
    if (ok) {
      setEditingDate(null);
      setNoteText('');
    }
  };

  return (
    <section className="glass-panel rounded-2xl p-3.5 sm:p-5">
      {/* Calendar Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-stone-100 pb-3 dark:border-slate-800/80 sm:gap-3 sm:pb-3.5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 sm:h-9 sm:w-9 dark:text-amber-300">
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-slate-900 sm:text-base dark:text-slate-100">
              {formatVietnameseMonthTitle(monthKey)}
            </h2>
            <p className="hidden text-[11px] text-slate-500 sm:block">
              Bấm ô ngày để xem chi tiết, hoặc bấm biểu tượng bút để ghi thẳng lưu ý nhỏ lên bảng lịch
            </p>
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center justify-between gap-1.5 sm:w-auto sm:justify-end">
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Tháng trước" onClick={() => onMonthChange(shiftMonthKey(monthKey, -1))} className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-stone-300 text-slate-700 hover:bg-stone-100 active:scale-95 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <select aria-label="Chọn tháng" value={month} onChange={(e) => onMonthChange(`${year}-${String(Number(e.target.value)).padStart(2, '0')}`)} className="num-tabular min-h-[36px] rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-950">
              {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => <option key={m} value={m}>Tháng {m}</option>)}
            </select>
            <select aria-label="Chọn năm" value={year} onChange={(e) => onMonthChange(`${Number(e.target.value)}-${String(month).padStart(2, '0')}`)} className="num-tabular min-h-[36px] rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-950">
              {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <button type="button" aria-label="Tháng sau" onClick={() => onMonthChange(shiftMonthKey(monthKey, 1))} className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-stone-300 text-slate-700 hover:bg-stone-100 active:scale-95 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <button type="button" onClick={onJumpToday} className="min-h-[36px] rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-500/25 active:scale-95 dark:bg-amber-400/15 dark:text-amber-300">
            Hôm nay
          </button>
        </div>
      </div>

      {/* Inline quick-note composer directly attached to the calendar board */}
      {editingDate && onSaveDayNote && (
        <form
          onSubmit={handleSaveInlineNote}
          className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/10 p-2.5"
        >
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Lưu ý ngày {editingDate}:</span>
          </span>
          <input
            aria-label={`Nhập lưu ý trực tiếp cho ngày ${editingDate}`}
            type="text"
            autoFocus
            maxLength={180}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Ghi lưu ý ngắn lên bảng lịch (để trống để xóa)..."
            className="min-w-[180px] flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
          >
            <Save className="h-3 w-3" aria-hidden="true" />
            <span>Lưu</span>
          </button>
          <button
            type="button"
            aria-label="Đóng khung ghi lưu ý"
            onClick={() => setEditingDate(null)}
            className="rounded-lg p-1 text-slate-500 hover:bg-white/60 dark:hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </form>
      )}

      {/* Weekday Row (T2 -> CN) */}
      <div className="mt-2.5 grid grid-cols-7 gap-1 text-center sm:mt-3 sm:gap-1.5">
        {WEEKDAY_HEADERS.map((dayLabel, idx) => (
          <div
            key={dayLabel}
            className={`py-1 text-[10px] font-semibold uppercase tracking-wide sm:text-[11px] ${
              idx >= 5 ? 'text-amber-700/80 dark:text-amber-300/80' : 'text-slate-500'
            }`}
          >
            {dayLabel}
          </div>
        ))}
      </div>

      {/* Full Month Day Grid */}
      <div className="mt-1 grid grid-cols-7 gap-1 sm:gap-1.5">
        {cells.map((cell) => {
          const isSelected = cell.dateKey === selectedDate;
          const isToday = cell.dateKey === todayKey;
          const stat = dayStats[cell.dateKey];
          const gStat = goalStats[cell.dateKey];
          const note = dayNotes[cell.dateKey]?.text ?? '';
          const allDone = Boolean(stat && stat.total > 0 && stat.done === stat.total);
          const hasPending = Boolean(stat && stat.total > stat.done);

          return (
            <div
              key={cell.dateKey}
              onClick={() => onSelectDate(cell.dateKey)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectDate(cell.dateKey);
                }
              }}
              aria-pressed={isSelected}
              className={`group flex min-h-[54px] cursor-pointer flex-col justify-between rounded-xl border p-1 text-left transition active:scale-[0.97] sm:min-h-[82px] sm:p-2 ${
                isSelected
                  ? 'border-amber-500 bg-slate-900 text-white shadow-xs dark:border-amber-400 dark:bg-amber-400 dark:text-slate-950'
                  : isToday
                    ? 'border-amber-500/70 bg-amber-50/70 text-slate-900 hover:bg-amber-50 dark:border-amber-400/60 dark:bg-amber-400/10 dark:text-white'
                    : cell.inCurrentMonth
                      ? 'border-stone-200/80 bg-stone-50/40 text-slate-800 hover:border-stone-300 hover:bg-stone-100/80 dark:border-slate-800/80 dark:bg-slate-950/50 dark:text-slate-200 dark:hover:bg-slate-900'
                      : 'border-transparent bg-transparent text-slate-400 opacity-50 hover:opacity-80 dark:text-slate-600'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-0.5 sm:gap-1">
                <span className="num-tabular text-xs font-semibold sm:text-sm">
                  {cell.dayNumber}
                </span>
                <div className="flex items-center gap-0.5 sm:gap-1">
                  {isToday && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isSelected ? 'bg-amber-300 dark:bg-slate-950' : 'bg-amber-500'
                      }`}
                      title="Hôm nay"
                    />
                  )}
                  {onSaveDayNote && (
                    <button
                      type="button"
                      aria-label={`Ghi lưu ý lên ngày ${cell.dateKey}`}
                      title="Ghi lưu ý nhỏ lên ngày này"
                      onClick={(e) => {
                        e.stopPropagation();
                        startInlineNote(cell.dateKey);
                      }}
                      className={`rounded p-0.5 transition ${
                        note
                          ? 'text-amber-500 opacity-100 dark:text-amber-600'
                          : isSelected
                            ? 'opacity-90'
                            : 'hidden opacity-40 hover:opacity-100 group-hover:opacity-100 sm:inline-flex'
                      }`}
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {note && (
                <p
                  title={note}
                  className={`mt-1 line-clamp-1 rounded px-1 py-0.5 text-[10px] leading-tight font-medium ${
                    isSelected
                      ? 'bg-white/15 text-amber-200 dark:bg-slate-950/15 dark:text-slate-950'
                      : 'bg-amber-500/15 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  {note}
                </p>
              )}

              <div className="mt-1 flex w-full flex-wrap items-center justify-center gap-1">
                {stat && stat.total > 0 && (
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
                    <span className="hidden sm:inline">{stat.done}/{stat.total}</span>
                    <span className="sm:hidden">{stat.total}</span>
                  </span>
                )}
                {gStat && gStat.total > 0 && (
                  <span
                    className={`num-tabular hidden rounded-full px-1.5 py-0.5 text-[9px] font-semibold sm:inline ${
                      isSelected
                        ? 'bg-white/15 text-white dark:bg-slate-950/15 dark:text-slate-950'
                        : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    MT {gStat.done}/{gStat.total}
                  </span>
                )}
              </div>
            </div>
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
});
