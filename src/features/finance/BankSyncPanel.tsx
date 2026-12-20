import { memo, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle, Check, ChevronDown, ChevronRight, Copy, FileSpreadsheet,
  KeyRound, Link2, MessageSquareText, Power, RefreshCw, ShieldCheck, Smartphone, Trash2, Upload,
} from 'lucide-react';
import { AndroidBankAutoSyncTab } from './AndroidBankAutoSyncTab';
import { useOnlineStatus } from '../../components/OfflineStatusBar';
import {
  computeBalanceReconciliation, filterDuplicateMovements,
  parseBankStatementCsv, parseVietnameseBankNotifications, type ParsedBankMovement,
} from '../../lib/bankStatementParser';
import type { ExpenseCategoryRecord, TransactionRecord, WalletRecord } from '../../lib/domainTypes';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { appendSecurityAuditLog } from '../../lib/securityVault';
import type { CreateTransactionInput } from './financeService';
import {
  createBankSyncLink, deleteBankSyncLink, getBankWebhookEndpointUrl,
  listBankSyncLinks, listRecentBankSyncEvents, rotateBankSyncSecret, toggleBankSyncLink,
  type BankSyncEventRecord, type BankSyncLinkRecord, type BankSyncProvider,
} from './bankSyncService';

type SyncTab = 'android' | 'sms' | 'csv' | 'webhook';

interface BankSyncPanelProps {
  userId: string;
  wallets: WalletRecord[];
  categories: ExpenseCategoryRecord[];
  transactions: TransactionRecord[];
  busy: boolean;
  hideAmounts: boolean;
  onAddTransaction: (input: CreateTransactionInput) => Promise<boolean>;
}

export const BankSyncPanel = memo(function BankSyncPanel({
  userId, wallets, categories, transactions, busy, hideAmounts, onAddTransaction,
}: BankSyncPanelProps) {
  const isOnline = useOnlineStatus();
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<SyncTab>('sms');
  const [targetWalletId, setTargetWalletId] = useState('');
  const [smsText, setSmsText] = useState('');
  const [csvMovements, setCsvMovements] = useState<ParsedBankMovement[]>([]);
  const [csvFilename, setCsvFilename] = useState('');
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [links, setLinks] = useState<BankSyncLinkRecord[]>([]);
  const [events, setEvents] = useState<BankSyncEventRecord[]>([]);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [whProvider, setWhProvider] = useState<BankSyncProvider>('sepay');
  const [whInstitution, setWhInstitution] = useState('Vietcombank');
  const [whLast4, setWhLast4] = useState('');
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeWalletId = targetWalletId || wallets.find((w) => w.wallet_type !== 'cash')?.id || wallets[0]?.id || '';
  const activeWallet = wallets.find((w) => w.id === activeWalletId) ?? null;
  const walletNameMap = useMemo(() => new Map(wallets.map((w) => [w.id, w.name])), [wallets]);
  const webhookUrl = getBankWebhookEndpointUrl();

  const loadWebhookData = async () => {
    if (!isOnline || !userId) return;
    try {
      const [res, evs] = await Promise.all([listBankSyncLinks(userId), listRecentBankSyncEvents(userId, 10)]);
      setLinks(res.links);
      setSchemaMissing(res.schemaMissing);
      setEvents(evs);
    } catch { /* non-blocking */ }
  };

  useEffect(() => {
    if (open && tab === 'webhook' && isOnline) void loadWebhookData();
  }, [open, tab, isOnline, userId]);

  const smsParsed = useMemo(
    () => (smsText.trim() ? filterDuplicateMovements(parseVietnameseBankNotifications(smsText, categories), transactions) : { unique: [] as ParsedBankMovement[], duplicateCount: 0 }),
    [smsText, categories, transactions],
  );
  const csvFiltered = useMemo(() => filterDuplicateMovements(csvMovements, transactions), [csvMovements, transactions]);
  const activePreview = tab === 'sms' ? smsParsed : csvFiltered;
  const latestReportedBal = useMemo(() => {
    let latest: ParsedBankMovement | null = null;
    for (const m of activePreview.unique) {
      if (m.reportedBalance === null) continue;
      if (!latest || m.occurredAt.localeCompare(latest.occurredAt) >= 0) {
        latest = m;
      }
    }
    return latest?.reportedBalance ?? null;
  }, [activePreview.unique]);
  const reconciliation = useMemo(() => {
    if (!activeWallet || latestReportedBal === null) return null;
    const projected = activePreview.unique.reduce((b, m) => b + (m.kind === 'income' ? m.amount : -m.amount), activeWallet.balance);
    return computeBalanceReconciliation(projected, latestReportedBal);
  }, [activePreview.unique, activeWallet, latestReportedBal]);

  const handleImportMovements = async (items: ParsedBankMovement[]) => {
    if (!activeWalletId || !items.length) return;
    setImporting(true);
    setErrorMsg(null);
    setNotice(null);
    let okCount = 0;
    try {
      for (const mv of items) {
        const ok = await onAddTransaction({
          wallet_id: activeWalletId, category_id: mv.categoryId, kind: mv.kind, amount: mv.amount, note: mv.note, occurred_at: mv.occurredAt,
        });
        if (ok) okCount += 1;
      }
      if (okCount > 0) {
        appendSecurityAuditLog(userId, 'bank_sync_import', `Nhập chỉ đọc ${okCount} biến động vào ví ${activeWallet?.name ?? ''}.`);
        setNotice(`Đã ghi nhận ${okCount} biến động mới vào ví ${activeWallet?.name ?? ''}.`);
        if (tab === 'sms') setSmsText('');
        else { setCsvMovements([]); setCsvFilename(''); }
      }
    } finally { setImporting(false); }
  };

  const handleCsvUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    if (file.size > 4 * 1024 * 1024) { setErrorMsg('Tệp sao kê vượt quá 4 MB.'); return; }
    const parsed = parseBankStatementCsv(await file.text(), categories, activeWallet?.name ?? 'Sao kê');
    setCsvMovements(parsed);
    setCsvFilename(file.name);
    if (!parsed.length) setErrorMsg('Không nhận diện được cột giao dịch hợp lệ trong tệp CSV này.');
  };

  const handleCreateWebhook = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeWalletId) return;
    setErrorMsg(null);
    setNotice(null);
    setImporting(true);
    try {
      const { link, plainSecret } = await createBankSyncLink(userId, activeWalletId, whProvider, whInstitution, whLast4);
      setLinks((prev) => [link, ...prev]);
      setRevealedSecret(plainSecret);
      setWhLast4('');
      setNotice('Đã tạo cổng Webhook chỉ đọc. Hãy sao chép khóa bí mật bên dưới (chỉ hiển thị duy nhất 1 lần).');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không tạo được liên kết Webhook.');
    } finally { setImporting(false); }
  };

  const copyValue = async (key: string, value: string) => {
    try {
      if (!navigator.clipboard) throw new Error('no-clipboard');
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setErrorMsg('Trình duyệt chặn sao chép tự động — hãy chọn và copy thủ công.');
    }
  };

  const handleToggleWebhook = async (linkId: string, nextActive: boolean) => {
    setErrorMsg(null);
    try {
      await toggleBankSyncLink(userId, linkId, nextActive);
      await loadWebhookData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không đổi được trạng thái liên kết Webhook.');
    }
  };

  const handleRotateWebhook = async (linkId: string) => {
    if (typeof window !== 'undefined' && !window.confirm('Xoay khóa bí mật mới sẽ vô hiệu hóa ngay khóa cũ. Tiếp tục?')) {
      return;
    }
    setErrorMsg(null);
    try {
      const sec = await rotateBankSyncSecret(userId, linkId);
      setRevealedSecret(sec);
      setNotice('Đã tạo khóa bí mật mới. Hãy cập nhật khóa mới lên cổng SePay/Casso.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không xoay được khóa bí mật Webhook.');
    }
  };

  const handleDeleteWebhook = async (linkId: string) => {
    if (typeof window !== 'undefined' && !window.confirm('Xóa liên kết Webhook chỉ đọc này?')) {
      return;
    }
    setErrorMsg(null);
    try {
      await deleteBankSyncLink(userId, linkId);
      await loadWebhookData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không xóa được liên kết Webhook.');
    }
  };

  return (
    <section className="glass-panel rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" aria-expanded={open} onClick={() => setOpen((p) => !p)} className="flex items-center gap-2 text-left text-sm font-semibold text-slate-900 dark:text-slate-100">
          {open ? <ChevronDown className="h-4 w-4 text-slate-500" /> : <ChevronRight className="h-4 w-4 text-slate-500" />}
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <span>Quan sát Biến động Ngân hàng &amp; Ví điện tử (Chỉ đọc)</span>
        </button>
        <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
          0% quyền chuyển tiền • Không lưu mật khẩu ngân hàng
        </span>
      </div>

      {open && (
        <div className="mt-4 space-y-3.5 border-t border-stone-200/70 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap rounded-xl border border-stone-200 p-0.5 text-xs dark:border-slate-700">
              {([
                ['android', 'Tự động Android', Smartphone],
                ['sms', 'Quét SMS / Thông báo', MessageSquareText],
                ['csv', 'Nhập Sao kê (.csv)', FileSpreadsheet],
                ['webhook', 'Webhook tự động', Link2],
              ] as const).map(([key, label, Icon]) => (
                <button key={key} type="button" onClick={() => { setTab(key); setErrorMsg(null); setNotice(null); }} className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${tab === key ? 'theme-accent-btn' : 'text-slate-600 dark:text-slate-300'}`}>
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" /><span>{label}</span>
                </button>
              ))}
            </div>
            {wallets.length > 0 && (
              <select aria-label="Ví nhận biến động số dư" value={activeWalletId} onChange={(e) => setTargetWalletId(e.target.value)} className="rounded-xl border border-stone-300 bg-white/85 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                {wallets.map((w) => <option key={w.id} value={w.id}>Ví nhận: {w.name}</option>)}
              </select>
            )}
          </div>

          {errorMsg && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{errorMsg}</p>}
          {notice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{notice}</p>}

          {tab === 'android' && (
            <AndroidBankAutoSyncTab userId={userId} wallets={wallets} categories={categories} transactions={transactions} defaultWalletId={activeWalletId} busy={busy} hideAmounts={hideAmounts} onAddTransaction={onAddTransaction} />
          )}

          {tab === 'sms' && (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-500">Dán 1 hoặc nhiều thông báo từ Vietcombank, Techcombank, MB, ACB, BIDV, TPBank, VPBank, MoMo, ZaloPay (xử lý 100% trên máy).</p>
              <textarea aria-label="Nội dung thông báo biến động số dư" rows={3} value={smsText} onChange={(e) => setSmsText(e.target.value)} placeholder="VD: SD TK 0011xxxx -65,000VND luc 12:15 17/12/2026. SD 8,435,000VND. ND: Thanh toan Highlands Coffee" className="w-full rounded-xl border border-stone-300 bg-white/85 p-3 text-xs dark:border-slate-700 dark:bg-slate-950" />
            </div>
          )}

          {tab === 'csv' && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => csvInputRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white/85 px-3 py-2 text-xs font-semibold hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" /><span>Chọn tệp sao kê (.csv)</span>
              </button>
              {csvFilename && <span className="text-xs text-slate-500">{csvFilename}</span>}
              <input ref={csvInputRef} type="file" accept=".csv,text/csv" onChange={(e) => void handleCsvUpload(e)} className="hidden" />
            </div>
          )}

          {(tab === 'sms' || tab === 'csv') && (activePreview.unique.length > 0 || activePreview.duplicateCount > 0) && (
            <div className="space-y-2.5 rounded-xl border border-stone-200/80 bg-white/60 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Nhận diện {activePreview.unique.length} giao dịch mới{activePreview.duplicateCount > 0 ? ` (lọc bỏ ${activePreview.duplicateCount} trùng)` : ''}
                </span>
                <button type="button" disabled={busy || importing || !activeWalletId || !activePreview.unique.length} onClick={() => void handleImportMovements(activePreview.unique)} className="theme-accent-btn rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-50">
                  {importing ? 'Đang ghi nhận...' : `Ghi nhận ${activePreview.unique.length} biến động`}
                </button>
              </div>
              {reconciliation && (
                <p className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${reconciliation.isMatched ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/12 text-amber-800 dark:text-amber-300'}`}>
                  {!reconciliation.isMatched && <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  <span>Đối soát số dư: {reconciliation.statusText}</span>
                </p>
              )}
              <ul className="max-h-44 space-y-1 overflow-y-auto">
                {activePreview.unique.slice(0, 15).map((m) => (
                  <li key={m.externalId} className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/70 px-2.5 py-1.5 dark:border-slate-800">
                    <span className="truncate text-slate-700 dark:text-slate-200">{m.note}</span>
                    <span className={`num-tabular shrink-0 font-semibold ${m.kind === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {m.kind === 'income' ? '+' : '-'}{formatMaskedCurrency(m.amount, hideAmounts)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {tab === 'webhook' && (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-sky-400/35 bg-sky-500/8 p-3 text-[11px]">
                <p className="font-semibold text-slate-800 dark:text-slate-100">Cổng nhận Webhook chỉ đọc (SePay, Casso &amp; HMAC-SHA256):</p>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <code className="flex-1 truncate rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-mono dark:border-slate-700 dark:bg-slate-950">{webhookUrl}</code>
                  <button type="button" onClick={() => copyValue('url', webhookUrl)} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-300 px-2 py-1 dark:border-slate-700">
                    {copiedKey === 'url' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}<span>Chép URL</span>
                  </button>
                </div>
              </div>
              {schemaMissing && (
                <p className="rounded-xl border border-amber-400/50 bg-amber-500/10 p-3 text-[11px] text-amber-800 dark:text-amber-200">
                  Cần chạy <code>npx supabase db push</code> và <code>npx supabase functions deploy bank-webhook-ingest --no-verify-jwt</code> để kích hoạt Webhook trên Supabase.
                </p>
              )}
              {revealedSecret && (
                <div className="rounded-xl border border-amber-500/50 bg-amber-500/12 p-3 text-[11px]">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">Khóa bí mật 256-bit (hiển thị duy nhất 1 lần — DB chỉ lưu mã băm SHA-256):</p>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <code className="flex-1 truncate rounded-lg bg-white px-2.5 py-1 font-mono dark:bg-slate-950">{revealedSecret}</code>
                    <button type="button" onClick={() => copyValue('sec', revealedSecret)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white dark:bg-amber-400 dark:text-slate-950">
                      {copiedKey === 'sec' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}<span>{copiedKey === 'sec' ? 'Đã chép' : 'Chép khóa'}</span>
                    </button>
                  </div>
                </div>
              )}
              <form onSubmit={handleCreateWebhook} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <select aria-label="Nguồn Webhook" value={whProvider} onChange={(e) => setWhProvider(e.target.value as BankSyncProvider)} className="rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-950">
                  <option value="sepay">SePay (Apikey)</option><option value="casso">Casso (secure-token)</option><option value="custom_hmac">Custom HMAC-SHA256</option>
                </select>
                <input aria-label="Tên ngân hàng hoặc ví" type="text" required value={whInstitution} onChange={(e) => setWhInstitution(e.target.value)} placeholder="VD: Vietcombank, MoMo" className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs sm:col-span-4 dark:border-slate-700 dark:bg-slate-950" />
                <input aria-label="4 số cuối tài khoản" type="text" maxLength={4} value={whLast4} onChange={(e) => setWhLast4(e.target.value.replace(/\D/g, ''))} placeholder="4 số cuối" className="num-tabular rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950" />
                <button type="submit" disabled={importing || !isOnline || !activeWalletId} className="theme-accent-btn inline-flex items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold sm:col-span-3 disabled:opacity-50">
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /><span>Tạo khóa chỉ đọc</span>
                </button>
              </form>
              {links.length > 0 && (
                <ul className="space-y-1.5">
                  {links.map((lk) => (
                    <li key={lk.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white/60 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/50">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{lk.institution_name}{lk.account_last4 ? ` •••• ${lk.account_last4}` : ''} -&gt; {walletNameMap.get(lk.wallet_id) ?? 'Ví'}</p>
                        <p className="text-[10px] text-slate-500">{lk.provider.toUpperCase()} • {lk.is_active ? 'Đang bật' : 'Đã ngắt khẩn cấp'}{lk.last_observed_balance !== null ? ` • Số dư quan sát: ${formatMaskedCurrency(lk.last_observed_balance, hideAmounts)}` : ''}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button type="button" onClick={() => void handleToggleWebhook(lk.id, !lk.is_active)} className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${lk.is_active ? 'border-amber-400 text-amber-700 dark:text-amber-300' : 'border-emerald-500 text-emerald-700 dark:text-emerald-300'}`}><Power className="inline h-3 w-3" /> {lk.is_active ? 'Ngắt' : 'Bật'}</button>
                        <button type="button" onClick={() => void handleRotateWebhook(lk.id)} className="rounded-lg border border-stone-300 px-2 py-1 text-[11px] dark:border-slate-700"><RefreshCw className="inline h-3 w-3" /> Xoay khóa</button>
                        <button type="button" aria-label="Xóa liên kết" onClick={() => void handleDeleteWebhook(lk.id)} className="rounded p-1.5 text-slate-400 hover:text-rose-500"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {events.length > 0 && <p className="text-[11px] text-slate-500">Gần đây đã đồng bộ {events.length} biến động tự động qua Webhook.</p>}
            </div>
          )}
        </div>
      )}
    </section>
  );
});
