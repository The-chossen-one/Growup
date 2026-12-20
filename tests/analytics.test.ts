import { describe, expect, it } from 'vitest';
import {
  build90DayHeatmapCells,
  buildExpenseSlipCsv,
  buildExpenseSlipData,
  buildExpenseSlipText,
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

    // 8 categories: top 6 stay individual, #7 + #8 aggregate into "Nhóm còn lại"
    const manyTxs = Array.from({ length: 8 }, (_, idx) =>
      makeTx({ id: `m-${idx}`, category_id: `cat-${idx}`, amount: (10 - idx) * 10_000 }),
    );
    const manyCats = new Map(Array.from({ length: 8 }, (_, idx) => [`cat-${idx}`, `Nhóm ${idx + 1}`]));
    const aggSlices = computeExpenseBreakdown(manyTxs, manyCats);
    expect(aggSlices).toHaveLength(7);
    expect(aggSlices[6].label).toBe('Nhóm còn lại');
    expect(aggSlices[6].amount).toBe(40_000 + 30_000);
  });

  it('computes 7-day spending trend with zero-filled days', () => {
    const txs = [
      makeTx({ occurred_at: '2026-12-13T10:00:00+07:00', amount: 40_000 }),
      makeTx({ occurred_at: '2026-12-13T18:00:00+07:00', amount: 60_000 }),
      // 2026-12-13 00:30 +07:00 stored in UTC as 2026-12-12T17:30:00Z must count on 2026-12-13
      makeTx({ occurred_at: '2026-12-12T17:30:00.000Z', amount: 25_000 }),
      makeTx({ occurred_at: '2026-12-10T09:00:00+07:00', amount: 120_000 }),
    ];
    const bars = computeLast7DaysExpense(txs, '2026-12-13');
    expect(bars).toHaveLength(7);
    expect(bars[0].dateKey).toBe('2026-12-07');
    expect(bars[3].amount).toBe(120_000);
    expect(bars[6].amount).toBe(125_000);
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

  it('builds daily categorized expense slip sorted high-to-low per category and separates days cleanly', () => {
    const txs = [
      makeTx({ id: '1', category_id: 'c-food', amount: 35_000, note: 'Cà phê', occurred_at: '2026-12-18T08:00:00+07:00' }),
      makeTx({ id: '2', category_id: 'c-food', amount: 150_000, note: 'Lẩu tối', occurred_at: '2026-12-18T19:00:00+07:00' }),
      makeTx({ id: '3', category_id: 'c-move', amount: 80_000, note: 'Đổ xăng', occurred_at: '2026-12-18T17:00:00+07:00' }),
      makeTx({ id: '4', category_id: 'c-bill', amount: 450_000, note: 'Internet FPT', occurred_at: '2026-12-17T10:00:00+07:00' }),
      makeTx({ id: '5', category_id: 'c-food', amount: 50_000, note: '=EvilFormula', occurred_at: '2026-12-17T12:00:00+07:00' }),
      makeTx({ id: '6', kind: 'income', category_id: 'c-sal', amount: 5_000_000, note: 'Thưởng', occurred_at: '2026-12-18T09:00:00+07:00' }),
      makeTx({ id: '7', category_id: null, amount: 500_000, note: '[TRANSFER:t1] Rút tiền', occurred_at: '2026-12-18T10:00:00+07:00' }),
    ];
    const walletMap = new Map([['w-1', 'Tiền mặt']]);
    const catMap = new Map([
      ['c-food', 'Ăn uống'],
      ['c-move', 'Di chuyển'],
      ['c-bill', 'Hóa đơn'],
    ]);

    const slip = buildExpenseSlipData(txs, walletMap, catMap);
    expect(slip.totalExpense).toBe(765_000);
    expect(slip.dayCount).toBe(2);
    expect(slip.transactionCount).toBe(5);

    // Day 2026-12-18 first (newest), categories sorted high -> low: Ăn uống (185k) > Di chuyển (80k)
    expect(slip.days[0].dateKey).toBe('2026-12-18');
    expect(slip.days[0].totalAmount).toBe(265_000);
    expect(slip.days[0].categories.map((c) => c.categoryName)).toEqual(['Ăn uống', 'Di chuyển']);
    expect(slip.days[0].categories[0].items.map((i) => i.amount)).toEqual([150_000, 35_000]);

    // Day 2026-12-17 second, categories sorted high -> low: Hóa đơn (450k) > Ăn uống (50k)
    expect(slip.days[1].dateKey).toBe('2026-12-17');
    expect(slip.days[1].categories.map((c) => c.categoryName)).toEqual(['Hóa đơn', 'Ăn uống']);

    const compactCsv = buildExpenseSlipCsv(txs, walletMap, catMap, '2026-12', true);
    expect(compactCsv.startsWith('\uFEFF')).toBe(true);
    expect(compactCsv).toContain('PHIẾU CHI TIÊU');
    expect(compactCsv).toContain('18/12/2026');
    expect(compactCsv).toContain('Tổng ngày 18/12/2026');
    expect(compactCsv).toContain('Lẩu tối (150.000đ); Cà phê (35.000đ)');

    const detailCsv = buildExpenseSlipCsv(txs, walletMap, catMap, '2026-12', false);
    expect(detailCsv).toContain(",'=EvilFormula,");
    expect(detailCsv).not.toContain(',=EvilFormula,');

    const slipText = buildExpenseSlipText(slip, '2026-12', true);
    expect(slipText).toContain('[18/12/2026]');
    expect(slipText).toContain('Ăn uống: 185.000đ — Lẩu tối (150.000đ), Cà phê (35.000đ)');
  });
});
