import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Database, Download, FileSpreadsheet } from 'lucide-react';
import { buildTransactionsCsv, downloadTextFile } from '../../lib/analytics';
import type { ExpenseCategoryRecord, TransactionRecord, WalletRecord } from '../../lib/domainTypes';
import { formatMonthKey } from '../../lib/timezone';
import { useAuth } from '../auth/AuthContext';
import { listCategories, listTransactionsForMonth, listWallets } from '../finance/financeService';

export function DataBackupPanel() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const monthKey = formatMonthKey(new Date());

  const handleExportJson = () => {
    if (!user) return;
    const queries = queryClient.getQueryCache().getAll();
    const snapshot: Record<string, unknown> = {};
    for (const q of queries) {
      if (q.state.status !== 'success' || q.state.data === undefined) continue;
      snapshot[JSON.stringify(q.queryKey)] = q.state.data;
    }
    const payload = {
      exportedAt: new Date().toISOString(),
      accountEmail: user.email ?? '',
      datasets: snapshot,
    };
    downloadTextFile(
      `kychu-backup-${monthKey}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8',
    );
    setStatus(`Đã tải tệp sao lưu JSON (${Object.keys(snapshot).length} tập dữ liệu).`);
  };

  const handleExportMonthCsv = async () => {
    if (!user) return;
    setBusy(true);
    setStatus(null);
    try {
      const [txs, wallets, cats] = await Promise.all([
        listTransactionsForMonth(user.id, monthKey).catch(
          () => queryClient.getQueryData<TransactionRecord[]>(['finance', 'transactions', user.id, monthKey]) ?? [],
        ),
        listWallets(user.id).catch(
          () => queryClient.getQueryData<WalletRecord[]>(['finance', 'wallets', user.id]) ?? [],
        ),
        listCategories(user.id).catch(
          () => queryClient.getQueryData<ExpenseCategoryRecord[]>(['finance', 'categories', user.id]) ?? [],
        ),
      ]);
      const walletMap = new Map(wallets.map((w) => [w.id, w.name]));
      const catMap = new Map(cats.map((c) => [c.id, c.name]));
      const csv = buildTransactionsCsv(txs, walletMap, catMap);
      downloadTextFile(`chi-tieu-${monthKey}.csv`, csv, 'text/csv;charset=utf-8');
      setStatus(`Đã xuất ${txs.length} giao dịch tháng ${monthKey} ra tệp Excel CSV.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="glass-panel animate-fade-up max-w-2xl rounded-2xl p-6">
      <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
        <Database className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        <span>Xuất dữ liệu & Sao lưu cá nhân</span>
      </h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Toàn bộ tệp được tạo trực tiếp trên thiết bị của bạn (chạy được cả Offline, không gửi qua bên thứ ba).
      </p>

      <div className="mt-4 flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExportMonthCsv()}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
        >
          <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          <span>Xuất chi tiêu {monthKey} (.csv Excel)</span>
        </button>

        <button
          type="button"
          onClick={handleExportJson}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-stone-300 bg-white/80 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Sao lưu toàn bộ dữ liệu (.json)</span>
        </button>
      </div>

      {status && (
        <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          {status}
        </p>
      )}
    </section>
  );
}
