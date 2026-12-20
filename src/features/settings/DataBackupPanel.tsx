import { useRef, useState, type ChangeEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Database, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { buildTransactionsCsv, downloadTextFile } from '../../lib/analytics';
import type { ExpenseCategoryRecord, TransactionRecord, WalletRecord } from '../../lib/domainTypes';
import {
  buildFullBackupPayload,
  parseBackupJson,
  restoreBackupData,
  type ParsedBackupPreview,
} from '../../lib/energyAndBackup';
import { formatMonthKey } from '../../lib/timezone';
import { useAuth } from '../auth/AuthContext';
import { listCategories, listTransactionsForMonth, listWallets } from '../finance/financeService';

export function DataBackupPanel() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ParsedBackupPreview | null>(null);
  const [monthKey, setMonthKey] = useState(() => formatMonthKey(new Date()));

  const handleExportJson = () => {
    if (!user) return;
    setError(null);
    const payload = buildFullBackupPayload(queryClient, user.id, user.email ?? '');
    downloadTextFile(
      `novalife-backup-${monthKey}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8',
    );
    setStatus(
      `Đã tải tệp sao lưu JSON (${Object.keys(payload.datasets).length} tập dữ liệu + toàn bộ tiện ích cục bộ).`,
    );
  };

  const handleSelectRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setStatus(null);
    try {
      const text = await file.text();
      setPreview(parseBackupJson(text));
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Không đọc được tệp sao lưu JSON.');
    }
  };

  const handleConfirmRestore = () => {
    if (!user || !preview) return;
    setError(null);
    try {
      const count = restoreBackupData(queryClient, user.id, preview);
      setPreview(null);
      setStatus(`Đã khôi phục thành công ${count} tập dữ liệu và toàn bộ tiện ích cá nhân từ bản sao lưu.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể khôi phục bản sao lưu. Vui lòng thử lại.');
    }
  };

  const handleExportMonthCsv = async () => {
    if (!user) return;
    setBusy(true);
    setStatus(null);
    setError(null);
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
        <span>Xuất, Sao lưu & Khôi phục dữ liệu cá nhân</span>
      </h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Xử lý 100% trên thiết bị (chạy được cả Offline, không gửi dữ liệu qua bên thứ ba).
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <label className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
          <span>Tháng CSV:</span>
          <input
            type="month"
            aria-label="Chọn tháng xuất CSV"
            value={monthKey}
            onChange={(e) => {
              if (e.target.value) setMonthKey(e.target.value);
            }}
            className="bg-transparent text-xs font-semibold outline-none"
          />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExportMonthCsv()}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
        >
          <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          <span>Xuất chi tiêu {monthKey} (.csv)</span>
        </button>

        <button
          type="button"
          onClick={handleExportJson}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-stone-300 bg-white/80 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Sao lưu (.json)</span>
        </button>

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-amber-500/45 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-500/20 dark:text-amber-200"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>Khôi phục từ (.json)</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          aria-label="Chọn tệp sao lưu JSON để khôi phục"
          onChange={(e) => void handleSelectRestoreFile(e)}
          className="hidden"
        />
      </div>

      {preview && (
        <div className="mt-4 rounded-xl border border-amber-400/50 bg-amber-50/70 p-3.5 text-xs dark:border-amber-400/35 dark:bg-amber-950/30">
          <p className="font-semibold text-slate-900 dark:text-slate-100">
            Xem trước bản sao lưu ({preview.payload.exportedAt.slice(0, 10)})
          </p>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
            Gồm {preview.datasetCount} tập dữ liệu cache, {preview.milestonesCount} mốc đếm ngược,{' '}
            {preview.debtsCount} sổ vay/cho vay, {preview.jarsCount} hũ tiết kiệm, {preview.templatesCount} mẫu lặp và{' '}
            {preview.energyCount} nhật ký năng lượng.
          </p>
          <p className="mt-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
            Lưu ý: Khôi phục sẽ ghi đè toàn bộ dữ liệu tiện ích cục bộ hiện tại trên thiết bị này.
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmRestore}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white dark:bg-amber-400 dark:text-slate-950"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Xác nhận khôi phục</span>
            </button>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1.5 text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hủy</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          {status}
        </p>
      )}
    </section>
  );
}
