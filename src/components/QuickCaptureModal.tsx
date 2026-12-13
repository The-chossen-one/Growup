import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckSquare, Command, StickyNote, Wallet, X, Zap } from 'lucide-react';
import { useAuth } from '../features/auth/AuthContext';
import { createTransaction, listWallets } from '../features/finance/financeService';
import { createNote } from '../features/notes/noteService';
import { createTask } from '../features/schedule/taskService';
import type { WalletRecord } from '../lib/domainTypes';
import { formatCurrency } from '../lib/finance';
import { parseQuickCaptureCommand } from '../lib/quickCapture';
import { useTodayKey } from '../lib/useTodayKey';

export const OPEN_QUICK_CAPTURE_EVENT = 'kychu-open-quick-capture';

export function triggerQuickCaptureModal(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_QUICK_CAPTURE_EVENT));
  }
}

export function QuickCaptureModal() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const todayKey = useTodayKey();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    const onCustomOpen = () => setOpen(true);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(OPEN_QUICK_CAPTURE_EVENT, onCustomOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(OPEN_QUICK_CAPTURE_EVENT, onCustomOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setErrorMsg(null);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const parsed = parseQuickCaptureCommand(raw);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !parsed) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusy(true);

    try {
      if (parsed.kind === 'task') {
        await createTask(user.id, {
          title: parsed.title,
          category: parsed.category,
          priority: parsed.priority,
          estimated_minutes: parsed.estimatedMinutes,
          scheduled_date: todayKey,
          start_time_hm: parsed.startTimeHm,
        });
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
        setFeedback(`Đã thêm nhiệm vụ P${parsed.priority}: ${parsed.title}`);
      } else if (parsed.kind === 'expense' || parsed.kind === 'income') {
        let wallets = queryClient.getQueryData<WalletRecord[]>(['finance', 'wallets', user.id]);
        if (!wallets?.length) {
          wallets = await listWallets(user.id).catch(() => []);
        }
        const defaultWallet = wallets[0];
        if (!defaultWallet) {
          throw new Error('Bạn chưa có ví nào. Hãy tạo 1 ví ở mục Chi tiêu cá nhân trước.');
        }
        await createTransaction(user.id, {
          wallet_id: defaultWallet.id,
          category_id: null,
          kind: parsed.kind,
          amount: parsed.amount,
          note: parsed.note,
        });
        await queryClient.invalidateQueries({ queryKey: ['finance'] });
        setFeedback(
          `Đã ghi ${parsed.kind === 'expense' ? 'chi' : 'thu'} ${formatCurrency(parsed.amount)} (${defaultWallet.name}).`,
        );
      } else if (parsed.kind === 'note') {
        await createNote(user.id, parsed.title, parsed.content, 'note', parsed.rawTags);
        await queryClient.invalidateQueries({ queryKey: ['notes'] });
        setFeedback(`Đã lưu ghi chú nhanh: ${parsed.title}`);
      }
      setRaw('');
      window.setTimeout(() => {
        setFeedback(null);
        setOpen(false);
      }, 650);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thực hiện được lệnh nhanh.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:items-start sm:pt-20"
      onClick={() => setOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Thanh lệnh nhanh Ctrl+K"
        onClick={(e) => e.stopPropagation()}
        className="glass-panel animate-fade-up w-full max-w-xl rounded-2xl border border-stone-200/90 p-4 shadow-2xl dark:border-slate-700"
      >
        <div className="flex items-center justify-between gap-2 border-b border-stone-200/80 pb-2.5 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Command className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
            <span>Ghi nhận nhanh 3 giây (Ctrl + K)</span>
          </div>
          <button
            type="button"
            aria-label="Đóng thanh lệnh nhanh"
            onClick={() => setOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-stone-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <div className="flex gap-2">
            <input
              ref={inputRef}
              type="text"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              placeholder="VD: v: Ôn bài 45p p1 20:00  |  c: 45k ăn trưa  |  n: Ý tưởng #hoc"
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-amber-400"
            />
            <button
              type="submit"
              disabled={busy || !parsed}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-amber-400 dark:text-slate-950"
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busy ? 'Đang lưu...' : 'Lưu'}</span>
            </button>
          </div>

          {parsed && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
              {parsed.kind === 'task' ? (
                <>
                  <CheckSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Nhiệm vụ hôm nay <strong>P{parsed.priority}</strong>: {parsed.title} ({parsed.estimatedMinutes} phút
                    {parsed.startTimeHm ? `, lúc ${parsed.startTimeHm}` : ''})
                  </span>
                </>
              ) : parsed.kind === 'note' ? (
                <>
                  <StickyNote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Ghi chú nhanh: <strong>{parsed.title}</strong>
                    {parsed.rawTags ? ` (#${parsed.rawTags})` : ''}
                  </span>
                </>
              ) : (
                <>
                  <Wallet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {parsed.kind === 'expense' ? 'Chi tiêu' : 'Thu nhập'}:{' '}
                    <strong className="num-tabular">{formatCurrency(parsed.amount)}</strong> — {parsed.note}
                  </span>
                </>
              )}
            </div>
          )}

          {errorMsg && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
              {errorMsg}
            </p>
          )}
          {feedback && (
            <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              {feedback}
            </p>
          )}

          <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <button type="button" onClick={() => setRaw('v: Tập trung học 45p p1 ')} className="rounded-lg border border-stone-200 px-2 py-1 hover:bg-stone-100 dark:border-slate-800 dark:hover:bg-slate-800">
              <code>v:</code> Việc mới
            </button>
            <button type="button" onClick={() => setRaw('c: 50k ')} className="rounded-lg border border-stone-200 px-2 py-1 hover:bg-stone-100 dark:border-slate-800 dark:hover:bg-slate-800">
              <code>c:</code> Chi tiêu
            </button>
            <button type="button" onClick={() => setRaw('thu: 500k ')} className="rounded-lg border border-stone-200 px-2 py-1 hover:bg-stone-100 dark:border-slate-800 dark:hover:bg-slate-800">
              <code>thu:</code> Thu nhập
            </button>
            <button type="button" onClick={() => setRaw('n: ')} className="rounded-lg border border-stone-200 px-2 py-1 hover:bg-stone-100 dark:border-slate-800 dark:hover:bg-slate-800">
              <code>n:</code> Ghi chú
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
