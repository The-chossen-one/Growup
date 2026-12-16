import { useState, type FormEvent } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import type { WalletRecord } from '../../lib/domainTypes';
import { WALLET_TYPE_LABELS, formatAmountInput, parseAmountInput } from '../../lib/finance';
import type { TransferWalletsInput } from './financeService';

interface WalletTransferModalProps {
  wallets: WalletRecord[];
  busy: boolean;
  onTransfer: (input: TransferWalletsInput) => Promise<boolean>;
  onClose: () => void;
}

export function WalletTransferModal({
  wallets,
  busy,
  onTransfer,
  onClose,
}: WalletTransferModalProps) {
  const [fromId, setFromId] = useState(wallets[0]?.id ?? '');
  const [toId, setToId] = useState(wallets[1]?.id ?? wallets[0]?.id ?? '');
  const [amountText, setAmountText] = useState('');
  const [focused, setFocused] = useState(false);
  const [note, setNote] = useState('');

  const numericAmount = parseAmountInput(amountText);
  const fromWallet = wallets.find((w) => w.id === fromId) ?? null;
  const toWallet = wallets.find((w) => w.id === toId) ?? null;
  const sameWallet = Boolean(fromId && fromId === toId);

  const handleSwap = () => {
    setFromId(toId);
    setToId(fromId);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!fromWallet || !toWallet || sameWallet || numericAmount <= 0) return;
    const ok = await onTransfer({
      fromWalletId: fromWallet.id,
      toWalletId: toWallet.id,
      fromWalletName: fromWallet.name,
      toWalletName: toWallet.name,
      amount: numericAmount,
      note,
    });
    if (ok) {
      setAmountText('');
      setNote('');
      onClose();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="animate-fade-up mt-3 space-y-2.5 rounded-xl border border-sky-400/45 bg-sky-500/8 p-3.5 text-xs dark:border-sky-400/30 dark:bg-sky-950/30"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-semibold text-sky-900 dark:text-sky-200">
          <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Chuyển tiền nội bộ giữa các ví</span>
        </p>
        <button
          type="button"
          aria-label="Đóng khung chuyển ví"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 hover:bg-white/60 hover:text-slate-700 dark:hover:bg-slate-800"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      <p className="text-[11px] text-slate-600 dark:text-slate-300">
        Tự động trừ ví nguồn, cộng ví đích và <strong>không tính nhầm vào tổng thu/chi tháng</strong>.
      </p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-11 sm:items-end">
        <div className="sm:col-span-5">
          <label htmlFor="tr-from" className="mb-1 block text-[11px] font-medium text-slate-500">
            Từ ví nguồn
          </label>
          <select
            id="tr-from"
            value={fromId}
            onChange={(e) => setFromId(e.target.value)}
            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({WALLET_TYPE_LABELS[w.wallet_type]})
              </option>
            ))}
          </select>
        </div>

        <div className="flex justify-center sm:col-span-1">
          <button
            type="button"
            onClick={handleSwap}
            title="Đảo chiều ví nguồn và ví đích"
            aria-label="Đảo chiều hai ví"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-300 bg-white text-slate-600 hover:bg-stone-100 active:scale-95 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="sm:col-span-5">
          <label htmlFor="tr-to" className="mb-1 block text-[11px] font-medium text-slate-500">
            Sang ví đích
          </label>
          <select
            id="tr-to"
            value={toId}
            onChange={(e) => setToId(e.target.value)}
            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({WALLET_TYPE_LABELS[w.wallet_type]})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="relative">
          <input
            aria-label="Số tiền chuyển"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            required
            value={focused ? amountText : amountText ? formatAmountInput(numericAmount) : ''}
            onFocus={() => {
              setFocused(true);
              setAmountText(numericAmount > 0 ? String(numericAmount) : '');
            }}
            onBlur={() => setFocused(false)}
            onChange={(e) => setAmountText(e.target.value.replace(/\D/g, ''))}
            placeholder="Số tiền chuyển (VD: 500000)"
            className="num-tabular w-full rounded-lg border border-stone-300 bg-white py-2 pr-7 pl-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
          />
          <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[11px] text-slate-400">
            đ
          </span>
        </div>

        <input
          aria-label="Ghi chú chuyển ví"
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ghi chú (VD: Rút tiền mặt, nạp MoMo)"
          className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
        />
      </div>

      {sameWallet && (
        <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
          Vui lòng chọn 2 ví khác nhau để chuyển tiền.
        </p>
      )}

      <button
        type="submit"
        disabled={busy || sameWallet || numericAmount <= 0 || wallets.length < 2}
        className="w-full rounded-xl bg-sky-600 py-2 text-xs font-semibold text-white transition hover:bg-sky-700 active:scale-[0.99] disabled:opacity-50"
      >
        Xác nhận chuyển {numericAmount > 0 ? `${formatAmountInput(numericAmount)} đ` : ''}
      </button>
    </form>
  );
}
