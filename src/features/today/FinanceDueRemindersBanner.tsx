import { useEffect, useMemo, useState } from 'react';
import { Bell, CheckCircle2, HandCoins, Repeat } from 'lucide-react';
import { pushToast } from '../../components/ToastHost';
import { pushCloudSyncBlob } from '../../lib/cloudSyncStore';
import type { WalletRecord } from '../../lib/domainTypes';
import { loadDebts, saveDebts, type DebtEntry } from '../../lib/financeExtras';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import {
  computeDaysRemaining,
  loadFixedExpenseTemplates,
  saveFixedExpenseTemplates,
  type FixedExpenseTemplate,
} from '../../lib/productivityUtils';
import { createTransaction } from '../finance/financeService';

interface FinanceDueRemindersBannerProps {
  userId: string;
  todayKey: string;
  wallets: WalletRecord[];
  hideAmounts: boolean;
  onSettled: () => Promise<void>;
}

export interface DueFixedBillItem {
  bill: FixedExpenseTemplate;
  dueDateKey: string;
  daysLeft: number;
}

export interface DueDebtItem {
  debt: DebtEntry;
  daysLeft: number;
}

export function findDueFinanceReminders(
  debts: DebtEntry[],
  bills: FixedExpenseTemplate[],
  todayKey: string,
  windowDays: number = 3,
): { dueDebts: DueDebtItem[]; dueBills: DueFixedBillItem[] } {
  const currentMonthKey = todayKey.slice(0, 7);
  const [y, m] = currentMonthKey.split('-').map(Number);
  const daysInMonth = y && m ? new Date(y, m, 0).getDate() : 28;

  const dueDebts: DueDebtItem[] = debts
    .filter((d) => !d.settled && Boolean(d.dueDate))
    .map((debt) => ({ debt, daysLeft: computeDaysRemaining(debt.dueDate, todayKey) }))
    .filter((item) => item.daysLeft <= windowDays)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const dueBills: DueFixedBillItem[] = bills
    .filter((b) => b.lastPaidMonth !== currentMonthKey && typeof b.dueDay === 'number' && b.dueDay >= 1)
    .map((bill) => {
      const clampedDay = Math.min(daysInMonth, Math.max(1, Math.round(bill.dueDay ?? 1)));
      const dueDateKey = `${currentMonthKey}-${String(clampedDay).padStart(2, '0')}`;
      return { bill, dueDateKey, daysLeft: computeDaysRemaining(dueDateKey, todayKey) };
    })
    .filter((item) => item.daysLeft <= windowDays)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  return { dueDebts, dueBills };
}

export function FinanceDueRemindersBanner({
  userId,
  todayKey,
  wallets,
  hideAmounts,
  onSettled,
}: FinanceDueRemindersBannerProps) {
  const [debts, setDebts] = useState<DebtEntry[]>(() => loadDebts(userId));
  const [bills, setBills] = useState<FixedExpenseTemplate[]>(() => loadFixedExpenseTemplates(userId));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    setDebts(loadDebts(userId));
    setBills(loadFixedExpenseTemplates(userId));
  }, [userId, todayKey]);

  const { dueDebts, dueBills } = useMemo(
    () => findDueFinanceReminders(debts, bills, todayKey, 3),
    [debts, bills, todayKey],
  );

  const totalCount = dueDebts.length + dueBills.length;
  if (dismissed || totalCount === 0) return null;

  const defaultWallet = wallets[0];
  const currentMonthKey = todayKey.slice(0, 7);

  const handlePayBill = async (bill: FixedExpenseTemplate) => {
    if (!defaultWallet) {
      pushToast('Hãy tạo ít nhất 1 ví trong mục Chi tiêu trước khi xác nhận thanh toán.', 'error');
      return;
    }
    setBusyId(bill.id);
    try {
      await createTransaction(userId, {
        wallet_id: defaultWallet.id,
        category_id: null,
        kind: bill.kind,
        amount: bill.amount,
        note: `${bill.name} (${bill.note})`,
      });
      const next = bills.map((item) =>
        item.id === bill.id ? { ...item, lastPaidMonth: currentMonthKey } : item,
      );
      setBills(next);
      saveFixedExpenseTemplates(userId, next);
      void pushCloudSyncBlob(userId, 'finance-fixed-bills', next);
      await onSettled();
      pushToast(`Đã ghi nhận "${bill.name}" vào ví ${defaultWallet.name}.`, 'success', true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Không ghi nhận được khoản cố định.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSettleDebt = async (debt: DebtEntry) => {
    if (!defaultWallet) {
      pushToast('Hãy tạo ít nhất 1 ví trong mục Chi tiêu trước khi tất toán.', 'error');
      return;
    }
    setBusyId(debt.id);
    try {
      await createTransaction(userId, {
        wallet_id: defaultWallet.id,
        category_id: null,
        kind: debt.direction === 'lent' ? 'income' : 'expense',
        amount: debt.amount,
        note: debt.direction === 'lent' ? `Thu hồi nợ từ ${debt.person}` : `Trả nợ cho ${debt.person}`,
      });
      const next = debts.map((item) => (item.id === debt.id ? { ...item, settled: true } : item));
      setDebts(next);
      saveDebts(userId, next);
      void pushCloudSyncBlob(userId, 'finance-debts', next);
      await onSettled();
      pushToast(`Đã tất toán khoản với ${debt.person} vào ví ${defaultWallet.name}.`, 'success', true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Không tất toán được khoản vay/nợ.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const formatDueLabel = (daysLeft: number) =>
    daysLeft < 0 ? `Quá hạn ${Math.abs(daysLeft)} ngày` : daysLeft === 0 ? 'Đến hạn hôm nay' : `Còn ${daysLeft} ngày`;

  return (
    <section
      aria-label="Nhắc hạn thanh toán và vay nợ"
      className="glass-panel rounded-2xl border border-amber-400/50 bg-amber-50/40 p-4 dark:border-amber-500/35 dark:bg-amber-950/15"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
          <Bell className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
          <span>Nhắc hạn tài chính ({totalCount} khoản cần xử lý)</span>
        </h2>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="text-[11px] text-slate-500 hover:underline dark:text-slate-400"
        >
          Ẩn tạm
        </button>
      </div>

      <ul className="mt-2.5 space-y-1.5">
        {dueBills.map(({ bill, daysLeft }) => (
          <li
            key={bill.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/80 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Repeat className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                  {bill.name} — <span className="num-tabular">{formatMaskedCurrency(bill.amount, hideAmounts)}</span>
                </p>
                <p className={`text-[10px] font-medium ${daysLeft < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-300'}`}>
                  Khoản cố định • {formatDueLabel(daysLeft)}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void handlePayBill(bill)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
            >
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              <span>{busyId === bill.id ? 'Đang ghi...' : 'Đã thanh toán'}</span>
            </button>
          </li>
        ))}

        {dueDebts.map(({ debt, daysLeft }) => (
          <li
            key={debt.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/80 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60"
          >
            <div className="flex min-w-0 items-center gap-2">
              <HandCoins className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                  {debt.direction === 'lent' ? 'Thu nợ' : 'Trả nợ'} {debt.person} —{' '}
                  <span className="num-tabular">{formatMaskedCurrency(debt.amount, hideAmounts)}</span>
                </p>
                <p className={`text-[10px] font-medium ${daysLeft < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-300'}`}>
                  Hạn {debt.dueDate} • {formatDueLabel(daysLeft)}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void handleSettleDebt(debt)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              <span>{busyId === debt.id ? 'Đang ghi...' : 'Đã tất toán'}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
