import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Save, XCircle } from 'lucide-react';
import { usePrivacy } from '../../components/PrivacyContext';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { shiftDateKey } from '../../lib/schedule';
import { formatLocalDateKey } from '../../lib/timezone';
import { useAuth } from '../auth/AuthContext';
import { carryOverTask, toggleTaskDone } from '../schedule/taskService';
import { loadDailyReviewSnapshot, saveDailyReview } from './reviewService';

export function DailyReviewPanel() {
  const { user } = useAuth();
  const { hideAmounts } = usePrivacy();
  const queryClient = useQueryClient();
  const [dateKey, setDateKey] = useState(() => formatLocalDateKey(new Date()));
  const [reflection, setReflection] = useState('');
  const [busy, setBusy] = useState(false);
  const [taskBusyId, setTaskBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const snapshotQuery = useQuery({
    queryKey: ['review', 'daily', user?.id, dateKey],
    queryFn: () => (user ? loadDailyReviewSnapshot(user.id, dateKey) : Promise.resolve(null)),
    enabled: Boolean(user),
  });

  const snapshot = snapshotQuery.data;

  useEffect(() => {
    setReflection(snapshot?.existingReview?.reflection_note ?? '');
  }, [snapshot?.existingReview?.reflection_note, dateKey]);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['review'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
    ]);
  };

  const runSafeTaskAction = async (taskId: string, action: () => Promise<void>, fallback: string) => {
    if (taskBusyId) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setTaskBusyId(taskId);
    try {
      await action();
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : fallback);
    } finally {
      setTaskBusyId(null);
    }
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !snapshot) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await saveDailyReview(user.id, snapshot, reflection);
      await refresh();
      setStatusMsg('Đã chốt và lưu bảng tổng kết cuối ngày.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không lưu được bảng cuối ngày.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex items-center gap-2">
          <label htmlFor="review-date" className="text-xs font-medium text-slate-600 dark:text-slate-400">
            Ngày đối soát:
          </label>
          <input
            id="review-date"
            type="date"
            value={dateKey}
            onChange={(e) => {
              if (e.target.value) setDateKey(e.target.value);
            }}
            className="num-tabular rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

      {snapshot && (
          <span
            className={`num-tabular rounded-md px-2.5 py-1 text-xs font-semibold ${
              snapshot.streakPreserved
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
            }`}
          >
            Kỷ luật: {snapshot.disciplinePct}% (Ngưỡng giữ Streak: {snapshot.targetPct}%) —{' '}
            {snapshot.streakPreserved ? 'GIỮ STREAK' : 'CHƯA ĐẠT'}
          </span>
        )}
      </div>

      {errorMsg && (
        <p role="alert" className="rounded-lg bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          {statusMsg}
        </p>
      )}

      {snapshotQuery.isError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          <span>Không tải được dữ liệu đối soát ngày {dateKey}. Kiểm tra mạng rồi thử lại.</span>
          <button
            type="button"
            onClick={() => void snapshotQuery.refetch()}
            className="rounded-lg border border-rose-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-rose-100 dark:border-rose-800"
          >
            Thử lại
          </button>
        </div>
      )}

      {snapshotQuery.isLoading && !snapshot && (
        <div className="glass-panel rounded-2xl p-5 text-xs text-slate-500">
          Đang tổng hợp dữ liệu đối soát ngày {dateKey}...
        </div>
      )}

      {snapshot && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="glass-panel motion-card rounded-2xl p-3.5">
              <p className="text-[11px] text-slate-500">Hoàn thành việc</p>
              <p className="num-tabular mt-1 text-lg font-semibold">
                {snapshot.completedTasks.length}/{snapshot.completedTasks.length + snapshot.incompleteTasks.length}
              </p>
            </div>
            <div className="glass-panel motion-card rounded-2xl p-3.5">
              <p className="text-[11px] text-slate-500">Tập trung thực</p>
              <p className="num-tabular mt-1 text-lg font-semibold">{snapshot.focusMinutesTotal} phút</p>
            </div>
            <div className="glass-panel motion-card rounded-2xl p-3.5">
              <p className="text-[11px] text-slate-500">Thói quen</p>
              <p className="num-tabular mt-1 text-lg font-semibold">
                {snapshot.habitsCompleted}/{snapshot.habitsTotal}
              </p>
            </div>
            <div className="glass-panel motion-card rounded-2xl p-3.5">
              <p className="text-[11px] text-slate-500">Chi tiêu ngày</p>
              <p className="num-tabular mt-1 text-lg font-semibold">
                {formatMaskedCurrency(snapshot.dayExpenseTotal, hideAmounts)}
              </p>
            </div>
          </div>

          {/* Two-column Completed vs Incomplete table */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="glass-panel rounded-2xl p-5">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Đã hoàn thành ({snapshot.completedTasks.length})</span>
              </h3>
              {!snapshot.completedTasks.length ? (
                <p className="mt-3 text-xs text-slate-500">Chưa có nhiệm vụ nào hoàn thành.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                  {snapshot.completedTasks.map((t) => (
                    <li key={t.id} className="flex items-center justify-between py-2">
                      <span className="font-medium text-slate-800 dark:text-slate-200">{t.title}</span>
                      <span className="num-tabular text-slate-500">{t.actual_focus_minutes} phút</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="glass-panel rounded-2xl p-5">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-400">
                <XCircle className="h-4 w-4" aria-hidden="true" />
                <span>Chưa hoàn thành ({snapshot.incompleteTasks.length})</span>
              </h3>
              {!snapshot.incompleteTasks.length ? (
                <p className="mt-3 text-xs text-slate-500">Không còn việc tồn đọng trong ngày.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                  {snapshot.incompleteTasks.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="font-medium text-slate-800 dark:text-slate-200">{t.title}</span>
                      <div className="flex shrink-0 gap-1.5">
                        <button
                          type="button"
                          disabled={taskBusyId === t.id}
                          onClick={() =>
                            void runSafeTaskAction(
                              t.id,
                              () => toggleTaskDone(t),
                              'Không cập nhật được trạng thái nhiệm vụ.',
                            )
                          }
                          className="rounded border border-emerald-300 px-2 py-0.5 text-[11px] text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-800 dark:text-emerald-300"
                        >
                          Xong
                        </button>
                        <button
                          type="button"
                          disabled={taskBusyId === t.id}
                          onClick={() =>
                            void runSafeTaskAction(
                              t.id,
                              () => carryOverTask(t, shiftDateKey(dateKey, 1)),
                              'Không dời được nhiệm vụ sang ngày mai.',
                            )
                          }
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300"
                        >
                          <span>Dời mai</span>
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <form
            onSubmit={handleSave}
            className="glass-panel space-y-3 rounded-2xl p-5"
          >
            <label htmlFor="daily-reflection" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Nhận xét ngắn cuối ngày (Nguyên nhân trì hoãn & điều cần sửa ngày mai)
            </label>
            <textarea
              id="daily-reflection"
              rows={3}
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
              placeholder="Ghi ngắn gọn điều làm tốt và điểm cần chấn chỉnh..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chốt & Lưu bảng cuối ngày</span>
            </button>
          </form>
        </>
      )}
    </div>
  );
}
