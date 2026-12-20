import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FINANCE_CATEGORIES,
  computeBudgetProgress,
  computeSafeToSpendDaily,
  filterWalletsForCategory,
  formatAmountInput,
  formatCurrency,
  getAllowedWalletTypesForCategory,
  groupTransactionsByCategory,
  parseAmountInput,
  planCategoryMigration,
  summarizeCashflow,
} from '../src/lib/finance';

describe('finance helpers', () => {
  it('computes income, expense, and net cashflow while ignoring invalid rows', () => {
    const summary = summarizeCashflow([
      { kind: 'income', amount: 15_000_000 },
      { kind: 'expense', amount: 2_500_000 },
      { kind: 'expense', amount: 1_200_000 },
      { kind: 'expense', amount: -500 },
      { kind: 'income', amount: Number.NaN },
    ]);

    expect(summary).toEqual({
      totalIncome: 15_000_000,
      totalExpense: 3_700_000,
      netCashflow: 11_300_000,
    });
  });

  it('tracks budget usage percentage and flags exceeded categories', () => {
    const progress = computeBudgetProgress(
      [
        { id: 'b1', category_id: 'food', limit_amount: 3_000_000 },
        { id: 'b2', category_id: 'gym', limit_amount: 1_000_000 },
      ],
      [
        { category_id: 'food', kind: 'expense', amount: 2_000_000 },
        { category_id: 'food', kind: 'expense', amount: 1_500_000 },
        { category_id: 'food', kind: 'income', amount: 500_000 },
        { category_id: 'gym', kind: 'expense', amount: 500_000 },
      ],
    );

    expect(progress[0]).toMatchObject({
      categoryId: 'food',
      spentAmount: 3_500_000,
      usagePct: 117,
      isExceeded: true,
    });
    expect(progress[1]).toMatchObject({
      categoryId: 'gym',
      spentAmount: 500_000,
      usagePct: 50,
      isExceeded: false,
    });
  });

  it('formats VND and handles fallback currency codes safely', () => {
    expect(formatCurrency(125_000, 'VND')).toContain('125.000');
    expect(formatCurrency(100, 'INVALID_CODE')).toContain('100');
  });

  it('formats and parses grouped VND input numbers cleanly', () => {
    expect(formatAmountInput('2000000')).toBe('2.000.000');
    expect(formatAmountInput(500_000)).toBe('500.000');
    expect(formatAmountInput('')).toBe('');
    expect(parseAmountInput('2.000.000 đ')).toBe(2_000_000);
    expect(parseAmountInput('')).toBe(0);
  });

  it('includes separated single expense & income categories plus linked Cash and Bank Transfer', () => {
    const expenseNames = DEFAULT_FINANCE_CATEGORIES
      .filter((c) => c.kind === 'expense')
      .map((c) => c.name);
    expect(expenseNames).toContain('Cá nhân');
    expect(expenseNames).toContain('Sức khỏe');
    expect(expenseNames).toContain('Tập luyện');
    expect(expenseNames).toContain('Nhà ở');
    expect(expenseNames).toContain('Hóa đơn');
    expect(expenseNames).not.toContain('Sức khỏe / Tập luyện');
    expect(expenseNames).not.toContain('Nhà ở / Hóa đơn');

    const incomeNames = DEFAULT_FINANCE_CATEGORIES
      .filter((c) => c.kind === 'income')
      .map((c) => c.name);
    expect(incomeNames).toContain('Lương');
    expect(incomeNames).toContain('Thu nhập chính');
    expect(incomeNames).toContain('Thu nhập phụ');
    expect(incomeNames).toContain('Tiền mặt');
    expect(incomeNames).toContain('Chuyển khoản');
    expect(incomeNames).not.toContain('Lương / Thu nhập chính');
  });

  it('plans safe in-place migration for legacy combined expense and income categories', () => {
    const legacyPlan = planCategoryMigration([
      { id: 'c1', name: 'Ăn uống', kind: 'expense' },
      { id: 'c2', name: 'Nhà ở / Hóa đơn', kind: 'expense' },
      { id: 'c3', name: 'Sức khỏe / Tập luyện', kind: 'expense' },
      { id: 'c4', name: 'Lương / Thu nhập chính', kind: 'income' },
    ]);
    expect(legacyPlan.renames).toEqual([
      { id: 'c2', toName: 'Nhà ở' },
      { id: 'c3', toName: 'Sức khỏe' },
      { id: 'c4', toName: 'Lương' },
    ]);
    expect(legacyPlan.inserts.map((i) => `${i.kind}:${i.name}`)).toEqual([
      'expense:Hóa đơn',
      'expense:Tập luyện',
      'income:Thu nhập chính',
      'expense:Cá nhân',
      'income:Tiền mặt',
      'income:Chuyển khoản',
    ]);

    const alreadyMigrated = planCategoryMigration([
      { id: 'c1', name: 'Nhà ở', kind: 'expense' },
      { id: 'c2', name: 'Hóa đơn', kind: 'expense' },
      { id: 'c3', name: 'Sức khỏe', kind: 'expense' },
      { id: 'c4', name: 'Tập luyện', kind: 'expense' },
      { id: 'c5', name: 'Cá nhân', kind: 'expense' },
      { id: 'c6', name: 'Lương', kind: 'income' },
      { id: 'c7', name: 'Thu nhập chính', kind: 'income' },
      { id: 'c8', name: 'Tiền mặt', kind: 'income' },
      { id: 'c9', name: 'Chuyển khoản', kind: 'income' },
    ]);
    expect(alreadyMigrated).toEqual({ renames: [], inserts: [] });
    expect(planCategoryMigration([])).toEqual({ renames: [], inserts: [] });
  });

  it('links Cash category to cash wallets and Bank Transfer to bank + ewallet wallets', () => {
    const wallets = [
      { id: 'w-bank', wallet_type: 'bank' as const },
      { id: 'w-cash', wallet_type: 'cash' as const },
      { id: 'w-ewallet', wallet_type: 'ewallet' as const },
    ];

    expect(getAllowedWalletTypesForCategory('Tiền mặt')).toEqual(['cash']);
    expect(getAllowedWalletTypesForCategory('Chuyển khoản')).toEqual(['bank', 'ewallet']);
    expect(getAllowedWalletTypesForCategory('Lương')).toBeNull();

    const cashFiltered = filterWalletsForCategory(wallets, 'Tiền mặt');
    expect(cashFiltered.matchingWallets.map((w) => w.id)).toEqual(['w-cash']);

    const transferFiltered = filterWalletsForCategory(wallets, 'Chuyển khoản');
    expect(transferFiltered.matchingWallets.map((w) => w.id)).toEqual(['w-bank', 'w-ewallet']);

    const salaryFiltered = filterWalletsForCategory(wallets, 'Lương');
    expect(salaryFiltered.matchingWallets).toHaveLength(3);
  });

  it('groups transactions by category with totals, percentage shares, and newest-first ordering', () => {
    const catMap = new Map([
      ['c-food', 'Ăn uống'],
      ['c-personal', 'Cá nhân'],
      ['c-salary', 'Lương'],
    ]);
    const groups = groupTransactionsByCategory(
      [
        { id: 't1', category_id: 'c-food', kind: 'expense', amount: 50_000, occurred_at: '2026-12-10T12:00:00Z' },
        { id: 't2', category_id: 'c-food', kind: 'expense', amount: 150_000, occurred_at: '2026-12-12T18:00:00Z' },
        { id: 't3', category_id: 'c-personal', kind: 'expense', amount: 50_000, occurred_at: '2026-12-11T09:00:00Z' },
        { id: 't4', category_id: null, kind: 'expense', amount: 50_000, occurred_at: '2026-12-13T09:00:00Z' },
        { id: 't5', category_id: 'c-salary', kind: 'income', amount: 10_000_000, occurred_at: '2026-12-05T08:00:00Z' },
      ],
      catMap,
    );

    // Expenses appear before income, sorted by highest total first
    expect(groups.map((g) => `${g.kind}:${g.categoryName}:${g.totalAmount}`)).toEqual([
      'expense:Ăn uống:200000',
      'expense:Cá nhân:50000',
      'expense:Khác:50000',
      'income:Lương:10000000',
    ]);
    expect(groups[0].sharePct).toBe(67);
    expect(groups[0].items.map((i) => i.id)).toEqual(['t2', 't1']);
    expect(groups[3].sharePct).toBe(100);
  });

  it('computes safe-to-spend against budgeted categories only and supports future months', () => {
    const budgets = [{ id: 'b1', category_id: 'food', limit_amount: 3_000_000 }];
    const txs = [
      { category_id: 'food', kind: 'expense' as const, amount: 1_000_000 },
      // Unbudgeted rent expense should not wipe out the budgeted food Safe-to-Spend allowance
      { category_id: 'rent', kind: 'expense' as const, amount: 5_000_000 },
    ];
    // On Dec 22 -> 10 days left (22..31): remaining = 2,000,000 -> 200,000/day
    const current = computeSafeToSpendDaily(budgets, txs, '2026-12', '2026-12-22');
    expect(current.daysRemaining).toBe(10);
    expect(current.remainingBudget).toBe(2_000_000);
    expect(current.safePerDay).toBe(200_000);

    // Future month (2027-01 has 31 days) -> full 31 days remaining, not 1 day
    const future = computeSafeToSpendDaily(budgets, [], '2027-01', '2026-12-22');
    expect(future.daysRemaining).toBe(31);
    expect(future.safePerDay).toBe(Math.floor(3_000_000 / 31));
  });
});
