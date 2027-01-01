import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Check, Pencil, Plus, Wallet, X } from 'lucide-react';
import { useOnlineStatus } from '../../components/OfflineStatusBar';
import { usePrivacy } from '../../components/PrivacyContext';
import { pushToast } from '../../components/ToastHost';
import type { TransactionRecord, WalletRecord, WalletType } from '../../lib/domainTypes';
import {
  WALLET_TYPE_LABELS,
  formatAmountInput,
  formatCurrency,
  parseAmountInput,
  summarizeCashflow,
} from '../../lib/finance';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { supabase } from '../../lib/supabase';
import { formatMonthKey } from '../../lib/timezone';
import { useAuth } from '../auth/AuthContext';
import { BankSyncPanel } from './BankSyncPanel';
import { BudgetPanel } from './BudgetPanel';
import { FinanceChartsPanel } from './FinanceChartsPanel';
import { FinanceExtrasPanel } from './FinanceExtrasPanel';
import { FinanceQuickAdd } from './FinanceQuickAdd';
import { ImpulseCoolingVaultPanel } from './ImpulseCoolingVaultPanel';
import { MultiMonthFinancePanel } from './MultiMonthFinancePanel';
import { TransactionHistoryTable } from './TransactionHistoryTable';
import { WalletTransferModal } from './WalletTransferModal';
import {
  createTransaction,
  createWallet,
  deleteTransaction,
  listBudgetsForMonth,
  listCategories,
  listTransactionsForMonth,
  listWallets,
  seedDefaultCategories,
  transferBetweenWallets,
  updateTransaction,
  updateWallet,
  upsertBudget,
  type CreateTransactionInput,
  type TransferWalletsInput,
  type UpdateTransactionInput,
} from './financeService';

export function FinancePage() {
  const { user } = useAuth();
  const isOnline = useOnlineStatus();
  const { hideAmounts } = usePrivacy();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [monthKey, setMonthKey] = useState(() => formatMonthKey(new Date()));
  const [walletName, setWalletName] = useState('');
  const [walletType, setWalletType] = useState<WalletType>('bank');
  const [walletInitBal, setWalletInitBal] = useState('');
  const [walletBalFocused, setWalletBalFocused] = useState(false);
  const [showWalletForm, setShowWalletForm] = useState(false);
  const [showTransferForm, setShowTransferForm] = useState(false);
  const [editingWalletId, setEditingWalletId] = useState<string | null>(null);
  const [editWalletName, setEditWalletName] = useState('');
  const [editWalletType, setEditWalletType] = useState<WalletType>('bank');
  const [editWalletBal, setEditWalletBal] = useState('');
  const [editBalFocused, setEditBalFocused] = useState(false);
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
    if (!supabase || !user || !isOnline) return;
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
  }, [isOnline, queryClient, user]);

  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['finance'] }),
      queryClient.invalidateQueries({ queryKey: ['review'] }),
    ]);
  }, [queryClient]);

  const runBusy = useCallback(
    async (
      action: () => Promise<void>,
      fallback: string,
      successToast?: string,
    ): Promise<boolean> => {
      setErrorMsg(null);
      setBusy(true);
      try {
        await action();
        await refresh();
        if (successToast) pushToast(successToast, 'success', true);
        return true;
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : fallback);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  const handleAddWallet = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;
    const ok = await runBusy(async () => {
      await createWallet(user.id, walletName, walletType, parseAmountInput(walletInitBal));
      if (!categoriesQuery.data?.length) await seedDefaultCategories(user.id);
    }, 'Không tạo được ví.', 'Đã tạo ví mới thành công.');
    if (ok) {
      setWalletName('');
      setWalletInitBal('');
      setShowWalletForm(false);
    }
  };

  const startEditWallet = (w: WalletRecord) => {
    setEditingWalletId(w.id);
    setEditWalletName(w.name);
    setEditWalletType(w.wallet_type);
    setEditWalletBal(String(Math.max(0, Math.round(w.balance))));
    setEditBalFocused(false);
  };

  const handleSaveWalletEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingWalletId) return;
    const ok = await runBusy(
      () =>
        updateWallet(
          editingWalletId,
          editWalletName,
          parseAmountInput(editWalletBal),
          user?.id,
          editWalletType,
        ),
      'Không cập nhật được số dư ví.',
      'Đã cập nhật thông tin ví.',
    );
    if (ok) {
      setEditingWalletId(null);
      setEditBalFocused(false);
    }
  };

  const handleRequestCreateWalletType = useCallback((nextType: WalletType) => {
    setWalletType(nextType);
    setShowWalletForm(true);
    document.getElementById('wallet-panel-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  const handleAddTx = useCallback(
    (input: CreateTransactionInput) =>
      user
        ? runBusy(
            () => createTransaction(user.id, input),
            'Không lưu được giao dịch.',
            input.kind === 'income' ? 'Đã ghi nhận khoản thu mới.' : 'Đã ghi nhận khoản chi mới.',
          )
        : Promise.resolve(false),
    [runBusy, user],
  );

  const handleSaveBudget = useCallback(
    (catId: string, lim: number) =>
      user
        ? runBusy(
            () => upsertBudget(user.id, catId, monthKey, lim),
            'Không lưu được hạn mức ngân sách.',
            'Đã cập nhật hạn mức chi tiêu.',
          )
        : Promise.resolve(false),
    [monthKey, runBusy, user],
  );

  const handleUpdateTx = useCallback(
    (tx: TransactionRecord, patch: UpdateTransactionInput) =>
      runBusy(
        () => updateTransaction(tx.id, tx, patch, user?.id),
        'Không cập nhật được giao dịch.',
        'Đã cập nhật giao dịch.',
      ),
    [runBusy, user?.id],
  );

  const handleTransferWallets = useCallback(
    (input: TransferWalletsInput) =>
      user
        ? runBusy(
            () => transferBetweenWallets(user.id, input),
            'Không chuyển được tiền giữa các ví.',
            `Đã chuyển ${formatCurrency(input.amount)} từ ${input.fromWalletName} sang ${input.toWalletName}.`,
          )
        : Promise.resolve(false),
    [runBusy, user],
  );

  const handleDeleteTx = useCallback(
    (id: string, tx?: TransactionRecord) => {
      void runBusy(
        () => deleteTransaction(id, user?.id, tx),
        'Không xóa được giao dịch.',
        'Đã xóa giao dịch.',
      );
    },
    [runBusy, user?.id],
  );

  const handleSeedCats = () =>
    user ? runBusy(() => seedDefaultCategories(user.id), 'Không khởi tạo được hạng mục mẫu.') : Promise.resolve(false);

  const wallets = useMemo(() => walletsQuery.data ?? [], [walletsQuery.data]);
  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const transactions = useMemo(() => txQuery.data ?? [], [txQuery.data]);
  const budgets = useMemo(() => budgetsQuery.data ?? [], [budgetsQuery.data]);
  const totalBalance = useMemo(() => wallets.reduce((sum, w) => sum + w.balance, 0), [wallets]);
  const cashflow = useMemo(() => summarizeCashflow(transactions), [transactions]);
  const walletNameMap = useMemo(() => new Map(wallets.map((w) => [w.id, w.name])), [wallets]);
  const catNameMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const loadError =
    walletsQuery.error || categoriesQuery.error || txQuery.error || budgetsQuery.error;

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
            onChange={(e) => {
              if (e.target.value) setMonthKey(e.target.value);
            }}
            className="num-tabular rounded-xl border border-stone-300 bg-white/80 px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900/80"
          />
        </div>
        {!categories.length && user && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSeedCats()}
            className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Tạo bộ hạng mục mẫu
          </button>
        )}
      </div>

      {(errorMsg || loadError) && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          <span>
            {errorMsg || (loadError instanceof Error ? loadError.message : 'Không tải được dữ liệu tài chính.')}
          </span>
          {loadError && (
            <button
              type="button"
              onClick={() => void refresh()}
              className="rounded-lg border border-rose-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-rose-100 dark:border-rose-800 dark:hover:bg-rose-900/40"
            >
              Thử lại
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-4">
        <div className="glass-panel motion-card rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] text-slate-500 sm:text-xs">Tổng số dư ví</p>
          <p className="num-tabular mt-1 truncate text-base font-semibold sm:text-lg">{formatMaskedCurrency(totalBalance, hideAmounts)}</p>
        </div>
        <div className="glass-panel motion-card rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] text-slate-500 sm:text-xs">Tổng thu ({monthKey})</p>
          <p className="num-tabular mt-1 truncate text-base font-semibold text-emerald-700 sm:text-lg dark:text-emerald-400">
            +{formatMaskedCurrency(cashflow.totalIncome, hideAmounts)}
          </p>
        </div>
        <div className="glass-panel motion-card rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] text-slate-500 sm:text-xs">Tổng chi ({monthKey})</p>
          <p className="num-tabular mt-1 truncate text-base font-semibold text-rose-700 sm:text-lg dark:text-rose-400">
            -{formatMaskedCurrency(cashflow.totalExpense, hideAmounts)}
          </p>
        </div>
        <div className="glass-panel motion-card rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] text-slate-500 sm:text-xs">Dòng tiền ròng</p>
          <p className="num-tabular mt-1 truncate text-base font-semibold sm:text-lg">{formatMaskedCurrency(cashflow.netCashflow, hideAmounts)}</p>
        </div>
      </div>

      <FinanceQuickAdd
        wallets={wallets}
        categories={categories}
        busy={busy}
        autoFocusAmount={searchParams.get('action') === 'quick-expense'}
        consumeSharedReceipt={searchParams.get('action') === 'shared-receipt'}
        onConsumedSharedReceipt={() => {
          const next = new URLSearchParams(searchParams);
          next.delete('action');
          setSearchParams(next, { replace: true });
        }}
        onAdd={handleAddTx}
        onRequestCreateWalletType={handleRequestCreateWalletType}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section id="wallet-panel-section" className="glass-panel rounded-2xl p-5 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Wallet className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
              <span>Ví cá nhân ({wallets.length})</span>
            </h2>
            <div className="flex items-center gap-1.5">
              {wallets.length >= 2 && (
                <button
                  type="button"
                  onClick={() => setShowTransferForm((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-800 hover:bg-sky-500/20 dark:border-sky-700 dark:text-sky-200"
                >
                  <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                  <span>Chuyển ví</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowWalletForm((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                <span>{showWalletForm ? 'Thu gọn' : 'Thêm ví'}</span>
              </button>
            </div>
          </div>

          {showTransferForm && wallets.length >= 2 && (
            <WalletTransferModal
              wallets={wallets}
              busy={busy}
              onTransfer={handleTransferWallets}
              onClose={() => setShowTransferForm(false)}
            />
          )}

          {!wallets.length ? (
            <p className="mt-3 text-xs text-slate-500">Chưa có ví nào. Hãy tạo ví đầu tiên bên dưới.</p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {wallets.map((w) => {
                const isEditing = editingWalletId === w.id;
                const parsedEditBal = parseAmountInput(editWalletBal);
                const walletAccent =
                  w.wallet_type === 'cash'
                    ? 'border-l-amber-500'
                    : w.wallet_type === 'ewallet'
                      ? 'border-l-sky-500'
                      : 'border-l-emerald-500';
                return (
                  <li
                    key={w.id}
                    className={`motion-card rounded-xl border border-l-4 border-stone-200/80 bg-white/60 px-3.5 py-3 text-xs dark:border-slate-800 dark:bg-slate-950/50 ${walletAccent}`}
                  >
                    {isEditing ? (
                      <form onSubmit={handleSaveWalletEdit} className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            aria-label="Sửa tên ví"
                            type="text"
                            required
                            value={editWalletName}
                            onChange={(e) => setEditWalletName(e.target.value)}
                            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
                          />
                          <select
                            aria-label="Sửa loại ví"
                            value={editWalletType}
                            onChange={(e) => setEditWalletType(e.target.value as WalletType)}
                            className="w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
                          >
                            <option value="bank">Ngân hàng</option>
                            <option value="cash">Tiền mặt</option>
                            <option value="ewallet">Ví điện tử</option>
                          </select>
                        </div>
                        <div className="relative">
                          <input
                            aria-label="Sửa số dư ví"
                            type="text"
                            inputMode="numeric"
                            autoComplete="off"
                            value={
                              editBalFocused
                                ? editWalletBal
                                : editWalletBal
                                  ? formatAmountInput(parsedEditBal)
                                  : '0'
                            }
                            onFocus={() => {
                              setEditBalFocused(true);
                              setEditWalletBal(String(parsedEditBal));
                            }}
                            onBlur={() => setEditBalFocused(false)}
                            onChange={(e) => setEditWalletBal(e.target.value.replace(/\D/g, ''))}
                            placeholder="Nhập số dư mới (VD: 650821)"
                            className="num-tabular w-full rounded-lg border border-amber-500/60 bg-white py-1.5 pr-7 pl-2.5 text-xs font-semibold dark:border-amber-400/50 dark:bg-slate-950"
                          />
                          <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[11px] text-slate-400">
                            đ
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="num-tabular text-[11px] text-amber-700 dark:text-amber-300">
                            = {formatCurrency(parsedEditBal)}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="submit"
                              disabled={busy}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                              <span>Lưu</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingWalletId(null)}
                              aria-label="Hủy sửa ví"
                              className="rounded-lg border border-stone-300 p-1 text-slate-500 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </form>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate font-medium">{w.name}</span>
                          <span className="shrink-0 rounded-md border border-stone-200/80 bg-stone-100/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {WALLET_TYPE_LABELS[w.wallet_type]}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="num-tabular font-semibold">{formatMaskedCurrency(w.balance, hideAmounts)}</span>
                          <button
                            type="button"
                            onClick={() => startEditWallet(w)}
                            aria-label={`Sửa số dư ví ${w.name}`}
                            title="Sửa tên và số dư ví"
                            className="rounded-lg p-1 text-slate-400 transition hover:bg-stone-200/70 hover:text-amber-700 dark:hover:bg-slate-800 dark:hover:text-amber-300"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {(showWalletForm || !wallets.length) && (
            <form onSubmit={handleAddWallet} className="mt-4 space-y-2.5 border-t border-stone-200/80 pt-3.5 dark:border-slate-800">
              <input
                aria-label="Tên ví mới"
                type="text"
                required
                value={walletName}
                onChange={(e) => setWalletName(e.target.value)}
                placeholder="Tên ví (VD: Tiền mặt, Techcombank)"
                className="w-full min-w-0 rounded-xl border border-stone-300 bg-white/85 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950/85"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Loại ví"
                  value={walletType}
                  onChange={(e) => setWalletType(e.target.value as WalletType)}
                  className="w-full min-w-0 rounded-xl border border-stone-300 bg-white/85 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950/85"
                >
                  <option value="bank">Ngân hàng</option>
                  <option value="cash">Tiền mặt</option>
                  <option value="ewallet">Ví điện tử</option>
                </select>
                <div className="relative min-w-0">
                  <input
                    aria-label="Số dư ban đầu"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={
                      walletBalFocused
                        ? walletInitBal
                        : walletInitBal
                          ? formatAmountInput(parseAmountInput(walletInitBal))
                          : ''
                    }
                    onFocus={() => {
                      setWalletBalFocused(true);
                      const n = parseAmountInput(walletInitBal);
                      setWalletInitBal(n > 0 ? String(n) : '');
                    }}
                    onBlur={() => setWalletBalFocused(false)}
                    onChange={(e) => setWalletInitBal(e.target.value.replace(/\D/g, ''))}
                    placeholder="Số dư đầu"
                    className="num-tabular w-full min-w-0 rounded-xl border border-stone-300 bg-white/85 py-2 pr-7 pl-2.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950/85"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[11px] text-slate-400">
                    đ
                  </span>
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
              >
                Lưu ví mới
              </button>
            </form>
          )}
        </section>

        <div className="lg:col-span-7">
          <BudgetPanel
            monthKey={monthKey}
            categories={categories}
            budgets={budgets}
            transactions={transactions}
            busy={busy}
            onSaveBudget={handleSaveBudget}
          />
        </div>
      </div>

      {user && (
        <FinanceExtrasPanel
          key={user.id}
          userId={user.id}
          wallets={wallets}
          busy={busy}
          hideAmounts={hideAmounts}
          onAddTransaction={handleAddTx}
        />
      )}

      {user && (
        <ImpulseCoolingVaultPanel
          key={`imp-${user.id}`}
          userId={user.id}
          monthKey={monthKey}
          budgets={budgets}
          transactions={transactions}
          wallets={wallets}
          categories={categories}
          hideAmounts={hideAmounts}
          busy={busy}
          onAddTransaction={handleAddTx}
        />
      )}

      {user && (
        <BankSyncPanel
          userId={user.id}
          wallets={wallets}
          categories={categories}
          transactions={transactions}
          busy={busy}
          hideAmounts={hideAmounts}
          onAddTransaction={handleAddTx}
        />
      )}

      <FinanceChartsPanel
        monthKey={monthKey}
        transactions={transactions}
        walletNameMap={walletNameMap}
        catNameMap={catNameMap}
      />

      {user && (
        <MultiMonthFinancePanel
          userId={user.id}
          monthKey={monthKey}
          wallets={wallets}
          categories={categories}
          walletNameMap={walletNameMap}
          catNameMap={catNameMap}
        />
      )}

      <TransactionHistoryTable
        monthKey={monthKey}
        transactions={transactions}
        wallets={wallets}
        categories={categories}
        walletNameMap={walletNameMap}
        catNameMap={catNameMap}
        onUpdate={handleUpdateTx}
        onDelete={handleDeleteTx}
      />
    </div>
  );
}
