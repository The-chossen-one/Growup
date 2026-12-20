import { memo, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Link2, Mic, MicOff, PlusCircle } from 'lucide-react';
import type {
  ExpenseCategoryRecord,
  TransactionKind,
  WalletRecord,
  WalletType,
} from '../../lib/domainTypes';
import {
  WALLET_TYPE_LABELS,
  filterWalletsForCategory,
  formatAmountInput,
  parseAmountInput,
} from '../../lib/finance';
import { formatLocalDateKey } from '../../lib/timezone';
import { parseVietnameseFinanceSpeech } from '../../lib/voiceFinance';
import { scanReceiptWithAi, type CreateTransactionInput } from './financeService';

interface SpeechRecognitionEventLike {
  results: { [index: number]: { [index: number]: { transcript?: string } } };
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const QUICK_AMOUNTS = [
  { label: '30K', value: 30_000 },
  { label: '50K', value: 50_000 },
  { label: '100K', value: 100_000 },
  { label: '200K', value: 200_000 },
  { label: '500K', value: 500_000 },
];

interface FinanceQuickAddProps {
  wallets: WalletRecord[];
  categories: ExpenseCategoryRecord[];
  busy: boolean;
  autoFocusAmount?: boolean;
  consumeSharedReceipt?: boolean;
  onConsumedSharedReceipt?: () => void;
  onAdd: (input: CreateTransactionInput) => Promise<boolean>;
  onRequestCreateWalletType?: (type: WalletType) => void;
}

const SHARED_RECEIPT_CACHE = 'novalife-shared-receipt-v1';
const SHARED_RECEIPT_URL = '/__shared-receipt__';

export const FinanceQuickAdd = memo(function FinanceQuickAdd({
  wallets,
  categories,
  busy,
  autoFocusAmount = false,
  consumeSharedReceipt = false,
  onConsumedSharedReceipt,
  onAdd,
  onRequestCreateWalletType,
}: FinanceQuickAddProps) {
  const amountInputRef = useRef<HTMLInputElement | null>(null);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [kind, setKind] = useState<TransactionKind>('expense');
  const [walletId, setWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [amountText, setAmountText] = useState('');
  const [amountFocused, setAmountFocused] = useState(false);
  const [note, setNote] = useState('');
  const [occurredDate, setOccurredDate] = useState(() => formatLocalDateKey(new Date()));
  const [listening, setListening] = useState(false);
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [assistMsg, setAssistMsg] = useState<string | null>(null);

  useEffect(() => {
    if (autoFocusAmount) {
      window.setTimeout(() => amountInputRef.current?.focus(), 80);
    }
  }, [autoFocusAmount]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop error on unmount
      }
    };
  }, []);

  const handleVoiceToggle = () => {
    setAssistMsg(null);
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setAssistMsg('Trình duyệt chưa hỗ trợ nhận diện giọng nói. Hãy dùng Chrome/Edge trên điện thoại hoặc nhập tay.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'vi-VN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
        if (!transcript) return;
        const parsed = parseVietnameseFinanceSpeech(transcript, categories, wallets);
        setKind(parsed.kind);
        if (parsed.amount > 0) {
          setAmountFocused(false);
          setAmountText(String(parsed.amount));
        }
        if (parsed.categoryId) setCategoryId(parsed.categoryId);
        if (parsed.walletId) setWalletId(parsed.walletId);
        if (parsed.note) setNote(parsed.note);
        setAssistMsg(`Đã nhận diện: "${transcript}"`);
      };
      rec.onerror = () => {
        setListening(false);
        setAssistMsg('Không thu được giọng nói. Kiểm tra quyền micro rồi thử lại.');
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setAssistMsg('Không thể khởi động micro trên thiết bị này.');
    }
  };

  const processReceiptFile = async (file: File) => {
    setAssistMsg(null);
    setScanningReceipt(true);
    try {
      const suggestion = await scanReceiptWithAi(file);
      setKind(suggestion.kind);
      if (suggestion.amount > 0) {
        setAmountFocused(false);
        setAmountText(String(suggestion.amount));
      }
      const autoNote = suggestion.note || (suggestion.products?.join(', ') ?? '');
      if (autoNote) setNote(autoNote);
      if (suggestion.categoryHint) {
        const found = categories.find(
          (c) =>
            c.kind === suggestion.kind &&
            c.name.toLowerCase().includes(suggestion.categoryHint.toLowerCase()),
        );
        if (found) setCategoryId(found.id);
      }
      if (suggestion.products?.length) {
        setAssistMsg(
          `Đã quét hóa đơn — tự động ghi tên sản phẩm: ${suggestion.products.join(', ')}. Kiểm tra lại rồi bấm Lưu giao dịch.`,
        );
      } else if (autoNote) {
        setAssistMsg(`Đã quét hóa đơn — đã ghi: "${autoNote}". Kiểm tra lại rồi bấm Lưu giao dịch.`);
      } else {
        setAssistMsg('Đã quét hóa đơn bằng Gemini AI — kiểm tra lại rồi bấm Lưu giao dịch.');
      }
    } catch (err) {
      setAssistMsg(err instanceof Error ? err.message : 'Không quét được ảnh hóa đơn.');
    } finally {
      setScanningReceipt(false);
    }
  };

  useEffect(() => {
    if (!consumeSharedReceipt || typeof window === 'undefined' || !('caches' in window)) return;
    let active = true;
    void (async () => {
      try {
        const cache = await window.caches.open(SHARED_RECEIPT_CACHE);
        const res = await cache.match(SHARED_RECEIPT_URL);
        if (!res) {
          onConsumedSharedReceipt?.();
          return;
        }
        await cache.delete(SHARED_RECEIPT_URL);
        if (!active) return;
        const blob = await res.blob();
        const rawName = res.headers.get('X-Receipt-Name');
        const safeName = rawName ? decodeURIComponent(rawName) : 'shared-receipt.jpg';
        const file = new File([blob], safeName, { type: blob.type || 'image/jpeg' });
        onConsumedSharedReceipt?.();
        await processReceiptFile(file);
      } catch {
        onConsumedSharedReceipt?.();
      }
    })();
    return () => {
      active = false;
    };
  }, [consumeSharedReceipt]);

  const handleReceiptPick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    await processReceiptFile(file);
  };

  const filteredCategories = categories.filter((c) => c.kind === kind);
  const effectiveCategoryId =
    filteredCategories.some((c) => c.id === categoryId)
      ? categoryId
      : filteredCategories[0]?.id || '';
  const selectedCategory =
    filteredCategories.find((c) => c.id === effectiveCategoryId) ?? null;

  const { allowedTypes, matchingWallets } = filterWalletsForCategory(
    wallets,
    selectedCategory?.name,
  );
  const effectiveWalletId =
    matchingWallets.some((w) => w.id === walletId)
      ? walletId
      : matchingWallets[0]?.id || '';

  const numericAmount = parseAmountInput(amountText);
  const linkedWalletLabel = allowedTypes
    ? allowedTypes.map((t) => WALLET_TYPE_LABELS[t]).join(' / ')
    : null;

  const handleCategoryChange = (nextCategoryId: string) => {
    setCategoryId(nextCategoryId);
    const nextCat = filteredCategories.find((c) => c.id === nextCategoryId);
    const { matchingWallets: nextWallets } = filterWalletsForCategory(wallets, nextCat?.name);
    if (!nextWallets.some((w) => w.id === walletId)) {
      setWalletId(nextWallets[0]?.id ?? '');
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (numericAmount <= 0 || !effectiveWalletId) return;
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const todayKey = formatLocalDateKey(new Date());
    const occurredAt =
      occurredDate && occurredDate !== todayKey
        ? `${occurredDate}T12:00:00+07:00`
        : new Date().toISOString();
    const ok = await onAdd({
      wallet_id: effectiveWalletId,
      category_id: effectiveCategoryId || null,
      kind,
      amount: numericAmount,
      note,
      occurred_at: occurredAt,
    });
    if (ok) {
      setAmountText('');
      setNote('');
      setAssistMsg(null);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="glass-panel rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Ghi nhận Thu / Chi nhanh
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleVoiceToggle}
              title='Nói tiếng Việt, VD: "Ăn trưa 45k tiền mặt"'
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors md:active:scale-95 ${
                listening
                  ? 'animate-pulse border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  : 'border-stone-200 bg-white/70 text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {listening ? <MicOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Mic className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>{listening ? 'Đang nghe...' : 'Giọng nói'}</span>
            </button>
            <input
              ref={receiptInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleReceiptPick(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={scanningReceipt}
              onClick={() => receiptInputRef.current?.click()}
              title="Chụp hoặc chọn ảnh hóa đơn để AI tự điền số tiền và tên sản phẩm"
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-stone-200 bg-white/70 px-2 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-stone-100 disabled:opacity-50 md:active:scale-95 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{scanningReceipt ? 'Đang quét...' : 'Chụp hóa đơn'}</span>
            </button>
          </div>
        </div>
        <div className="inline-flex rounded-xl border border-stone-200 p-0.5 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setKind('expense')}
            className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
              kind === 'expense'
                ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Chi tiêu
          </button>
          <button
            type="button"
            onClick={() => setKind('income')}
            className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
              kind === 'income'
                ? 'bg-emerald-600 text-white dark:bg-emerald-400 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Thu nhập
          </button>
        </div>
      </div>

      {assistMsg && (
        <p role="status" className="mt-2.5 rounded-lg border border-sky-400/40 bg-sky-500/10 px-3 py-1.5 text-[11px] text-sky-900 dark:text-sky-200">
          {assistMsg}
        </p>
      )}

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="md:col-span-3">
          <div className="mb-1 flex items-center justify-between gap-1">
            <label htmlFor="tx-amount" className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Số tiền (VND)
            </label>
            {numericAmount > 0 && (
              <span className="num-tabular text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                = {formatAmountInput(numericAmount)} đ
              </span>
            )}
          </div>
          <div className="relative">
            <input
              ref={amountInputRef}
              id="tx-amount"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              required
              value={amountFocused ? amountText : amountText ? formatAmountInput(numericAmount) : ''}
              onFocus={() => {
                setAmountFocused(true);
                setAmountText(numericAmount > 0 ? String(numericAmount) : '');
              }}
              onBlur={() => setAmountFocused(false)}
              onChange={(e) => setAmountText(e.target.value.replace(/\D/g, ''))}
              placeholder="50000"
              className="num-tabular w-full rounded-xl border border-stone-300 bg-white/85 py-2 pr-8 pl-3 text-sm font-semibold outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/85"
            />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs font-semibold text-slate-400">
              đ
            </span>
          </div>
        </div>

        <div className="md:col-span-3">
          <div className="mb-1 flex items-center justify-between gap-1">
            <label htmlFor="tx-wallet" className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Ví
            </label>
            {linkedWalletLabel && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                <Link2 className="h-3 w-3" aria-hidden="true" />
                <span>{linkedWalletLabel}</span>
              </span>
            )}
          </div>
          <select
            id="tx-wallet"
            value={effectiveWalletId}
            onChange={(e) => setWalletId(e.target.value)}
            className="w-full rounded-xl border border-stone-300 bg-white/80 px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950/80"
          >
            {!wallets.length ? (
              <option value="">Tạo ví trước</option>
            ) : !matchingWallets.length ? (
              <option value="">Chưa có ví {linkedWalletLabel}</option>
            ) : (
              matchingWallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({WALLET_TYPE_LABELS[w.wallet_type]})
                </option>
              ))
            )}
          </select>
          {allowedTypes && !matchingWallets.length && onRequestCreateWalletType && (
            <button
              type="button"
              onClick={() => onRequestCreateWalletType(allowedTypes[0])}
              className="mt-1 text-[11px] font-semibold text-amber-700 underline hover:text-amber-800 dark:text-amber-300"
            >
              + Tạo nhanh ví loại {WALLET_TYPE_LABELS[allowedTypes[0]]}
            </button>
          )}
        </div>

        <div className="md:col-span-3">
          <label htmlFor="tx-cat" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Hạng mục
          </label>
          <select
            id="tx-cat"
            value={effectiveCategoryId}
            onChange={(e) => handleCategoryChange(e.target.value)}
            className="w-full rounded-xl border border-stone-300 bg-white/80 px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950/80"
          >
            {!filteredCategories.length ? (
              <option value="">Chưa có hạng mục</option>
            ) : (
              filteredCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="tx-note" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Tên sản phẩm / Ghi chú
          </label>
          <input
            id="tx-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Tên sản phẩm, cơm trưa, mua sách..."
            className="w-full rounded-xl border border-stone-300 bg-white/80 px-3 py-2 text-sm outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/80"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <span>Ngày:</span>
            <input
              aria-label="Ngày giao dịch"
              type="date"
              value={occurredDate}
              onChange={(e) => {
                if (e.target.value) setOccurredDate(e.target.value);
              }}
              className="num-tabular rounded-lg border border-stone-200 bg-white/80 px-2 py-1 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950/80 dark:text-slate-200"
            />
          </label>
          <span className="text-[11px] text-slate-500">Mốc nhanh:</span>
          {QUICK_AMOUNTS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => {
                setAmountFocused(false);
                setAmountText(String(item.value));
              }}
              className="num-tabular min-h-[34px] rounded-lg border border-stone-200 bg-stone-50/70 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-stone-300 hover:bg-stone-100 md:active:scale-95 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="submit"
          disabled={busy || !effectiveWalletId || numericAmount <= 0}
          className="theme-accent-btn inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm transition-colors disabled:opacity-50 sm:w-auto md:active:scale-95"
        >
          <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Lưu giao dịch</span>
        </button>
      </div>
    </form>
  );
});
