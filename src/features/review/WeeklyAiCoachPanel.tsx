import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BrainCircuit, Sparkles } from 'lucide-react';
import { useOnlineStatus } from '../../components/OfflineStatusBar';
import { pushToast } from '../../components/ToastHost';
import type { AiCitation, ProposedTaskItem } from '../../lib/domainTypes';
import { loadEnergyLogs } from '../../lib/energyAndBackup';
import { formatCurrency, isTransferTransaction } from '../../lib/finance';
import { shiftDateKey } from '../../lib/schedule';
import { formatLocalDateKey } from '../../lib/timezone';
import { useTodayKey } from '../../lib/useTodayKey';
import { pushProposedTasksToSchedule, sendAiPrompt } from '../ai/aiService';
import { ProposedTasksCard } from '../ai/ProposedTasksCard';
import { useAuth } from '../auth/AuthContext';
import { listTransactionsForMonth } from '../finance/financeService';
import { listRecentDailyReviews } from './reviewService';

export function WeeklyAiCoachPanel() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const todayKey = useTodayKey();
  const isOnline = useOnlineStatus();
  const currentMonthKey = todayKey.slice(0, 7);
  const start7Key = shiftDateKey(todayKey, -6);
  const prevMonthNeeded = start7Key.slice(0, 7) !== currentMonthKey ? start7Key.slice(0, 7) : null;

  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<{
    markdown: string;
    tasks: ProposedTaskItem[];
    citations: AiCitation[];
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const reviewsQuery = useQuery({
    queryKey: ['review', 'history', user?.id, todayKey],
    queryFn: () => (user ? listRecentDailyReviews(user.id, todayKey, 84) : Promise.resolve([])),
    enabled: Boolean(user),
    staleTime: 2 * 60_000,
  });

  const txQuery = useQuery({
    queryKey: ['finance', 'transactions', user?.id, currentMonthKey, prevMonthNeeded ?? 'single'],
    queryFn: async () => {
      if (!user) return [];
      const cur = await listTransactionsForMonth(user.id, currentMonthKey);
      if (!prevMonthNeeded) return cur;
      const prev = await listTransactionsForMonth(user.id, prevMonthNeeded).catch(() => []);
      return [...cur, ...prev];
    },
    enabled: Boolean(user),
    staleTime: 2 * 60_000,
  });

  const handleAnalyzeWeek = async () => {
    if (!user || !isOnline) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const start7 = shiftDateKey(todayKey, -6);
      const last7Reviews = (reviewsQuery.data ?? []).filter((r) => r.review_date >= start7);
      const active7 = last7Reviews.filter(
        (r) => r.tasks_planned > 0 || r.habits_completed > 0 || r.discipline_pct > 0,
      );
      const totalPlanned = last7Reviews.reduce((s, r) => s + r.tasks_planned, 0);
      const totalDone = last7Reviews.reduce((s, r) => s + r.tasks_completed, 0);
      const totalFocus = last7Reviews.reduce((s, r) => s + r.focus_minutes_total, 0);
      const avgDiscipline = active7.length
        ? Math.round(
            active7.reduce((s, r) => s + Number(r.discipline_pct || 0), 0) / active7.length,
          )
        : 0;
      const streakDays = active7.filter((r) => r.streak_preserved).length;

      const last7Expense = (txQuery.data ?? [])
        .filter((tx) => {
          if (tx.kind !== 'expense' || isTransferTransaction(tx)) return false;
          const parsedDate = new Date(tx.occurred_at);
          const dayKey = !Number.isNaN(parsedDate.getTime())
            ? formatLocalDateKey(parsedDate)
            : String(tx.occurred_at).slice(0, 10);
          return dayKey >= start7;
        })
        .reduce((s, tx) => s + Number(tx.amount || 0), 0);

      const energyLogs = loadEnergyLogs(user.id).filter((e) => e.dateKey >= start7);
      const sleepVals = energyLogs
        .map((e) => e.sleepHours)
        .filter((v): v is number => typeof v === 'number' && v > 0);
      const avgSleep = sleepVals.length
        ? (sleepVals.reduce((a, b) => a + b, 0) / sleepVals.length).toFixed(1)
        : 'chưa ghi nhận';

      const prompt = [
        `Hãy làm cố vấn kỷ luật cá nhân tổng kết 7 ngày qua (${start7} đến ${todayKey}):`,
        `- Số ngày có hoạt động: ${active7.length}/7 (giữ Streak: ${streakDays} ngày)`,
        `- Tỷ lệ kỷ luật trung bình: ${avgDiscipline}%`,
        `- Nhiệm vụ hoàn thành: ${totalDone}/${totalPlanned}`,
        `- Tổng thời gian tập trung (Focus): ${totalFocus} phút`,
        `- Tổng chi tiêu 7 ngày: ${formatCurrency(last7Expense)}`,
        `- Giấc ngủ trung bình: ${avgSleep} giờ/đêm`,
        '',
        'Hãy trả lời ngắn gọn, sắc bén theo đúng 3 mục:',
        '1) 3 điểm làm tốt nhất tuần này.',
        '2) 2 lỗ hổng lớn nhất về kỷ luật/tài chính/năng lượng cần vá ngay.',
        '3) Kế hoạch hành động 3–5 đầu việc thực tế cho tuần tới kèm khối ```json-tasks ... ``` ở cuối để tôi đẩy 1 chạm vào Lịch.',
      ].join('\n');

      const res = await sendAiPrompt({
        prompt,
        modelId: 'gemini-2.5-flash',
        useWebSearch: false,
      });
      setReport({
        markdown: res.reply_markdown,
        tasks: res.proposed_tasks,
        citations: res.citations,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không phân tích được tổng kết tuần.');
    } finally {
      setBusy(false);
    }
  };

  const handlePush = async (items: ProposedTaskItem[], asToday: boolean): Promise<boolean> => {
    if (!user || !isOnline) return false;
    setErrorMsg(null);
    setBusy(true);
    try {
      const count = await pushProposedTasksToSchedule(user.id, items, asToday ? todayKey : null);
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      pushToast(`Đã đưa ${count} đầu việc tuần mới vào ${asToday ? 'Hôm nay' : 'Backlog'}.`, 'success', true);
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không đẩy được đầu việc vào Lịch.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="glass-panel rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <BrainCircuit className="h-4 w-4 text-violet-600 dark:text-violet-300" aria-hidden="true" />
            <span>Cố vấn &amp; Tổng kết Tuần AI (7 ngày gần nhất)</span>
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Gemini đọc dữ liệu kỷ luật, giờ Focus, chi tiêu và giấc ngủ 7 ngày qua để chỉ ra lỗ hổng và đề xuất lịch tuần mới.
          </p>
        </div>

        <button
          type="button"
          disabled={busy || !isOnline}
          onClick={() => void handleAnalyzeWeek()}
          className="theme-accent-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold shadow-sm transition active:scale-95 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{busy ? 'Gemini đang phân tích...' : 'Phân tích tuần bằng AI'}</span>
        </button>
      </div>

      {!isOnline && (
        <p className="mt-2.5 text-[11px] text-amber-700 dark:text-amber-300">
          Cần kết nối Internet để chạy Cố vấn Tuần AI.
        </p>
      )}

      {errorMsg && (
        <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      {report && (
        <div className="animate-fade-up mt-4 rounded-xl border border-violet-300/45 bg-white/70 p-4 text-xs leading-relaxed text-slate-800 dark:border-violet-500/30 dark:bg-slate-950/60 dark:text-slate-200">
          <p className="whitespace-pre-wrap">{report.markdown}</p>
          <ProposedTasksCard
            key={`${report.markdown.length}-${report.markdown.slice(0, 48)}`}
            tasks={report.tasks}
            citations={report.citations}
            busy={busy || !isOnline}
            onPushToday={(items) => handlePush(items, true)}
            onPushBacklog={(items) => handlePush(items, false)}
          />
        </div>
      )}
    </section>
  );
}
