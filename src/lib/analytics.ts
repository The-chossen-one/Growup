import type { DailyReviewRecord, TransactionRecord } from './domainTypes';
import { isTransferTransaction, stripTransferTag } from './finance';
import { shiftDateKey } from './schedule';

export interface ExpenseSlice {
  categoryId: string;
  label: string;
  amount: number;
  pct: number;
  color: string;
}

export interface DailyExpenseBar {
  dateKey: string;
  shortLabel: string;
  amount: number;
}

export interface HeatmapCell {
  dateKey: string;
  disciplinePct: number;
  level: 0 | 1 | 2 | 3 | 4;
  streakPreserved: boolean;
}

const SLICE_COLORS = [
  '#F59E0B',
  '#10B981',
  '#0EA5E9',
  '#8B5CF6',
  '#F43F5E',
  '#14B8A6',
  '#64748B',
] as const;

export function computeExpenseBreakdown(
  transactions: (Pick<TransactionRecord, 'kind' | 'category_id' | 'amount'> & { note?: string | null })[],
  catNameMap: Map<string, string>,
): ExpenseSlice[] {
  const totals = new Map<string, number>();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (tx.kind !== 'expense' || isTransferTransaction(tx)) continue;
    const val = Number(tx.amount);
    if (!Number.isFinite(val) || val <= 0) continue;
    const key = tx.category_id ?? '__other__';
    totals.set(key, (totals.get(key) ?? 0) + val);
    grandTotal += val;
  }

  if (grandTotal <= 0) return [];

  return Array.from(totals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7)
    .map(([categoryId, amount], idx) => ({
      categoryId,
      label:
        categoryId === '__other__'
          ? 'Khác'
          : (catNameMap.get(categoryId) ?? 'Chưa phân loại'),
      amount,
      pct: Math.round((amount / grandTotal) * 100),
      color: SLICE_COLORS[idx % SLICE_COLORS.length],
    }));
}

export function computeLast7DaysExpense(
  transactions: (Pick<TransactionRecord, 'kind' | 'amount' | 'occurred_at'> & { note?: string | null })[],
  endDateKey: string,
): DailyExpenseBar[] {
  const byDay = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.kind !== 'expense' || isTransferTransaction(tx)) continue;
    const val = Number(tx.amount);
    if (!Number.isFinite(val) || val <= 0) continue;
    const day = String(tx.occurred_at).slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + val);
  }

  const bars: DailyExpenseBar[] = [];
  for (let delta = -6; delta <= 0; delta += 1) {
    const dateKey = shiftDateKey(endDateKey, delta);
    const parts = dateKey.split('-');
    bars.push({
      dateKey,
      shortLabel: `${parts[2]}/${parts[1]}`,
      amount: byDay.get(dateKey) ?? 0,
    });
  }
  return bars;
}

export function build90DayHeatmapCells(
  reviews: Pick<DailyReviewRecord, 'review_date' | 'discipline_pct' | 'streak_preserved'>[],
  endDateKey: string,
  days: number = 84,
): HeatmapCell[] {
  const byDate = new Map(reviews.map((r) => [r.review_date, r]));
  const cells: HeatmapCell[] = [];
  for (let delta = -(days - 1); delta <= 0; delta += 1) {
    const dateKey = shiftDateKey(endDateKey, delta);
    const rec = byDate.get(dateKey);
    const pct = rec ? Math.max(0, Math.min(100, Math.round(rec.discipline_pct))) : 0;
    const level: 0 | 1 | 2 | 3 | 4 =
      !rec || pct === 0 ? 0 : pct < 40 ? 1 : pct < 70 ? 2 : pct < 90 ? 3 : 4;
    cells.push({
      dateKey,
      disciplinePct: pct,
      level,
      streakPreserved: Boolean(rec?.streak_preserved),
    });
  }
  return cells;
}

/**
 * Neutralizes Excel CSV formula injection (=, +, -, @, tab, CR) and quotes special chars.
 */
export function sanitizeCsvCell(raw: unknown): string {
  let str = raw === null || raw === undefined ? '' : String(raw);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTransactionsCsv(
  transactions: TransactionRecord[],
  walletMap: Map<string, string>,
  catMap: Map<string, string>,
): string {
  const header = ['Ngày', 'Loại', 'Số tiền (VND)', 'Ví', 'Hạng mục', 'Ghi chú'];
  const rows = transactions.map((tx) => {
    const transfer = isTransferTransaction(tx);
    return [
      String(tx.occurred_at).slice(0, 10),
      transfer ? 'Chuyển ví' : tx.kind === 'income' ? 'Thu nhập' : 'Chi tiêu',
      String(Math.round(tx.amount)),
      walletMap.get(tx.wallet_id) ?? 'Ví',
      transfer ? 'Chuyển ví nội bộ' : (tx.category_id && catMap.get(tx.category_id)) || 'Khác',
      transfer ? stripTransferTag(tx.note || '') : tx.note || '',
    ];
  });

  const lines = [header, ...rows].map((row) => row.map(sanitizeCsvCell).join(','));
  // UTF-8 BOM for proper Vietnamese rendering in Microsoft Excel
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
