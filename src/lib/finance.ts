import type {
  BudgetRecord,
  ExpenseCategoryRecord,
  TransactionKind,
  TransactionRecord,
} from './domainTypes';

export interface DefaultFinanceCategory {
  name: string;
  kind: TransactionKind;
  color_token: string;
}

export const DEFAULT_FINANCE_CATEGORIES: readonly DefaultFinanceCategory[] = [
  { name: 'Ăn uống', kind: 'expense', color_token: 'amber' },
  { name: 'Di chuyển', kind: 'expense', color_token: 'sky' },
  { name: 'Nhà ở', kind: 'expense', color_token: 'slate' },
  { name: 'Hóa đơn', kind: 'expense', color_token: 'cyan' },
  { name: 'Học tập & Sách', kind: 'expense', color_token: 'indigo' },
  { name: 'Sức khỏe', kind: 'expense', color_token: 'emerald' },
  { name: 'Tập luyện', kind: 'expense', color_token: 'lime' },
  { name: 'Cá nhân', kind: 'expense', color_token: 'violet' },
  { name: 'Lương / Thu nhập chính', kind: 'income', color_token: 'emerald' },
  { name: 'Thu nhập phụ', kind: 'income', color_token: 'teal' },
];

const LEGACY_EXPENSE_SPLITS: readonly {
  legacyName: string;
  renameTo: string;
  companion: DefaultFinanceCategory;
}[] = [
  {
    legacyName: 'Nhà ở / Hóa đơn',
    renameTo: 'Nhà ở',
    companion: { name: 'Hóa đơn', kind: 'expense', color_token: 'cyan' },
  },
  {
    legacyName: 'Sức khỏe / Tập luyện',
    renameTo: 'Sức khỏe',
    companion: { name: 'Tập luyện', kind: 'expense', color_token: 'lime' },
  },
];

export interface CategoryMigrationPlan {
  renames: { id: string; toName: string }[];
  inserts: DefaultFinanceCategory[];
}

export function planCategoryMigration(
  existing: Pick<ExpenseCategoryRecord, 'id' | 'name' | 'kind'>[],
): CategoryMigrationPlan {
  const expenseRows = existing.filter((c) => c.kind === 'expense');
  if (expenseRows.length === 0) return { renames: [], inserts: [] };

  const existingExpenseNames = new Set(expenseRows.map((c) => c.name.trim().toLowerCase()));
  const renames: { id: string; toName: string }[] = [];
  const inserts: DefaultFinanceCategory[] = [];
  const plannedInsertNames = new Set<string>();

  const queueInsert = (cat: DefaultFinanceCategory) => {
    const key = cat.name.toLowerCase();
    if (!existingExpenseNames.has(key) && !plannedInsertNames.has(key)) {
      plannedInsertNames.add(key);
      inserts.push(cat);
    }
  };

  for (const split of LEGACY_EXPENSE_SPLITS) {
    const legacyRow = expenseRows.find(
      (c) => c.name.trim().toLowerCase() === split.legacyName.toLowerCase(),
    );
    if (!legacyRow) continue;

    const targetKey = split.renameTo.toLowerCase();
    if (!existingExpenseNames.has(targetKey)) {
      renames.push({ id: legacyRow.id, toName: split.renameTo });
      existingExpenseNames.add(targetKey);
    }
    queueInsert(split.companion);
  }

  queueInsert({ name: 'Cá nhân', kind: 'expense', color_token: 'violet' });
  return { renames, inserts };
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

export function summarizeCashflow(
  transactions: Pick<TransactionRecord, 'kind' | 'amount'>[],
): CashflowSummary {
  let totalIncome = 0;
  let totalExpense = 0;

  for (const tx of transactions) {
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

export function computeBudgetProgress(
  budgets: Pick<BudgetRecord, 'id' | 'category_id' | 'limit_amount'>[],
  transactions: Pick<TransactionRecord, 'category_id' | 'kind' | 'amount'>[],
): BudgetProgressItem[] {
  const spentByCategory = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.kind !== 'expense' || !tx.category_id) continue;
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
