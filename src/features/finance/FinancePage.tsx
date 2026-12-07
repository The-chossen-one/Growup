import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Wallet } from 'lucide-react';
import type { WalletType } from '../../lib/domainTypes';
import { formatCurrency, summarizeCashflow } from '../../lib/finance';
import { supabase } from '../../lib/supabase';
import { formatMonthKey } from '../../lib/timezone';
import { useAuth } from '../auth/AuthContext';
import { BudgetPanel } from './BudgetPanel';
import { FinanceQuickAdd } from './FinanceQuickAdd';
import { TransactionHistoryTable } from './TransactionHistoryTable';
import {
  createTransaction,
  createWallet,
  deleteTransaction,
  listBudgetsForMonth,
  listCategories,
  listTransactionsForMonth,
  listWallets,
  seedDefaultCategories,
  upsertBudget,
  type CreateTransactionInput,
} from './financeService';

export function FinancePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [monthKey, setMonthKey] = useState(() => formatMonthKey(new Date()));
  const [walletName, setWalletName] = useState('');
  const [walletType, setWalletType] = useState<WalletType>('bank');
  const [walletInitBal, setWalletInitBal] = useState('0');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const walletsQuery = useQuery({
    queryKey: ['finance', 'wallets', user?.id],
    queryFn: () => (user ? listWallets(user.id) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const categoriesQuery = useQuery({
    queryKey: ['finance', 'categories', user?.id],
    queryFn: () => (user ? listCategories(user.id) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const txQuery = useQuery({
    queryKey: ['finance', 'transactions', user?.id, monthKey],
    queryFn: () => (user ? listTransactionsForMonth(user.id, monthKey) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const budgetsQuery = useQuery({
    queryKey: ['finance', 'budgets', user?.id, monthKey],
    queryFn: () => (user ? listBudgetsForMonth(user.id, monthKey) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  useEffect(() => {
    if (!supabase || !user) return;
    const client = supabase;
    const suffix =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : String(Date.now());
    const channel = client
      .channel(`realtime-finance-${user.id}-${suffix}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transactions', filter: `user_id=eq.${user.id}` },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['finance'] });
        },
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [queryClient, user]);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['finance'] });
  };

  const handleAddWallet = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await createWallet(user.id, walletName, walletType, Number(walletInitBal));
      if (!categoriesQuery.data?.length) {
        await seedDefaultCategories(user.id);
      }
      setWalletName('');
      setWalletInitBal('0');
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không tạo được ví.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddTx = async (input: CreateTransactionInput) => {
    if (!user) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await createTransaction(user.id, input);
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không lưu được giao dịch.');
    } finally {
      setBusy(false);
    }
  };

  const wallets = walletsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const transactions = txQuery.data ?? [];
  const totalBalance = wallets.reduce((sum, w) => sum + w.balance, 0);
  const cashflow = summarizeCashflow(transactions);
  const walletNameMap = new Map(wallets.map((w) => [w.id, w.name]));
  const catNameMap = new Map(categories.map((c) => [c.id, c.name]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="fin-month" className="text-xs font-medium text-slate-600 dark:text-slate-400">
            Kỳ báo cáo:
          </label>
          <input
            id="fin-month"
            type="month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="num-tabular rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        {!categories.length && user && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void seedDefaultCategories(user.id).then(refresh)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Tạo bộ hạng mục mẫu
          </button>
        )}
      </div>

      {errorMsg && (
        <p role="alert" className="rounded-lg bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Tổng số dư các ví</p>
          <p className="num-tabular mt-1 text-lg font-semibold">{formatCurrency(totalBalance)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Tổng thu ({monthKey})</p>
          <p className="num-tabular mt-1 text-lg font-semibold text-emerald-700 dark:text-emerald-400">
            +{formatCurrency(cashflow.totalIncome)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Tổng chi ({monthKey})</p>
          <p className="num-tabular mt-1 text-lg font-semibold text-rose-700 dark:text-rose-400">
            -{formatCurrency(cashflow.totalExpense)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Dòng tiền ròng</p>
          <p className="num-tabular mt-1 text-lg font-semibold">{formatCurrency(cashflow.netCashflow)}</p>
        </div>
      </div>

      <FinanceQuickAdd wallets={wallets} categories={categories} busy={busy} onAdd={handleAddTx} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Wallet className="h-4 w-4" aria-hidden="true" />
            <span>Ví cá nhân ({wallets.length})</span>
          </h2>
          <ul className="mt-3 space-y-2">
            {wallets.map((w) => (
              <li
                key={w.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
              >
                <span className="font-medium">{w.name}</span>
                <span className="num-tabular font-semibold">{formatCurrency(w.balance)}</span>
              </li>
            ))}
          </ul>

          <form onSubmit={handleAddWallet} className="mt-4 space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <input
              aria-label="Tên ví mới"
              type="text"
              required
              value={walletName}
              onChange={(e) => setWalletName(e.target.value)}
              placeholder="Tên ví mới (VD: Tiền mặt, Techcombank)"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex gap-2">
              <select
                aria-label="Loại ví"
                value={walletType}
                onChange={(e) => setWalletType(e.target.value as WalletType)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="bank">Ngân hàng</option>
                <option value="cash">Tiền mặt</option>
                <option value="ewallet">Ví điện tử</option>
              </select>
              <input
                aria-label="Số dư ban đầu"
                type="number"
                value={walletInitBal}
                onChange={(e) => setWalletInitBal(e.target.value)}
                placeholder="Số dư đầu"
                className="num-tabular flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg border border-slate-300 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Thêm ví mới
            </button>
          </form>
        </section>

        <div className="lg:col-span-2">
          <BudgetPanel
            monthKey={monthKey}
            categories={categories}
            budgets={budgetsQuery.data ?? []}
            transactions={transactions}
            busy={busy}
            onSaveBudget={async (catId, lim) => {
              if (!user) return;
              await upsertBudget(user.id, catId, monthKey, lim);
              await refresh();
            }}
          />
        </div>
      </div>

      <TransactionHistoryTable
        monthKey={monthKey}
        transactions={transactions}
        walletNameMap={walletNameMap}
        catNameMap={catNameMap}
        onDelete={(id) => void deleteTransaction(id).then(refresh)}
      />
    </div>
  );
}
