import { formatDateDmy } from './calendar';
import type { DailyReviewRecord, TransactionRecord } from './domainTypes';
import { isTransferTransaction, stripTransferTag } from './finance';
import { shiftDateKey } from './schedule';
import { formatLocalDateKey } from './timezone';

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

  const sorted = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
  const topEntries =
    sorted.length > 7
      ? [
          ...sorted.slice(0, 6),
          [
            '__rest__',
            sorted.slice(6).reduce((sum, [, amt]) => sum + amt, 0),
          ] as [string, number],
        ]
      : sorted;

  return topEntries.map(([categoryId, amount], idx) => ({
    categoryId,
    label:
      categoryId === '__rest__'
        ? 'Nhóm còn lại'
        : categoryId === '__other__'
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
    const day = resolveTransactionDateKey(tx.occurred_at);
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
      resolveTransactionDateKey(tx.occurred_at),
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

export interface ExpenseSlipItem {
  id: string;
  amount: number;
  note: string;
  walletName: string;
  occurredAt: string;
}

export interface ExpenseSlipCategoryGroup {
  categoryId: string;
  categoryName: string;
  totalAmount: number;
  items: ExpenseSlipItem[];
}

export interface ExpenseSlipDayGroup {
  dateKey: string;
  dateLabel: string;
  totalAmount: number;
  categories: ExpenseSlipCategoryGroup[];
}

export interface ExpenseSlipSummary {
  totalExpense: number;
  dayCount: number;
  transactionCount: number;
  days: ExpenseSlipDayGroup[];
}

function resolveTransactionDateKey(occurredAt: string): string {
  const parsed = new Date(occurredAt);
  if (!Number.isNaN(parsed.getTime())) {
    return formatLocalDateKey(parsed);
  }
  return String(occurredAt).slice(0, 10) || '1970-01-01';
}

/**
 * Groups expenses by day and separates categories per day, sorting both categories
 * and individual items by amount descending (high -> low).
 */
export function buildExpenseSlipData(
  transactions: TransactionRecord[],
  walletMap: Map<string, string>,
  catMap: Map<string, string>,
): ExpenseSlipSummary {
  const dayMap = new Map<
    string,
    {
      totalAmount: number;
      catBuckets: Map<string, ExpenseSlipCategoryGroup>;
    }
  >();

  let totalExpense = 0;
  let transactionCount = 0;

  for (const tx of transactions) {
    if (tx.kind !== 'expense' || isTransferTransaction(tx)) continue;
    const rawAmount = Number(tx.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) continue;
    const amount = Math.round(rawAmount);
    const dateKey = resolveTransactionDateKey(tx.occurred_at);
    const categoryId = tx.category_id ?? '__other__';
    const categoryName = (tx.category_id && catMap.get(tx.category_id)) || 'Khác';
    const note = (tx.note ?? '').trim() || '(Không ghi chú)';
    const walletName = walletMap.get(tx.wallet_id) ?? 'Ví';

    let dayBucket = dayMap.get(dateKey);
    if (!dayBucket) {
      dayBucket = { totalAmount: 0, catBuckets: new Map() };
      dayMap.set(dateKey, dayBucket);
    }

    let catGroup = dayBucket.catBuckets.get(categoryId);
    if (!catGroup) {
      catGroup = { categoryId, categoryName, totalAmount: 0, items: [] };
      dayBucket.catBuckets.set(categoryId, catGroup);
    }

    catGroup.items.push({
      id: tx.id,
      amount,
      note,
      walletName,
      occurredAt: tx.occurred_at,
    });
    catGroup.totalAmount += amount;
    dayBucket.totalAmount += amount;
    totalExpense += amount;
    transactionCount += 1;
  }

  const days: ExpenseSlipDayGroup[] = Array.from(dayMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([dateKey, bucket]) => {
      const categories = Array.from(bucket.catBuckets.values())
        .map((group) => ({
          ...group,
          items: [...group.items].sort(
            (a, b) => b.amount - a.amount || b.occurredAt.localeCompare(a.occurredAt),
          ),
        }))
        .sort(
          (a, b) =>
            b.totalAmount - a.totalAmount || a.categoryName.localeCompare(b.categoryName, 'vi'),
        );

      return {
        dateKey,
        dateLabel: formatDateDmy(dateKey).replace(/-/g, '/'),
        totalAmount: bucket.totalAmount,
        categories,
      };
    });

  return {
    totalExpense,
    dayCount: days.length,
    transactionCount,
    days,
  };
}

function formatCompactItemAmount(amount: number): string {
  return `${amount.toLocaleString('vi-VN')}đ`;
}

/**
 * Exports an expense slip CSV with daily sections, separated categories, and high-to-low amounts.
 */
export function buildExpenseSlipCsv(
  transactions: TransactionRecord[],
  walletMap: Map<string, string>,
  catMap: Map<string, string>,
  monthKey: string,
  compact: boolean = true,
): string {
  const slip = buildExpenseSlipData(transactions, walletMap, catMap);
  const rows: string[][] = [
    [
      'PHIẾU CHI TIÊU',
      `Kỳ: ${monthKey}`,
      `Tổng chi: ${slip.totalExpense}`,
      `Số ngày: ${slip.dayCount}`,
      `Số khoản: ${slip.transactionCount}`,
    ],
    [''],
  ];

  if (compact) {
    rows.push(['Ngày', 'Hạng mục', 'Chi tiết khoản chi (cao -> thấp)', 'Số khoản', 'Tổng hạng mục (VND)']);
    for (const day of slip.days) {
      let dayCount = 0;
      day.categories.forEach((cat, idx) => {
        dayCount += cat.items.length;
        const summary = cat.items
          .map((item) => `${item.note} (${formatCompactItemAmount(item.amount)})`)
          .join('; ');
        rows.push([
          idx === 0 ? day.dateLabel : '',
          cat.categoryName,
          summary,
          String(cat.items.length),
          String(cat.totalAmount),
        ]);
      });
      rows.push(['', `Tổng ngày ${day.dateLabel}`, `${day.categories.length} hạng mục`, String(dayCount), String(day.totalAmount)]);
      rows.push(['']);
    }
  } else {
    rows.push(['Ngày', 'Hạng mục', 'Sản phẩm / Ghi chú', 'Số tiền (VND)', 'Ví', 'Tổng hạng mục (VND)']);
    for (const day of slip.days) {
      let isFirstOfDay = true;
      for (const cat of day.categories) {
        cat.items.forEach((item, itemIdx) => {
          rows.push([
            isFirstOfDay ? day.dateLabel : '',
            itemIdx === 0 ? cat.categoryName : '',
            item.note,
            String(item.amount),
            item.walletName,
            itemIdx === 0 ? String(cat.totalAmount) : '',
          ]);
          isFirstOfDay = false;
        });
      }
      rows.push(['', `Tổng ngày ${day.dateLabel}`, `${day.categories.length} hạng mục`, String(day.totalAmount), '', '']);
      rows.push(['']);
    }
  }

  const lines = rows.map((row) => row.map(sanitizeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Builds a clean plain-text expense slip grouped by day and category (high -> low).
 */
export function buildExpenseSlipText(
  slip: ExpenseSlipSummary,
  monthKey: string,
  compact: boolean = true,
): string {
  const lines: string[] = [
    `PHIẾU CHI TIÊU THÁNG ${monthKey}`,
    `Tổng chi: ${formatCompactItemAmount(slip.totalExpense)} | ${slip.dayCount} ngày | ${slip.transactionCount} khoản`,
  ];

  for (const day of slip.days) {
    lines.push('');
    lines.push(`[${day.dateLabel}] Tổng ngày: ${formatCompactItemAmount(day.totalAmount)}`);
    for (const cat of day.categories) {
      if (compact) {
        const itemsText = cat.items
          .map((item) => `${item.note} (${formatCompactItemAmount(item.amount)})`)
          .join(', ');
        lines.push(`  • ${cat.categoryName}: ${formatCompactItemAmount(cat.totalAmount)} — ${itemsText}`);
      } else {
        lines.push(`  • ${cat.categoryName}: ${formatCompactItemAmount(cat.totalAmount)}`);
        for (const item of cat.items) {
          lines.push(`    - ${item.note}: ${formatCompactItemAmount(item.amount)} (${item.walletName})`);
        }
      }
    }
  }

  return lines.join('\n');
}

export interface MonthlyCashflowPoint {
  monthKey: string;
  shortLabel: string;
  income: number;
  expense: number;
  net: number;
}

export interface CategoryMoMSpike {
  categoryId: string;
  categoryName: string;
  currentAmount: number;
  prevAmount: number;
  deltaAmount: number;
  deltaPct: number;
}

export interface MultiMonthSearchFilter {
  keyword?: string;
  walletId?: string;
  categoryId?: string;
  kind?: 'all' | 'expense' | 'income';
  minAmount?: number;
  maxAmount?: number;
}

function shiftMonthKeyLocal(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function normalizeVietnameseSearch(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

export function computeMultiMonthTrend(
  transactions: Pick<TransactionRecord, 'kind' | 'amount' | 'occurred_at' | 'note'>[],
  endMonthKey: string,
  monthCount: number = 6,
): MonthlyCashflowPoint[] {
  const count = Math.max(2, Math.min(24, Math.floor(monthCount)));
  const months: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    months.push(shiftMonthKeyLocal(endMonthKey, -i));
  }
  const map = new Map<string, { income: number; expense: number }>();
  for (const mk of months) map.set(mk, { income: 0, expense: 0 });

  for (const tx of transactions) {
    if (isTransferTransaction(tx)) continue;
    const val = Number(tx.amount);
    if (!Number.isFinite(val) || val <= 0) continue;
    const mk = resolveTransactionDateKey(tx.occurred_at).slice(0, 7);
    const bucket = map.get(mk);
    if (!bucket) continue;
    if (tx.kind === 'income') bucket.income += val;
    else bucket.expense += val;
  }

  return months.map((mk) => {
    const b = map.get(mk) ?? { income: 0, expense: 0 };
    const [, m] = mk.split('-');
    return {
      monthKey: mk,
      shortLabel: `T${Number(m)}`,
      income: Math.round(b.income),
      expense: Math.round(b.expense),
      net: Math.round(b.income - b.expense),
    };
  });
}

export function computeCategoryMoMSpikes(
  transactions: Pick<TransactionRecord, 'kind' | 'category_id' | 'amount' | 'occurred_at' | 'note'>[],
  currentMonthKey: string,
  prevMonthKey: string,
  catMap: Map<string, string>,
): CategoryMoMSpike[] {
  const curTotals = new Map<string, number>();
  const prevTotals = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.kind !== 'expense' || isTransferTransaction(tx)) continue;
    const val = Number(tx.amount);
    if (!Number.isFinite(val) || val <= 0) continue;
    const mk = resolveTransactionDateKey(tx.occurred_at).slice(0, 7);
    const cid = tx.category_id ?? '__other__';
    if (mk === currentMonthKey) curTotals.set(cid, (curTotals.get(cid) ?? 0) + val);
    else if (mk === prevMonthKey) prevTotals.set(cid, (prevTotals.get(cid) ?? 0) + val);
  }

  const spikes: CategoryMoMSpike[] = [];
  for (const [cid, curVal] of curTotals.entries()) {
    const prevVal = prevTotals.get(cid) ?? 0;
    const deltaAmount = Math.round(curVal - prevVal);
    if (prevVal <= 0 || deltaAmount <= 0) continue;
    const deltaPct = Math.round((deltaAmount / prevVal) * 100);
    if (deltaPct >= 15) {
      spikes.push({
        categoryId: cid,
        categoryName: (cid !== '__other__' && catMap.get(cid)) || 'Khác',
        currentAmount: Math.round(curVal),
        prevAmount: Math.round(prevVal),
        deltaAmount,
        deltaPct,
      });
    }
  }

  return spikes.sort((a, b) => b.deltaPct - a.deltaPct || b.deltaAmount - a.deltaAmount).slice(0, 4);
}

export function searchTransactionsMultiMonth(
  transactions: TransactionRecord[],
  filter: MultiMonthSearchFilter,
  walletMap: Map<string, string>,
  catMap: Map<string, string>,
): TransactionRecord[] {
  const normQuery = filter.keyword ? normalizeVietnameseSearch(filter.keyword) : '';
  return transactions.filter((tx) => {
    if (filter.kind && filter.kind !== 'all' && tx.kind !== filter.kind) return false;
    if (filter.walletId && tx.wallet_id !== filter.walletId) return false;
    if (filter.categoryId && (tx.category_id ?? '') !== filter.categoryId) return false;
    const amt = Number(tx.amount) || 0;
    if (typeof filter.minAmount === 'number' && Number.isFinite(filter.minAmount) && amt < filter.minAmount) {
      return false;
    }
    if (typeof filter.maxAmount === 'number' && Number.isFinite(filter.maxAmount) && amt > filter.maxAmount) {
      return false;
    }
    if (normQuery) {
      const hay = normalizeVietnameseSearch(
        `${tx.note ?? ''} ${walletMap.get(tx.wallet_id) ?? ''} ${(tx.category_id && catMap.get(tx.category_id)) || ''}`,
      );
      if (!hay.includes(normQuery)) return false;
    }
    return true;
  });
}
