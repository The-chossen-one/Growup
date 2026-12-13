import { describe, expect, it } from 'vitest';
import {
  build90DayHeatmapCells,
  buildTransactionsCsv,
  computeExpenseBreakdown,
  computeLast7DaysExpense,
  sanitizeCsvCell,
} from '../src/lib/analytics';
import type { TransactionRecord } from '../src/lib/domainTypes';

function makeTx(overrides: Partial<TransactionRecord>): TransactionRecord {
  return {
    id: 'tx-1',
    user_id: 'u-1',
    wallet_id: 'w-1',
    category_id: 'c-food',
    kind: 'expense',
    amount: 50_000,
    note: 'Cơm trưa',
    occurred_at: '2026-12-13T12:00:00+07:00',
    created_at: '2026-12-13T12:00:00Z',
    updated_at: '2026-12-13T12:00:00Z',
    ...overrides,
  };
}

describe('analytics charts, heatmap, and secure CSV export', () => {
  it('computes expense breakdown ignoring income and sorting descending', () => {
    const txs = [
      makeTx({ category_id: 'c-food', amount: 150_000 }),
      makeTx({ category_id: 'c-move', amount: 50_000 }),
      makeTx({ kind: 'income', category_id: 'c-salary', amount: 10_000_000 }),
    ];
    const cats = new Map([
      ['c-food', 'Ăn uống'],
      ['c-move', 'Di chuyển'],
    ]);
    const slices = computeExpenseBreakdown(txs, cats);
    expect(slices).toHaveLength(2);
    expect(slices[0].label).toBe('Ăn uống');
    expect(slices[0].pct).toBe(75);
    expect(slices[1].pct).toBe(25);
  });

  it('computes 7-day spending trend with zero-filled days', () => {
    const txs = [
      makeTx({ occurred_at: '2026-12-13T10:00:00+07:00', amount: 40_000 }),
      makeTx({ occurred_at: '2026-12-13T18:00:00+07:00', amount: 60_000 }),
      makeTx({ occurred_at: '2026-12-10T09:00:00+07:00', amount: 120_000 }),
    ];
    const bars = computeLast7DaysExpense(txs, '2026-12-13');
    expect(bars).toHaveLength(7);
    expect(bars[0].dateKey).toBe('2026-12-07');
    expect(bars[3].amount).toBe(120_000);
    expect(bars[6].amount).toBe(100_000);
  });

  it('builds 84-day discipline heatmap with accurate intensity levels', () => {
    const cells = build90DayHeatmapCells(
      [
        { review_date: '2026-12-13', discipline_pct: 95, streak_preserved: true },
        { review_date: '2026-12-12', discipline_pct: 72, streak_preserved: true },
        { review_date: '2026-12-11', discipline_pct: 30, streak_preserved: false },
      ],
      '2026-12-13',
      84,
    );
    expect(cells).toHaveLength(84);
    expect(cells[83].level).toBe(4);
    expect(cells[82].level).toBe(3);
    expect(cells[81].level).toBe(1);
    expect(cells[0].level).toBe(0);
  });

  it('neutralizes CSV formula injection and outputs UTF-8 BOM Excel CSV', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(sanitizeCsvCell('+1+1')).toBe("'+1+1");
    expect(sanitizeCsvCell('-SUM(A1:A2)')).toBe("'-SUM(A1:A2)");
    expect(sanitizeCsvCell('@IMPORTXML')).toBe("'@IMPORTXML");
    expect(sanitizeCsvCell('Ăn trưa, cafe')).toBe('"Ăn trưa, cafe"');

    const csv = buildTransactionsCsv(
      [makeTx({ note: '=HYPERLINK("http://evil")' })],
      new Map([['w-1', 'ZaloPay']]),
      new Map([['c-food', 'Ăn uống']]),
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(csv).toContain('ZaloPay');
  });
});
