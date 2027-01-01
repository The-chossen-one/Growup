import { memo, useEffect, useState, type FormEvent } from 'react';
import { Award, Check, Flag, Plus, Trash2 } from 'lucide-react';
import { pushToast } from '../../components/ToastHost';
import {
  CHALLENGE_PRESETS,
  buildChallengeDaySlots,
  checkInChallengeToday,
  computeChallengeProgress,
  createChallengeSprint,
  deleteChallengeSprint,
  loadChallengeStore,
  syncChallengeStore,
  type ChallengeDuration,
  type ChallengeStore,
} from '../../lib/challengeSprints';

interface ChallengeSprintCardProps {
  userId: string;
  todayKey: string;
}

const DURATIONS: readonly ChallengeDuration[] = [7, 14, 21, 30];

export const ChallengeSprintCard = memo(function ChallengeSprintCard({
  userId,
  todayKey,
}: ChallengeSprintCardProps) {
  const [store, setStore] = useState<ChallengeStore>(() => loadChallengeStore(userId));
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState<ChallengeDuration>(7);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setStore(loadChallengeStore(userId));
    void syncChallengeStore(userId).then((merged) => {
      if (mounted) setStore(merged);
    });
    return () => {
      mounted = false;
    };
  }, [userId]);

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const res = createChallengeSprint(userId, store, {
      title,
      durationDays: duration,
      startDate: todayKey,
    });
    setStore(res.nextStore);
    setTitle('');
    pushToast(`Đã khởi động chiến dịch "${res.sprint.title}" (${duration} ngày).`, 'success');
  };

  const handleStartPreset = (presetTitle: string, presetDuration: ChallengeDuration) => {
    const res = createChallengeSprint(userId, store, {
      title: presetTitle,
      durationDays: presetDuration,
      startDate: todayKey,
    });
    setStore(res.nextStore);
    pushToast(`Đã mở chiến dịch ${presetDuration} ngày: "${presetTitle}".`, 'success');
  };

  const handleCheckIn = (sprintId: string, sprintTitle: string) => {
    const res = checkInChallengeToday(userId, store, sprintId, todayKey);
    if (!res.ok) {
      pushToast(res.error ?? 'Không thể điểm danh.', 'error');
      return;
    }
    setStore(res.nextStore);
    if (res.justCompleted) {
      pushToast(
        `Chinh phục chiến dịch "${sprintTitle}"! Mở khóa huy hiệu và nhận +${res.rewardCoinsAwarded} Xu RPG.`,
        'success',
        true,
      );
    } else {
      pushToast(`Đã điểm danh hôm nay cho "${sprintTitle}".`, 'success');
    }
  };

  const completedCount = store.sprints.filter(
    (s) => computeChallengeProgress(s, todayKey).isCompleted,
  ).length;

  return (
    <section
      aria-label="Chiến Dịch Thử Thách Ngắn Hạn 7 đến 30 Ngày"
      className="glass-panel rounded-2xl p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/70 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Flag className="h-4 w-4 text-emerald-500" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Chiến Dịch Thử Thách (7 / 14 / 21 / 30 Ngày)
          </h2>
        </div>
        <span className="num-tabular rounded-full border border-amber-400/45 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
          {completedCount}/{store.sprints.length} hoàn thành
        </span>
      </div>

      {/* Presets */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {CHALLENGE_PRESETS.map((preset) => (
          <button
            key={preset.title}
            type="button"
            onClick={() => handleStartPreset(preset.title, preset.durationDays)}
            title={preset.hint}
            className="rounded-lg border border-stone-200/80 bg-white/65 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-amber-400/60 hover:bg-amber-500/10 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-200"
          >
            + {preset.title}
          </button>
        ))}
      </div>

      {/* Custom sprint form */}
      <form onSubmit={handleCreate} className="mt-2.5 flex flex-wrap gap-1.5">
        <input
          aria-label="Tên chiến dịch thử thách mới"
          type="text"
          required
          maxLength={90}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Tự đặt thử thách (VD: 14 ngày không lướt video ngắn)..."
          className="min-w-[160px] flex-1 rounded-xl border border-stone-300 bg-white/85 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950/85"
        />
        <select
          aria-label="Độ dài chiến dịch"
          value={duration}
          onChange={(e) => setDuration(Number(e.target.value) as ChallengeDuration)}
          className="num-tabular rounded-xl border border-stone-300 bg-white/85 px-2 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950/85"
        >
          {DURATIONS.map((d) => (
            <option key={d} value={d}>{d} ngày</option>
          ))}
        </select>
        <button
          type="submit"
          className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-400 dark:text-slate-950"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Tạo</span>
        </button>
      </form>

      {/* Active / completed sprints list */}
      <div className="mt-3 max-h-80 space-y-2.5 overflow-y-auto pr-1">
        {!store.sprints.length ? (
          <p className="rounded-xl border border-dashed border-stone-300/80 px-3 py-3 text-center text-xs text-slate-500 dark:border-slate-800">
            Chưa có chiến dịch nào. Bấm một gợi ý phía trên để chạy thử thách ngắn hạn và săn Xu RPG.
          </p>
        ) : (
          store.sprints.map((sprint) => {
            const prog = computeChallengeProgress(sprint, todayKey);
            const slots = buildChallengeDaySlots(sprint, todayKey);
            const confirming = confirmDeleteId === sprint.id;
            return (
              <article
                key={sprint.id}
                className="rounded-xl border border-stone-200/80 bg-white/65 p-3 dark:border-slate-800 dark:bg-slate-950/45"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {sprint.title}
                      </h3>
                      {prog.isCompleted && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          <Award className="h-3 w-3" aria-hidden="true" />
                          <span>Đạt huy hiệu (+{prog.rewardCoins} Xu)</span>
                        </span>
                      )}
                    </div>
                    <p className="num-tabular mt-0.5 text-[11px] text-slate-500">
                      Tiến độ: {prog.checkedCount}/{prog.durationDays} ngày (Đạt chuẩn: {prog.requiredDays} ngày) • Thưởng +{prog.rewardCoins} Xu
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {prog.isActiveRange && (
                      <button
                        type="button"
                        disabled={prog.isTodayChecked}
                        onClick={() => handleCheckIn(sprint.id, sprint.title)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                          prog.isTodayChecked
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-amber-400 dark:text-slate-950'
                        }`}
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        <span>{prog.isTodayChecked ? 'Đã điểm danh' : 'Điểm danh'}</span>
                      </button>
                    )}
                    {confirming ? (
                      <button
                        type="button"
                        onClick={() => {
                          setStore(deleteChallengeSprint(userId, store, sprint.id));
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white"
                      >
                        Xác nhận xóa
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Xóa chiến dịch ${sprint.title}`}
                        onClick={() => setConfirmDeleteId(sprint.id)}
                        className="rounded p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full ${prog.isCompleted ? 'bg-emerald-500' : 'bg-amber-500'}`}
                    style={{ width: `${prog.pct}%` }}
                  />
                </div>

                <div className="mt-2 grid grid-cols-7 gap-1 sm:grid-cols-10">
                  {slots.map((slot) => (
                    <span
                      key={slot.dateKey}
                      title={`Ngày ${slot.dayIndex} (${slot.dateKey})`}
                      className={`num-tabular flex h-6 items-center justify-center rounded-md text-[10px] font-bold ${
                        slot.checked
                          ? 'bg-emerald-500 text-white'
                          : slot.isToday
                            ? 'border border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                            : slot.isPast
                              ? 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                              : 'bg-stone-200/70 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {slot.dayIndex}
                    </span>
                  ))}
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
});
