import type { BudgetRecord, TransactionRecord } from './domainTypes';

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
