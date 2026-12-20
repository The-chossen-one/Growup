import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Cloud, HandCoins, PiggyBank, Plus, Repeat, Trash2 } from 'lucide-react';
import { useOnlineStatus } from '../../components/OfflineStatusBar';
import { isCloudSyncDirty, pullCloudSyncBlob, pushCloudSyncBlob } from '../../lib/cloudSyncStore';
import { formatDateDmy } from '../../lib/calendar';
import type { WalletRecord } from '../../lib/domainTypes';
import { formatCurrency, parseAmountInput } from '../../lib/finance';
import {
  computeJarPace, loadDebts, loadSavingsJars, saveDebts, saveSavingsJars, summarizeDebts,
  type DebtDirection, type DebtEntry, type SavingsJar,
} from '../../lib/financeExtras';
import {
  loadFixedExpenseTemplates, saveFixedExpenseTemplates, type FixedExpenseTemplate,
} from '../../lib/productivityUtils';
import { shiftDateKey } from '../../lib/schedule';
import { useTodayKey } from '../../lib/useTodayKey';
import type { CreateTransactionInput } from './financeService';

type ExtrasTab = 'debts' | 'jars' | 'fixed';

interface FinanceExtrasPanelProps {
  userId: string;
  wallets: WalletRecord[];
  busy: boolean;
  hideAmounts: boolean;
  onAddTransaction: (input: CreateTransactionInput) => Promise<boolean>;
}

export function FinanceExtrasPanel({
  userId, wallets, busy, hideAmounts, onAddTransaction,
}: FinanceExtrasPanelProps) {
  const todayKey = useTodayKey();
  const isOnline = useOnlineStatus();
  const [tab, setTab] = useState<ExtrasTab>('debts');
  const [debts, setDebts] = useState<DebtEntry[]>(() => loadDebts(userId));
  const [jars, setJars] = useState<SavingsJar[]>(() => loadSavingsJars(userId));
  const [fixedBills, setFixedBills] = useState<FixedExpenseTemplate[]>(() =>
    loadFixedExpenseTemplates(userId),
  );
  const [walletId, setWalletId] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const [person, setPerson] = useState('');
  const [direction, setDirection] = useState<DebtDirection>('lent');
  const [debtAmount, setDebtAmount] = useState('');
  const [debtDue, setDebtDue] = useState(() => shiftDateKey(todayKey, 7));

  const [jarName, setJarName] = useState('');
  const [jarTarget, setJarTarget] = useState('');
  const [jarDate, setJarDate] = useState(() => shiftDateKey(todayKey, 90));
  const [jarAddMap, setJarAddMap] = useState<Record<string, string>>({});

  const [billName, setBillName] = useState('');
  const [billKind, setBillKind] = useState<'expense' | 'income'>('expense');
  const [billAmount, setBillAmount] = useState('');
  const [billDueDay, setBillDueDay] = useState('5');
  const [confirmApplyBills, setConfirmApplyBills] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);

  useEffect(() => {
    if (!isOnline) {
      setCloudSynced(false);
      return;
    }
    let active = true;
    void Promise.all([
      pullCloudSyncBlob<DebtEntry[]>(userId, 'finance-debts'),
      pullCloudSyncBlob<SavingsJar[]>(userId, 'finance-jars'),
      pullCloudSyncBlob<FixedExpenseTemplate[]>(userId, 'finance-fixed-bills'),
    ]).then(([remoteDebts, remoteJars, remoteBills]) => {
      if (!active) return;
      if (isCloudSyncDirty(userId, 'finance-debts')) {
        void pushCloudSyncBlob(userId, 'finance-debts', loadDebts(userId));
      } else if (remoteDebts && Array.isArray(remoteDebts.data) && remoteDebts.data.length > 0) {
        setDebts(remoteDebts.data);
        saveDebts(userId, remoteDebts.data);
      } else if (loadDebts(userId).length > 0) {
        void pushCloudSyncBlob(userId, 'finance-debts', loadDebts(userId));
      }

      if (isCloudSyncDirty(userId, 'finance-jars')) {
        void pushCloudSyncBlob(userId, 'finance-jars', loadSavingsJars(userId));
      } else if (remoteJars && Array.isArray(remoteJars.data) && remoteJars.data.length > 0) {
        setJars(remoteJars.data);
        saveSavingsJars(userId, remoteJars.data);
      } else if (loadSavingsJars(userId).length > 0) {
        void pushCloudSyncBlob(userId, 'finance-jars', loadSavingsJars(userId));
      }

      if (isCloudSyncDirty(userId, 'finance-fixed-bills')) {
        void pushCloudSyncBlob(userId, 'finance-fixed-bills', loadFixedExpenseTemplates(userId));
      } else if (remoteBills && Array.isArray(remoteBills.data) && remoteBills.data.length > 0) {
        setFixedBills(remoteBills.data);
        saveFixedExpenseTemplates(userId, remoteBills.data);
      } else if (loadFixedExpenseTemplates(userId).length > 0) {
        void pushCloudSyncBlob(userId, 'finance-fixed-bills', loadFixedExpenseTemplates(userId));
      }
      setCloudSynced(true);
    });
    return () => {
      active = false;
    };
  }, [isOnline, userId]);

  const activeWalletId = walletId || wallets[0]?.id || '';
  const fmt = (val: number) => (hideAmounts ? '*** đ' : formatCurrency(val));
  const debtSum = summarizeDebts(debts);

  const persistDebts = (next: DebtEntry[]) => {
    setDebts(next);
    saveDebts(userId, next);
    void pushCloudSyncBlob(userId, 'finance-debts', next);
  };
  const persistJars = (next: SavingsJar[]) => {
    setJars(next);
    saveSavingsJars(userId, next);
    void pushCloudSyncBlob(userId, 'finance-jars', next);
  };
  const persistBills = (next: FixedExpenseTemplate[]) => {
    setFixedBills(next);
    saveFixedExpenseTemplates(userId, next);
    void pushCloudSyncBlob(userId, 'finance-fixed-bills', next);
  };

  const handleAddDebt = (e: FormEvent) => {
    e.preventDefault();
    const amount = parseAmountInput(debtAmount);
    if (!person.trim() || amount <= 0) return;
    persistDebts([
      { id: `debt-${Date.now()}`, person: person.trim(), direction, amount, dueDate: debtDue, note: '', settled: false, createdAt: new Date().toISOString() },
      ...debts,
    ]);
    setPerson('');
    setDebtAmount('');
  };

  const handleSettleDebt = async (item: DebtEntry) => {
    if (!activeWalletId) { setNotice('Vui lòng tạo ít nhất 1 ví trước khi tất toán.'); return; }
    const ok = await onAddTransaction({
      wallet_id: activeWalletId,
      category_id: null,
      kind: item.direction === 'lent' ? 'income' : 'expense',
      amount: item.amount,
      note: `${item.direction === 'lent' ? 'Thu hồi nợ' : 'Trả nợ'}: ${item.person}`,
    });
    if (ok) {
      persistDebts(debts.map((d) => (d.id === item.id ? { ...d, settled: true } : d)));
      setNotice(`Đã tất toán khoản với ${item.person} và cập nhật số dư ví.`);
    }
  };

  const handleAddJar = (e: FormEvent) => {
    e.preventDefault();
    const targetAmount = parseAmountInput(jarTarget);
    if (!jarName.trim() || targetAmount <= 0) return;
    persistJars([
      ...jars,
      { id: `jar-${Date.now()}`, name: jarName.trim(), targetAmount, savedAmount: 0, targetDate: jarDate },
    ]);
    setJarName('');
    setJarTarget('');
  };

  const handleTopUpJar = async (jar: SavingsJar) => {
    const addVal = parseAmountInput(jarAddMap[jar.id] ?? '');
    if (addVal <= 0) return;
    if (!activeWalletId) {
      setNotice('Vui lòng tạo ít nhất 1 ví trước khi nạp vào hũ tiết kiệm.');
      return;
    }
    const ok = await onAddTransaction({
      wallet_id: activeWalletId,
      category_id: null,
      kind: 'expense',
      amount: addVal,
      note: `Tích lũy vào hũ: ${jar.name}`,
    });
    if (!ok) return;
    persistJars(jars.map((j) => (j.id === jar.id ? { ...j, savedAmount: j.savedAmount + addVal } : j)));
    setJarAddMap((prev) => ({ ...prev, [jar.id]: '' }));
    setNotice(`Đã nạp ${fmt(addVal)} vào hũ "${jar.name}" và trừ từ ví.`);
  };

  const handleAddBill = (e: FormEvent) => {
    e.preventDefault();
    const amount = parseAmountInput(billAmount);
    if (!billName.trim() || amount <= 0) return;
    const dueNum = Number(billDueDay);
    const dueDay = Number.isFinite(dueNum) && dueNum >= 1 && dueNum <= 31 ? Math.round(dueNum) : undefined;
    persistBills([
      ...fixedBills,
      { id: `fix-${Date.now()}`, name: billName.trim(), kind: billKind, amount, note: 'Khoản cố định tháng', dueDay },
    ]);
    setBillName('');
    setBillAmount('');
  };

  const handleApplyAllBills = async () => {
    if (!activeWalletId || !fixedBills.length) { setNotice('Cần có ít nhất 1 ví và 1 khoản cố định.'); return; }
    if (!confirmApplyBills) {
      setConfirmApplyBills(true);
      return;
    }
    setConfirmApplyBills(false);
    const currentMonthKey = todayKey.slice(0, 7);
    let count = 0;
    const paidIds = new Set<string>();
    for (const bill of fixedBills) {
      const ok = await onAddTransaction({
        wallet_id: activeWalletId,
        category_id: null,
        kind: bill.kind,
        amount: bill.amount,
        note: `${bill.name} (${bill.note})`,
      });
      if (ok) {
        count += 1;
        paidIds.add(bill.id);
      }
    }
    if (paidIds.size > 0) {
      persistBills(
        fixedBills.map((b) => (paidIds.has(b.id) ? { ...b, lastPaidMonth: currentMonthKey } : b)),
      );
    }
    setNotice(`Đã ghi nhận ${count} khoản cố định vào ví.`);
  };

  return (
    <section className="glass-panel rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap rounded-xl border border-stone-200 p-0.5 dark:border-slate-700">
          {[
            { key: 'debts', label: 'Vay / Cho vay', icon: HandCoins },
            { key: 'jars', label: 'Hũ Tiết kiệm', icon: PiggyBank },
            { key: 'fixed', label: 'Chi cố định tháng', icon: Repeat },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.key} type="button" onClick={() => { setTab(item.key as ExtrasTab); setNotice(null); }} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${tab === item.key ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
        {cloudSynced && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
            <Cloud className="h-3 w-3" aria-hidden="true" />
            <span>Đồng bộ đám mây</span>
          </span>
        )}

        {wallets.length > 0 && (
          <select aria-label="Ví liên kết tiện ích tài chính" value={activeWalletId} onChange={(e) => setWalletId(e.target.value)} className="rounded-xl border border-stone-300 bg-white/85 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
            {wallets.map((w) => <option key={w.id} value={w.id}>Ví: {w.name}</option>)}
          </select>
        )}
      </div>

      {notice && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{notice}</p>}

      {tab === 'debts' && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="rounded-lg bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-700 dark:text-emerald-300">Đang cho vay: {fmt(debtSum.totalLent)}</span>
            <span className="rounded-lg bg-rose-500/10 px-2.5 py-1 font-semibold text-rose-700 dark:text-rose-300">Đang vay: {fmt(debtSum.totalBorrowed)}</span>
          </div>
          <form onSubmit={handleAddDebt} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <select aria-label="Loại khoản nợ" value={direction} onChange={(e) => setDirection(e.target.value as DebtDirection)} className="rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950">
              <option value="lent">Cho vay</option>
              <option value="borrowed">Đi vay</option>
            </select>
            <input aria-label="Tên người vay hoặc cho vay" type="text" required value={person} onChange={(e) => setPerson(e.target.value)} placeholder="Tên người..." className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-950" />
            <input aria-label="Số tiền vay" type="text" inputMode="numeric" required value={debtAmount} onChange={(e) => setDebtAmount(e.target.value.replace(/\D/g, ''))} placeholder="Số tiền (VND)" className="num-tabular rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-950" />
            <input aria-label="Hạn trả" type="date" value={debtDue} onChange={(e) => setDebtDue(e.target.value)} className="num-tabular rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950" />
            <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white sm:col-span-2 dark:bg-amber-400 dark:text-slate-950">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /><span>Ghi sổ</span>
            </button>
          </form>
          <ul className="space-y-2">
            {debts.filter((d) => !d.settled).map((d) => {
              const overdue = d.dueDate && d.dueDate < todayKey;
              return (
                <li key={d.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${overdue ? 'border-rose-400/60 bg-rose-50/60 dark:border-rose-500/40 dark:bg-rose-950/30' : 'border-stone-200/80 bg-white/60 dark:border-slate-800 dark:bg-slate-950/50'}`}>
                  <div>
                    <span className={`mr-2 rounded px-1.5 py-0.5 text-[10px] font-bold ${d.direction === 'lent' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'}`}>
                      {d.direction === 'lent' ? 'Cho vay' : 'Đi vay'}
                    </span>
                    <strong className="text-slate-900 dark:text-slate-100">{d.person}</strong>
                    <span className="num-tabular ml-2 font-semibold">{fmt(d.amount)}</span>
                    {d.dueDate && <span className="ml-2 text-[11px] text-slate-500">Hạn: {formatDateDmy(d.dueDate)} {overdue ? '(Quá hạn)' : ''}</span>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" disabled={busy} onClick={() => void handleSettleDebt(d)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" /><span>Đã tất toán</span>
                    </button>
                    <button type="button" aria-label="Xóa khoản nợ" onClick={() => persistDebts(debts.filter((x) => x.id !== d.id))} className="rounded p-1 text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {tab === 'jars' && (
        <div className="mt-4 space-y-3">
          <form onSubmit={handleAddJar} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input aria-label="Tên hũ tiết kiệm" type="text" required value={jarName} onChange={(e) => setJarName(e.target.value)} placeholder="Tên hũ (VD: Quỹ khẩn cấp, Mua laptop)" className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs sm:col-span-5 dark:border-slate-700 dark:bg-slate-950" />
            <input aria-label="Mục tiêu tiết kiệm" type="text" inputMode="numeric" required value={jarTarget} onChange={(e) => setJarTarget(e.target.value.replace(/\D/g, ''))} placeholder="Số tiền mục tiêu" className="num-tabular rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-950" />
            <input aria-label="Ngày đạt mục tiêu" type="date" value={jarDate} onChange={(e) => setJarDate(e.target.value)} className="num-tabular rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950" />
            <button type="submit" className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white sm:col-span-2 dark:bg-amber-400 dark:text-slate-950">Tạo hũ</button>
          </form>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {jars.map((jar) => {
              const pace = computeJarPace(jar, todayKey);
              return (
                <div key={jar.id} className="rounded-xl border border-stone-200/80 bg-white/60 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{jar.name}</p>
                      <p className="num-tabular text-[11px] text-slate-500">{fmt(jar.savedAmount)} / {fmt(jar.targetAmount)} ({pace.progressPct}%)</p>
                    </div>
                    <button type="button" aria-label={`Xóa hũ ${jar.name}`} onClick={() => persistJars(jars.filter((x) => x.id !== jar.id))} className="text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-slate-800">
                    <div style={{ width: `${pace.progressPct}%` }} className="h-full rounded-full bg-emerald-500 md:transition-[width]" />
                  </div>
                  <p className="num-tabular mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                    {pace.remainingAmount === 0 ? 'Đã hoàn thành mục tiêu tiết kiệm.' : `Cần để dành ${fmt(pace.dailyRequired)}/ngày (~${fmt(pace.weeklyRequired)}/tuần) trong ${pace.daysLeft} ngày.`}
                  </p>
                  <div className="mt-2 flex gap-1.5">
                    <input aria-label={`Nạp tiền vào ${jar.name}`} type="text" inputMode="numeric" value={jarAddMap[jar.id] ?? ''} onChange={(e) => setJarAddMap((prev) => ({ ...prev, [jar.id]: e.target.value.replace(/\D/g, '') }))} placeholder="Số tiền nạp..." className="num-tabular flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950" />
                    <button type="button" disabled={busy} onClick={() => void handleTopUpJar(jar)} className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-amber-400 dark:text-slate-950">+ Nạp</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'fixed' && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">Lưu các khoản thu/chi lặp lại hằng tháng và ghi nhận toàn bộ bằng 1 chạm.</p>
            <div className="flex items-center gap-1.5">
              {confirmApplyBills && (
                <button
                  type="button"
                  onClick={() => setConfirmApplyBills(false)}
                  className="rounded-xl border border-stone-300 px-2.5 py-1.5 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  Hủy
                </button>
              )}
              <button
                type="button"
                disabled={busy || !fixedBills.length}
                onClick={() => void handleApplyAllBills()}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-40 ${
                  confirmApplyBills
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                }`}
              >
                {confirmApplyBills
                  ? `Xác nhận ghi ${fixedBills.length} khoản?`
                  : `Ghi nhận cả ${fixedBills.length} khoản tháng này`}
              </button>
            </div>
          </div>
          <form onSubmit={handleAddBill} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <select aria-label="Loại khoản cố định" value={billKind} onChange={(e) => setBillKind(e.target.value as 'expense' | 'income')} className="rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950">
              <option value="expense">Chi cố định</option>
              <option value="income">Thu cố định</option>
            </select>
            <input aria-label="Tên khoản cố định" type="text" required value={billName} onChange={(e) => setBillName(e.target.value)} placeholder="VD: Tiền phòng, Gym, Lương..." className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs sm:col-span-4 dark:border-slate-700 dark:bg-slate-950" />
            <input aria-label="Số tiền khoản cố định" type="text" inputMode="numeric" required value={billAmount} onChange={(e) => setBillAmount(e.target.value.replace(/\D/g, ''))} placeholder="Số tiền (VND)" className="num-tabular rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950" />
            <input aria-label="Ngày đến hạn trong tháng" type="number" min={1} max={31} value={billDueDay} onChange={(e) => setBillDueDay(e.target.value)} placeholder="Ngày (1-31)" title="Ngày đến hạn hằng tháng để hiện nhắc tự động" className="num-tabular rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950" />
            <button type="submit" className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white sm:col-span-2 dark:bg-amber-400 dark:text-slate-950">Thêm mẫu</button>
          </form>
          <ul className="space-y-1.5">
            {fixedBills.map((bill) => (
              <li key={bill.id} className="flex items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/60 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                <div className="min-w-0">
                  <span>
                    <strong className={bill.kind === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>{bill.kind === 'income' ? '+' : '-'}</strong>{' '}
                    {bill.name}
                  </span>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                    {bill.dueDay && <span>Hạn ngày {bill.dueDay} hằng tháng</span>}
                    {bill.lastPaidMonth === todayKey.slice(0, 7) && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.2 font-medium text-emerald-700 dark:text-emerald-300">
                        Đã ghi tháng này
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="num-tabular font-semibold">{fmt(bill.amount)}</span>
                  <button type="button" aria-label={`Xóa mẫu ${bill.name}`} onClick={() => persistBills(fixedBills.filter((x) => x.id !== bill.id))} className="text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
