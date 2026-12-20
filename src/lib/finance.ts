import type {
  BudgetRecord,
  ExpenseCategoryRecord,
  TransactionKind,
  TransactionRecord,
  WalletRecord,
  WalletType,
} from './domainTypes';

export interface DefaultFinanceCategory {
  name: string;
  kind: TransactionKind;
  color_token: string;
}

export const WALLET_TYPE_LABELS: Record<WalletType, string> = {
  bank: 'Ngân hàng',
  cash: 'Tiền mặt',
  ewallet: 'Ví điện tử',
};

export const DEFAULT_FINANCE_CATEGORIES: readonly DefaultFinanceCategory[] = [
  { name: 'Ăn uống', kind: 'expense', color_token: 'amber' },
  { name: 'Di chuyển', kind: 'expense', color_token: 'sky' },
  { name: 'Nhà ở', kind: 'expense', color_token: 'slate' },
  { name: 'Hóa đơn', kind: 'expense', color_token: 'cyan' },
  { name: 'Học tập & Sách', kind: 'expense', color_token: 'indigo' },
  { name: 'Sức khỏe', kind: 'expense', color_token: 'emerald' },
  { name: 'Tập luyện', kind: 'expense', color_token: 'lime' },
  { name: 'Cá nhân', kind: 'expense', color_token: 'violet' },
  { name: 'Lương', kind: 'income', color_token: 'emerald' },
  { name: 'Thu nhập chính', kind: 'income', color_token: 'green' },
  { name: 'Thu nhập phụ', kind: 'income', color_token: 'teal' },
  { name: 'Tiền mặt', kind: 'income', color_token: 'amber' },
  { name: 'Chuyển khoản', kind: 'income', color_token: 'sky' },
];

const LEGACY_CATEGORY_SPLITS: readonly {
  kind: TransactionKind;
  legacyName: string;
  renameTo: string;
  companion: DefaultFinanceCategory;
}[] = [
  {
    kind: 'expense',
    legacyName: 'Nhà ở / Hóa đơn',
    renameTo: 'Nhà ở',
    companion: { name: 'Hóa đơn', kind: 'expense', color_token: 'cyan' },
  },
  {
    kind: 'expense',
    legacyName: 'Sức khỏe / Tập luyện',
    renameTo: 'Sức khỏe',
    companion: { name: 'Tập luyện', kind: 'expense', color_token: 'lime' },
  },
  {
    kind: 'income',
    legacyName: 'Lương / Thu nhập chính',
    renameTo: 'Lương',
    companion: { name: 'Thu nhập chính', kind: 'income', color_token: 'green' },
  },
];

const REQUIRED_EXISTING_USER_CATEGORIES: readonly DefaultFinanceCategory[] = [
  { name: 'Cá nhân', kind: 'expense', color_token: 'violet' },
  { name: 'Tiền mặt', kind: 'income', color_token: 'amber' },
  { name: 'Chuyển khoản', kind: 'income', color_token: 'sky' },
];

export interface CategoryMigrationPlan {
  renames: { id: string; toName: string }[];
  inserts: DefaultFinanceCategory[];
}

export function planCategoryMigration(
  existing: Pick<ExpenseCategoryRecord, 'id' | 'name' | 'kind'>[],
): CategoryMigrationPlan {
  if (existing.length === 0) return { renames: [], inserts: [] };

  const keyOf = (kind: TransactionKind, name: string) => `${kind}:${name.trim().toLowerCase()}`;
  const existingKeys = new Set(existing.map((c) => keyOf(c.kind, c.name)));
  const renames: { id: string; toName: string }[] = [];
  const inserts: DefaultFinanceCategory[] = [];
  const plannedInsertKeys = new Set<string>();

  const queueInsert = (cat: DefaultFinanceCategory) => {
    const k = keyOf(cat.kind, cat.name);
    if (!existingKeys.has(k) && !plannedInsertKeys.has(k)) {
      plannedInsertKeys.add(k);
      inserts.push(cat);
    }
  };

  for (const split of LEGACY_CATEGORY_SPLITS) {
    const legacyRow = existing.find(
      (c) => c.kind === split.kind && c.name.trim().toLowerCase() === split.legacyName.toLowerCase(),
    );
    if (!legacyRow) continue;

    const targetKey = keyOf(split.kind, split.renameTo);
    if (!existingKeys.has(targetKey)) {
      renames.push({ id: legacyRow.id, toName: split.renameTo });
      existingKeys.add(targetKey);
    }
    queueInsert(split.companion);
  }

  for (const req of REQUIRED_EXISTING_USER_CATEGORIES) {
    queueInsert(req);
  }

  return { renames, inserts };
}

export function getAllowedWalletTypesForCategory(
  categoryName: string | null | undefined,
): WalletType[] | null {
  const norm = (categoryName ?? '').trim().toLowerCase();
  if (norm === 'tiền mặt') return ['cash'];
  if (norm === 'chuyển khoản') return ['bank', 'ewallet'];
  return null;
}

export function filterWalletsForCategory<T extends Pick<WalletRecord, 'id' | 'wallet_type'>>(
  wallets: T[],
  categoryName: string | null | undefined,
): {
  allowedTypes: WalletType[] | null;
  matchingWallets: T[];
} {
  const allowedTypes = getAllowedWalletTypesForCategory(categoryName);
  if (!allowedTypes) {
    return { allowedTypes: null, matchingWallets: wallets };
  }
  const allowedSet = new Set<WalletType>(allowedTypes);
  return {
    allowedTypes,
    matchingWallets: wallets.filter((w) => allowedSet.has(w.wallet_type)),
  };
}

export interface CashflowSummary {
  totalIncome: number;
  totalExpense: number;
  netCashflow: number;
}

export interface BudgetProgressItem {
  budgetId: string;
  categoryId: string;
  limitAmount: number;
  spentAmount: number;
  usagePct: number;
  isExceeded: boolean;
}

export function parseAmountInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  const parsed = Number(digits);
  return Number.isSafeInteger(parsed) ? parsed : 0;
}

export function formatAmountInput(raw: string | number): string {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return raw === 0 ? '0' : '';
    return Math.round(raw).toLocaleString('vi-VN');
  }
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  const parsed = Number(digits);
  if (!Number.isSafeInteger(parsed)) return '';
  return parsed.toLocaleString('vi-VN');
}

export function formatCurrency(amount: number, currency: string = 'VND'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const normalizedCurrency = currency.trim().toUpperCase() || 'VND';
  try {
    return new Intl.NumberFormat('vi-VN', {
      style: 'currency',
      currency: normalizedCurrency,
      maximumFractionDigits: normalizedCurrency === 'VND' ? 0 : 2,
    }).format(safe);
  } catch {
    return `${Math.round(safe).toLocaleString('vi-VN')} ${normalizedCurrency}`;
  }
}

export const TRANSFER_TAG_PREFIX = '[TRANSFER:';

export function isTransferTransaction(tx: Pick<TransactionRecord, 'note'> | { note?: string | null }): boolean {
  return typeof tx.note === 'string' && tx.note.trim().startsWith(TRANSFER_TAG_PREFIX);
}

export function stripTransferTag(note: string): string {
  return note.replace(/^\[TRANSFER:[^\]]+\]\s*/i, '').trim();
}

export function buildTransferNote(
  transferId: string,
  fromWalletName: string,
  toWalletName: string,
  customNote?: string,
): string {
  const clean = (customNote ?? '').trim();
  const base = `${TRANSFER_TAG_PREFIX}${transferId}] Chuyển ví: ${fromWalletName} -> ${toWalletName}`;
  return clean ? `${base} (${clean})` : base;
}

export function summarizeCashflow(
  transactions: (Pick<TransactionRecord, 'kind' | 'amount'> & { note?: string | null })[],
): CashflowSummary {
  let totalIncome = 0;
  let totalExpense = 0;

  for (const tx of transactions) {
    if (isTransferTransaction(tx)) continue;
    const val = Number(tx.amount);
    if (!Number.isFinite(val) || val <= 0) continue;
    if (tx.kind === 'income') {
      totalIncome += val;
    } else {
      totalExpense += val;
    }
  }

  return {
    totalIncome,
    totalExpense,
    netCashflow: totalIncome - totalExpense,
  };
}

export interface CategoryTransactionGroup<
  T extends Pick<TransactionRecord, 'id' | 'category_id' | 'kind' | 'amount' | 'occurred_at'> & { note?: string | null } = TransactionRecord,
> {
  groupKey: string;
  categoryId: string | null;
  categoryName: string;
  kind: TransactionKind;
  isTransfer?: boolean;
  totalAmount: number;
  sharePct: number;
  items: T[];
}

export function groupTransactionsByCategory<
  T extends Pick<TransactionRecord, 'id' | 'category_id' | 'kind' | 'amount' | 'occurred_at'> & { note?: string | null },
>(
  transactions: T[],
  catNameMap: Map<string, string>,
): CategoryTransactionGroup<T>[] {
  const byKey = new Map<string, CategoryTransactionGroup<T>>();
  let totalExpense = 0;
  let totalIncome = 0;

  for (const tx of transactions) {
    const amount = Number(tx.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const transfer = isTransferTransaction(tx);
    if (!transfer) {
      if (tx.kind === 'income') totalIncome += amount;
      else totalExpense += amount;
    }

    const catKey = transfer ? '__transfer__' : (tx.category_id ?? '__other__');
    const groupKey = transfer ? 'transfer:__transfer__' : `${tx.kind}:${catKey}`;
    const existing = byKey.get(groupKey);
    if (existing) {
      existing.totalAmount += transfer ? (tx.kind === 'expense' ? amount : 0) : amount;
      existing.items.push(tx);
    } else {
      const categoryName = transfer
        ? 'Chuyển tiền giữa ví (nội bộ)'
        : (tx.category_id && catNameMap.get(tx.category_id)) || 'Khác';
      byKey.set(groupKey, {
        groupKey,
        categoryId: transfer ? null : tx.category_id,
        categoryName,
        kind: tx.kind,
        isTransfer: transfer,
        totalAmount: transfer ? (tx.kind === 'expense' ? amount : 0) : amount,
        sharePct: 0,
        items: [tx],
      });
    }
  }

  const groups = Array.from(byKey.values());
  for (const group of groups) {
    if (group.isTransfer) {
      group.sharePct = 0;
    } else {
      const denom = group.kind === 'income' ? totalIncome : totalExpense;
      group.sharePct = denom > 0 ? Math.round((group.totalAmount / denom) * 100) : 0;
    }
    group.items.sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  }

  groups.sort((a, b) => {
    if (Boolean(a.isTransfer) !== Boolean(b.isTransfer)) return a.isTransfer ? 1 : -1;
    if (a.kind !== b.kind) return a.kind === 'expense' ? -1 : 1;
    return b.totalAmount - a.totalAmount;
  });

  return groups;
}

export function computeBudgetProgress(
  budgets: Pick<BudgetRecord, 'id' | 'category_id' | 'limit_amount'>[],
  transactions: (Pick<TransactionRecord, 'category_id' | 'kind' | 'amount'> & { note?: string | null })[],
): BudgetProgressItem[] {
  const spentByCategory = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.kind !== 'expense' || !tx.category_id || isTransferTransaction(tx)) continue;
    const val = Number(tx.amount);
    if (!Number.isFinite(val) || val <= 0) continue;
    spentByCategory.set(tx.category_id, (spentByCategory.get(tx.category_id) ?? 0) + val);
  }

  return budgets.map((budget) => {
    const limit = Math.max(0, Number(budget.limit_amount));
    const spent = spentByCategory.get(budget.category_id) ?? 0;
    const usagePct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
    return {
      budgetId: budget.id,
      categoryId: budget.category_id,
      limitAmount: limit,
      spentAmount: spent,
      usagePct,
      isExceeded: limit > 0 && spent > limit,
    };
  });
}

export interface SafeToSpendSummary {
  totalBudget: number;
  totalSpent: number;
  remainingBudget: number;
  daysElapsed: number;
  daysInMonth: number;
  daysRemaining: number;
  safePerDay: number;
  projectedMonthSpend: number;
  isOverPace: boolean;
  warningCount: number;
  exceededCount: number;
}

export function computeSafeToSpendDaily(
  budgets: Pick<BudgetRecord, 'id' | 'category_id' | 'limit_amount'>[],
  transactions: (Pick<TransactionRecord, 'category_id' | 'kind' | 'amount'> & { note?: string | null })[],
  monthKey: string,
  todayKey: string,
): SafeToSpendSummary {
  const [y, m] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y || 2026, m || 1, 0)).getUTCDate();
  const todayMonthKey = todayKey.slice(0, 7);
  const isCurrentMonth = todayMonthKey === monthKey;
  const isFutureMonth = monthKey > todayMonthKey;
  const todayDay = isCurrentMonth
    ? Math.min(daysInMonth, Math.max(1, Number(todayKey.slice(8, 10)) || 1))
    : isFutureMonth
      ? 1
      : daysInMonth;
  const daysRemaining = isCurrentMonth
    ? Math.max(1, daysInMonth - todayDay + 1)
    : isFutureMonth
      ? daysInMonth
      : 1;

  const progress = computeBudgetProgress(budgets, transactions);
  const totalBudget = progress.reduce((sum, p) => sum + p.limitAmount, 0);
  const budgetedSpent = progress.reduce((sum, p) => sum + p.spentAmount, 0);
  const totalSpent = totalBudget > 0
    ? budgetedSpent
    : transactions.reduce((sum, tx) => {
        if (tx.kind !== 'expense' || isTransferTransaction(tx)) return sum;
        const v = Number(tx.amount);
        return Number.isFinite(v) && v > 0 ? sum + v : sum;
      }, 0);

  const remainingBudget = totalBudget - totalSpent;
  const safePerDay = totalBudget > 0 ? Math.max(0, Math.floor(remainingBudget / daysRemaining)) : 0;
  const projectedMonthSpend = isFutureMonth
    ? totalSpent
    : Math.round((totalSpent / Math.max(1, todayDay)) * daysInMonth);
  const warningCount = progress.filter((p) => p.usagePct >= 80 && !p.isExceeded).length;
  const exceededCount = progress.filter((p) => p.isExceeded).length;

  return {
    totalBudget,
    totalSpent,
    remainingBudget,
    daysElapsed: todayDay,
    daysInMonth,
    daysRemaining,
    safePerDay,
    projectedMonthSpend,
    isOverPace: totalBudget > 0 && projectedMonthSpend > totalBudget,
    warningCount,
    exceededCount,
  };
}
