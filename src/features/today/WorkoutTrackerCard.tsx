import { memo, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Dumbbell, Plus, Square, Timer, Trash2, Trophy } from 'lucide-react';
import { pushToast } from '../../components/ToastHost';
import {
  DEFAULT_EXERCISES_BY_SPLIT, WORKOUT_SPLIT_LABELS, getHistoricalBestScore, loadWorkoutStore,
  logWorkoutSet, playRestTimerBeep, removeWorkoutSet, setWorkoutDaySplit, summarizeWorkoutStats,
  syncWorkoutStore, type WorkoutSplit, type WorkoutStore,
} from '../../lib/workoutTracker';

interface WorkoutTrackerCardProps { userId: string; todayKey: string }

const SPLITS = Object.keys(WORKOUT_SPLIT_LABELS) as WorkoutSplit[];
const REST_PRESETS = [60, 90, 120] as const;

function formatMmSs(totalSeconds: number): string {
  return `${String(Math.floor(totalSeconds / 60)).padStart(2, '0')}:${String(totalSeconds % 60).padStart(2, '0')}`;
}

export const WorkoutTrackerCard = memo(function WorkoutTrackerCard({
  userId, todayKey,
}: WorkoutTrackerCardProps) {
  const [store, setStore] = useState<WorkoutStore>(() => loadWorkoutStore(userId));
  const [exercise, setExercise] = useState('');
  const [sets, setSets] = useState('4');
  const [reps, setReps] = useState('10');
  const [weightKg, setWeightKg] = useState('0');
  const [holdSeconds, setHoldSeconds] = useState('0');
  const [restLeft, setRestLeft] = useState(0);

  useEffect(() => {
    let mounted = true;
    setStore(loadWorkoutStore(userId));
    void syncWorkoutStore(userId).then((merged) => { if (mounted) setStore(merged); });
    return () => { mounted = false; };
  }, [userId]);

  useEffect(() => {
    if (restLeft <= 0) return;
    const id = window.setInterval(() => {
      setRestLeft((prev) => {
        if (prev <= 1) {
          playRestTimerBeep();
          pushToast('Hết giờ nghỉ giữa hiệp! Bắt đầu hiệp tiếp theo.', 'success', true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [restLeft]);

  const todaySession = store.sessionsByDate[todayKey];
  const activeSplit: WorkoutSplit = todaySession?.split ?? 'upper';
  const todayEntries = todaySession?.entries ?? [];
  const presets = DEFAULT_EXERCISES_BY_SPLIT[activeSplit];
  const stats = useMemo(() => summarizeWorkoutStats(store), [store]);
  const currentBestHint = useMemo(
    () => (exercise.trim() ? getHistoricalBestScore(store, exercise) : 0),
    [store, exercise],
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = exercise.trim();
    if (!clean) return;
    const res = logWorkoutSet(userId, store, todayKey, {
      split: activeSplit, exercise: clean, sets: Number(sets) || 1,
      reps: Number(reps) || 0, weightKg: Number(weightKg) || 0, holdSeconds: Number(holdSeconds) || 0,
    });
    setStore(res.nextStore);
    setExercise('');
    if (res.isPr) {
      pushToast(`Phá kỷ lục cá nhân (PR) bài ${clean}! +50 XP & tăng chỉ số STR.`, 'success', true);
    } else {
      pushToast(`Đã ghi nhận ${res.entry.sets} hiệp ${clean}.`, 'success');
    }
  };

  return (
    <section aria-label="Sổ Tay Lịch Tập và Theo Dõi Tăng Tải" className="glass-panel rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/70 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Dumbbell className="h-4 w-4 text-amber-500" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Sổ Tay Lịch Tập &amp; Tăng Tải</h2>
        </div>
        <span className="num-tabular rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
          {stats.totalSessions} buổi • {stats.totalPrs} PR (+STR)
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Chọn nhóm buổi tập hôm nay">
        {SPLITS.map((sp) => (
          <button
            key={sp}
            type="button"
            aria-pressed={activeSplit === sp}
            onClick={() => setStore(setWorkoutDaySplit(userId, store, todayKey, sp))}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
              activeSplit === sp
                ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                : 'border border-stone-200 bg-white/60 text-slate-600 hover:bg-stone-100 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300'
            }`}
          >
            {WORKOUT_SPLIT_LABELS[sp]}
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/55 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/45">
        <div className="flex items-center gap-2">
          <Timer className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
          <span className="font-medium text-slate-700 dark:text-slate-200">Nghỉ giữa hiệp:</span>
          {restLeft > 0 && (
            <span className="num-tabular rounded-md bg-sky-500/15 px-2 py-0.5 font-mono font-bold text-sky-700 dark:text-sky-300">
              {formatMmSs(restLeft)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {REST_PRESETS.map((sec) => (
            <button key={sec} type="button" onClick={() => setRestLeft(sec)} className="num-tabular rounded-lg border border-stone-300 px-2 py-0.5 text-[11px] font-semibold hover:bg-stone-100 dark:border-slate-700 dark:hover:bg-slate-800">
              {sec}s
            </button>
          ))}
          {restLeft > 0 && (
            <button type="button" onClick={() => setRestLeft(0)} className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
              <Square className="h-3 w-3" aria-hidden="true" /><span>Dừng</span>
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1">
        {presets.map((ex) => (
          <button key={ex} type="button" onClick={() => setExercise(ex)} className="rounded-md bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-500/20 dark:text-amber-200">
            + {ex}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-2.5 space-y-2">
        <input
          aria-label="Tên bài tập"
          type="text"
          required
          maxLength={80}
          value={exercise}
          onChange={(e) => setExercise(e.target.value)}
          placeholder="Tên bài tập (VD: Kéo xà đơn, Squat, Plank)..."
          className="w-full rounded-xl border border-stone-300 bg-white/85 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950/85"
        />
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { label: 'Hiệp', val: sets, set: setSets, min: 1, max: 50, step: '1' },
            { label: 'Lần (Reps)', val: reps, set: setReps, min: 0, max: 500, step: '1' },
            { label: 'Tạ (kg)', val: weightKg, set: setWeightKg, min: 0, max: 500, step: '0.5' },
            { label: 'Giữ (giây)', val: holdSeconds, set: setHoldSeconds, min: 0, max: 3600, step: '1' },
          ].map((f) => (
            <label key={f.label} className="text-[10px] text-slate-500">
              <span>{f.label}</span>
              <input
                type="number"
                min={f.min}
                max={f.max}
                step={f.step}
                value={f.val}
                onChange={(e) => f.set(e.target.value)}
                className="num-tabular mt-0.5 w-full rounded-lg border border-stone-300 bg-white/85 px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950/85 dark:text-slate-100"
              />
            </label>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="num-tabular text-[11px] text-slate-500">
            {currentBestHint > 0
              ? `Mốc cũ cao nhất: ${currentBestHint} điểm cường độ`
              : 'Ghi đủ hiệp để hệ thống tự bắt kỷ lục (PR)'}
          </span>
          <button type="submit" className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-400 dark:text-slate-950">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /><span>Ghi bài tập</span>
          </button>
        </div>
      </form>

      <div className="mt-3 border-t border-stone-200/70 pt-3 dark:border-slate-800">
        {!todayEntries.length ? (
          <p className="text-xs text-slate-500">Hôm nay ({WORKOUT_SPLIT_LABELS[activeSplit]}) chưa có bài tập nào được ghi.</p>
        ) : (
          <ul className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
            {todayEntries.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/80 bg-white/70 px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-semibold text-slate-900 dark:text-slate-100">{entry.exercise}</span>
                    {entry.isPr && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                        <Trophy className="h-2.5 w-2.5" aria-hidden="true" /><span>PR</span>
                      </span>
                    )}
                  </div>
                  <p className="num-tabular text-[11px] text-slate-500">
                    {entry.sets} hiệp{entry.holdSeconds > 0 ? ` x ${entry.holdSeconds}s giữ` : ` x ${entry.reps} lần`}{entry.weightKg > 0 ? ` (+${entry.weightKg}kg)` : ''}
                  </p>
                </div>
                <button type="button" aria-label={`Xóa bài ${entry.exercise}`} onClick={() => setStore(removeWorkoutSet(userId, store, todayKey, entry.id))} className="rounded p-1 text-slate-400 hover:text-rose-500">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
});
