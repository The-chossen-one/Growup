import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CheckSquare, Command, Search, StickyNote, Target, Wallet, X, Zap } from 'lucide-react';
import { useAuth } from '../features/auth/AuthContext';
import { createTransaction, listWallets } from '../features/finance/financeService';
import { createNote } from '../features/notes/noteService';
import { createTask } from '../features/schedule/taskService';
import type { GoalRecord, NoteRecord, TransactionRecord, WalletRecord } from '../lib/domainTypes';
import { formatCurrency, stripTransferTag } from '../lib/finance';
import { formatMaskedCurrency } from '../lib/privacyLock';
import { usePrivacy } from './PrivacyContext';
import {
  parseQuickCaptureCommand,
  searchGlobalItems,
  type GlobalSearchItem,
} from '../lib/quickCapture';
import type { TaskRecord } from '../lib/types';
import { useTodayKey } from '../lib/useTodayKey';

export const OPEN_QUICK_CAPTURE_EVENT = 'novalife-open-quick-capture';

export function triggerQuickCaptureModal(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_QUICK_CAPTURE_EVENT));
  }
}

export function QuickCaptureModal() {
  const { user } = useAuth();
  const { hideAmounts } = usePrivacy();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const todayKey = useTodayKey();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'capture' | 'search'>('capture');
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
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (open) {
      setErrorMsg(null);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
    return () => {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open]);

  const parsed = mode === 'capture' ? parseQuickCaptureCommand(raw) : null;

  const searchResults = useMemo(() => {
    if (!open || mode !== 'search' || !raw.trim()) return [];
    const pool: GlobalSearchItem[] = [];
    for (const q of queryClient.getQueryCache().getAll()) {
      const key0 = q.queryKey[0];
      const data = q.state.data;
      if (!Array.isArray(data)) continue;

      if (key0 === 'tasks') {
        for (const t of data as TaskRecord[]) {
          if (!t?.id || !t?.title) continue;
          pool.push({
            id: t.id,
            kind: 'task',
            title: t.title,
            subtitle: `${t.scheduled_date ?? 'Backlog'} • P${t.priority} • ${t.status === 'done' ? 'Hoàn thành' : 'Chưa xong'}`,
            path: '/schedule',
          });
        }
      } else if (key0 === 'finance' && q.queryKey[1] === 'transactions') {
        for (const tx of data as TransactionRecord[]) {
          if (!tx?.id) continue;
          pool.push({
            id: tx.id,
            kind: 'transaction',
            title: stripTransferTag(tx.note || '') || (tx.kind === 'income' ? 'Thu nhập' : 'Chi tiêu'),
            subtitle: `${tx.kind === 'income' ? '+' : '-'}${formatMaskedCurrency(tx.amount, hideAmounts)} • ${String(tx.occurred_at).slice(0, 10)}`,
            path: '/finance',
          });
        }
      } else if (key0 === 'notes') {
        for (const n of data as NoteRecord[]) {
          if (!n?.id || !n?.title) continue;
          pool.push({
            id: n.id,
            kind: 'note',
            title: n.title,
            subtitle: (n.content ?? '').slice(0, 70) || 'Ghi chú cá nhân',
            path: '/',
          });
        }
      } else if (key0 === 'goals') {
        for (const g of data as GoalRecord[]) {
          if (!g?.id || !g?.title) continue;
          pool.push({
            id: g.id,
            kind: 'goal',
            title: g.title,
            subtitle: `Mục tiêu • ${g.target_date ?? 'Không hạn'} • ${g.status}`,
            path: '/',
          });
        }
      }
    }
    return searchGlobalItems(raw, pool, 12);
  }, [open, mode, raw, queryClient, hideAmounts]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (mode === 'search') {
      if (searchResults.length > 0) {
        setOpen(false);
        navigate(searchResults[0].path);
      }
      return;
    }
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
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 pb-2.5 dark:border-slate-800">
          <div className="inline-flex rounded-xl border border-stone-200 p-0.5 text-xs dark:border-slate-700">
            <button
              type="button"
              onClick={() => setMode('capture')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition ${
                mode === 'capture'
                  ? 'theme-accent-btn'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Command className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ghi nhanh</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('search')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition ${
                mode === 'search'
                  ? 'theme-accent-btn'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tìm kiếm toàn hệ thống</span>
            </button>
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
              placeholder={
                mode === 'search'
                  ? 'Tìm nhiệm vụ, giao dịch, ghi chú, mục tiêu...'
                  : 'VD: v: Ôn bài 45p p1 20:00  |  c: 45k ăn trưa  |  n: Ý tưởng #hoc'
              }
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-amber-400"
            />
            {mode === 'capture' && (
              <button
                type="submit"
                disabled={busy || !parsed}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-amber-400 dark:text-slate-950"
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busy ? 'Đang lưu...' : 'Lưu'}</span>
              </button>
            )}
          </div>

          {mode === 'search' && (
            <div className="max-h-64 space-y-1.5 overflow-y-auto">
              {!raw.trim() ? (
                <p className="text-xs text-slate-500">
                  Nhập từ khóa để tìm nhanh Nhiệm vụ, Giao dịch, Ghi chú và Mục tiêu (chạy tức thì kể cả khi Offline).
                </p>
              ) : searchResults.length === 0 ? (
                <p className="text-xs text-slate-500">Không tìm thấy kết quả phù hợp trong dữ liệu đã nạp.</p>
              ) : (
                searchResults.map((item) => (
                  <button
                    key={`${item.kind}-${item.id}`}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      navigate(item.path);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/70 px-3 py-2 text-left text-xs transition hover:border-amber-400 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {item.kind === 'task' ? (
                        <CheckSquare className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                      ) : item.kind === 'transaction' ? (
                        <Wallet className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                      ) : item.kind === 'goal' ? (
                        <Target className="h-3.5 w-3.5 shrink-0 text-violet-500" aria-hidden="true" />
                      ) : (
                        <StickyNote className="h-3.5 w-3.5 shrink-0 text-sky-500" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-slate-100">{item.title}</p>
                        <p className="truncate text-[11px] text-slate-500">{item.subtitle}</p>
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}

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
            {[
              { code: 'v:', label: 'Việc mới', template: 'v: ' },
              { code: 'c:', label: 'Chi tiêu', template: 'c: ' },
              { code: 'thu:', label: 'Thu nhập', template: 'thu: ' },
              { code: 'n:', label: 'Ghi chú', template: 'n: ' },
            ].map((chip) => (
              <button
                key={chip.code}
                type="button"
                onClick={() => {
                  setMode('capture');
                  setRaw(chip.template);
                  window.setTimeout(() => inputRef.current?.focus(), 20);
                }}
                className="rounded-lg border border-stone-200 px-2 py-1 hover:bg-stone-100 dark:border-slate-800 dark:hover:bg-slate-800"
              >
                <code>{chip.code}</code> {chip.label}
              </button>
            ))}
          </div>
        </form>
      </div>
    </div>
  );
}
