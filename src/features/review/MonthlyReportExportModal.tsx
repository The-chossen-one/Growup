import { useEffect, useState } from 'react';
import { Check, Copy, FileText, Printer, X } from 'lucide-react';
import type { MonthlyGrowthRecord } from '../../lib/domainTypes';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import type { AutoWeeklyGrowthSummary } from '../../lib/review';

interface MonthlyReportExportModalProps {
  open: boolean;
  monthKey: string;
  userEmail: string;
  monthData: MonthlyGrowthRecord | null | undefined;
  weekly: AutoWeeklyGrowthSummary;
  hideAmounts: boolean;
  onClose: () => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildMonthlyReportText(params: {
  monthKey: string;
  monthData: MonthlyGrowthRecord | null | undefined;
  weekly: AutoWeeklyGrowthSummary;
  hideAmounts: boolean;
}): string {
  const { monthKey, monthData, weekly, hideAmounts } = params;
  const focusHours = Math.round(((monthData?.focus_minutes_total ?? 0) / 60) * 10) / 10;
  const fmt = (v: number) => formatMaskedCurrency(v, hideAmounts);
  return [
    `BÁO CÁO TỔNG KẾT THÁNG ${monthKey} — NOVALIFE`,
    `--------------------------------------------`,
    `1. Hiệu suất nhiệm vụ: ${monthData?.tasks_completed ?? 0}/${monthData?.tasks_planned ?? 0} việc (${monthData?.task_completion_pct ?? 0}%)`,
    `2. Thời gian tập trung (Focus): ${focusHours} giờ (${monthData?.focus_minutes_total ?? 0} phút)`,
    `3. Thói quen hoàn thành: ${monthData?.habits_completed_count ?? 0} lượt | Ngày đạt kỷ luật: ${monthData?.streak_days_preserved ?? 0} ngày`,
    `4. Kỷ luật 7 ngày gần nhất: ${weekly.thisWeekDisciplinePct}% (12 tuần: ${weekly.streakDays84d}/${weekly.activeDays84d} ngày đạt)`,
    `5. Tài chính tháng ${monthKey}:`,
    `   - Tổng thu: ${fmt(monthData?.total_income ?? 0)}`,
    `   - Tổng chi: ${fmt(monthData?.total_expense ?? 0)}`,
    `   - Tiết kiệm ròng: ${fmt(monthData?.net_savings ?? 0)}`,
  ].join('\n');
}

export function MonthlyReportExportModal({
  open,
  monthKey,
  userEmail,
  monthData,
  weekly,
  hideAmounts,
  onClose,
}: MonthlyReportExportModalProps) {
  const [copied, setCopied] = useState(false);
  const [copyErr, setCopyErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const focusHours = Math.round(((monthData?.focus_minutes_total ?? 0) / 60) * 10) / 10;
  const fmt = (v: number) => formatMaskedCurrency(v, hideAmounts);

  const handleCopy = async () => {
    setCopyErr(null);
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(buildMonthlyReportText({ monthKey, monthData, weekly, hideAmounts }));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyErr('Không sao chép tự động được trên trình duyệt này.');
    }
  };

  const handlePrintPdf = () => {
    const popup = window.open('', '_blank', 'width=840,height=920');
    if (!popup) {
      setCopyErr('Trình duyệt đã chặn cửa sổ in. Hãy cho phép popup rồi bấm lại.');
      return;
    }
    const safeTitle = escapeHtml(`Báo cáo tháng ${monthKey} — NovaLife`);
    const safeEmail = escapeHtml(userEmail || 'Tài khoản cá nhân');
    const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 32px; line-height: 1.5; }
    .card { border: 1px solid #cbd5e1; border-radius: 16px; padding: 24px; max-width: 720px; margin: 0 auto; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    .sub { color: #64748b; font-size: 12px; margin-bottom: 20px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
    .box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; background: #f8fafc; }
    .label { font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 0.04em; }
    .val { font-size: 20px; font-weight: 700; margin-top: 4px; }
    .foot { margin-top: 20px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; }
    @media print { body { margin: 0; } .card { border: none; } }
  </style>
</head>
<body>
  <div class="card">
    <h1>Báo cáo Tổng kết Tháng ${escapeHtml(monthKey)}</h1>
    <div class="sub">NovaLife • ${safeEmail}</div>
    <div class="grid">
      <div class="box"><div class="label">Hoàn thành nhiệm vụ</div><div class="val">${escapeHtml(`${monthData?.tasks_completed ?? 0}/${monthData?.tasks_planned ?? 0} (${monthData?.task_completion_pct ?? 0}%)`)}</div></div>
      <div class="box"><div class="label">Thời gian Focus</div><div class="val">${escapeHtml(`${focusHours} giờ (${monthData?.focus_minutes_total ?? 0} phút)`)}</div></div>
      <div class="box"><div class="label">Thói quen &amp; Kỷ luật</div><div class="val">${escapeHtml(`${monthData?.habits_completed_count ?? 0} lượt • ${monthData?.streak_days_preserved ?? 0} ngày đạt`)}</div></div>
      <div class="box"><div class="label">Kỷ luật 7 ngày gần nhất</div><div class="val">${escapeHtml(`${weekly.thisWeekDisciplinePct}%`)}</div></div>
      <div class="box"><div class="label">Tổng thu nhập</div><div class="val">${escapeHtml(fmt(monthData?.total_income ?? 0))}</div></div>
      <div class="box"><div class="label">Tổng chi tiêu</div><div class="val">${escapeHtml(fmt(monthData?.total_expense ?? 0))}</div></div>
    </div>
    <div class="box" style="margin-top:12px;">
      <div class="label">Tiết kiệm ròng tháng ${escapeHtml(monthKey)}</div>
      <div class="val">${escapeHtml(fmt(monthData?.net_savings ?? 0))}</div>
    </div>
    <div class="foot">Xuất trực tiếp từ thiết bị cá nhân NovaLife — Chọn "Save as PDF / Lưu dưới dạng PDF" trong hộp thoại in để lưu tệp PDF.</div>
  </div>
</body>
</html>`;
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    window.setTimeout(() => popup.print(), 250);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="monthly-report-export-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 md:backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="glass-panel w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-3 dark:border-slate-800">
          <h2 id="monthly-report-export-title" className="flex items-center gap-2 text-sm font-semibold">
            <FileText className="h-4 w-4 text-amber-500" aria-hidden="true" />
            <span>Báo cáo Tổng kết Tháng {monthKey}</span>
          </h2>
          <button type="button" onClick={onClose} aria-label="Đóng báo cáo" className="rounded-lg p-1 text-slate-400 hover:bg-stone-100 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-[10px] text-slate-500">Nhiệm vụ hoàn thành</p>
            <p className="num-tabular mt-1 text-base font-bold">
              {monthData?.tasks_completed ?? 0}/{monthData?.tasks_planned ?? 0} ({monthData?.task_completion_pct ?? 0}%)
            </p>
          </div>
          <div className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-[10px] text-slate-500">Tổng giờ Focus</p>
            <p className="num-tabular mt-1 text-base font-bold">{focusHours} giờ</p>
          </div>
          <div className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-[10px] text-slate-500">Thu nhập / Chi tiêu</p>
            <p className="num-tabular mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              +{fmt(monthData?.total_income ?? 0)}
            </p>
            <p className="num-tabular text-xs font-semibold text-rose-600 dark:text-rose-400">
              -{fmt(monthData?.total_expense ?? 0)}
            </p>
          </div>
          <div className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-[10px] text-slate-500">Tiết kiệm ròng</p>
            <p className="num-tabular mt-1 text-base font-bold">{fmt(monthData?.net_savings ?? 0)}</p>
          </div>
        </div>

        {copyErr && <p role="alert" className="mt-3 text-xs text-rose-600 dark:text-rose-400">{copyErr}</p>}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Đã chép văn bản' : 'Chép tóm tắt'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-400 dark:text-slate-950"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>In / Lưu PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
}
