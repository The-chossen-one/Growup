import { describe, expect, it } from 'vitest';
import {
  computeBudgetProgress,
  formatAmountInput,
  formatCurrency,
  parseAmountInput,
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
});
