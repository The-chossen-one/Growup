import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeExpenseBreakdown, computeLast7DaysExpense } from '../src/lib/analytics';
import { correlateEnergyWithDiscipline } from '../src/lib/energyAndBackup';
import {
  buildTransferNote,
  computeBudgetProgress,
  computeSafeToSpendDaily,
  groupTransactionsByCategory,
  isTransferTransaction,
  stripTransferTag,
  summarizeCashflow,
} from '../src/lib/finance';
import { FOCUS_AMBIENT_OPTIONS } from '../src/lib/focusAmbient';
import { searchGlobalItems } from '../src/lib/quickCapture';
import {
  describeRecurringRule,
  findDueRecurringRules,
  shouldGenerateRuleForDate,
  type RecurringTaskRule,
} from '../src/lib/recurringTasks';
import {
  extractVietnameseAmount,
  parseReceiptAiJson,
  parseVietnameseFinanceSpeech,
} from '../src/lib/voiceFinance';

describe('Internal wallet transfers & Safe-to-Spend analytics', () => {
  it('excludes [TRANSFER:...] entries from cashflow, budgets, and expense charts', () => {
    const trNote = buildTransferNote('tr1', 'Techcombank', 'Tiền mặt', 'Rút ATM');
    expect(isTransferTransaction({ note: trNote })).toBe(true);
    expect(stripTransferTag(trNote)).toBe('Chuyển ví: Techcombank -> Tiền mặt (Rút ATM)');

    const txs = [
      { id: '1', category_id: 'c-food', kind: 'expense' as const, amount: 120_000, note: 'Ăn trưa', occurred_at: '2026-12-10T12:00:00Z' },
      { id: '2', category_id: null, kind: 'expense' as const, amount: 1_000_000, note: trNote, occurred_at: '2026-12-10T13:00:00Z' },
      { id: '3', category_id: null, kind: 'income' as const, amount: 1_000_000, note: trNote, occurred_at: '2026-12-10T13:00:00Z' },
      { id: '4', category_id: 'c-sal', kind: 'income' as const, amount: 15_000_000, note: 'Lương', occurred_at: '2026-12-05T09:00:00Z' },
    ];

    expect(summarizeCashflow(txs)).toEqual({
      totalIncome: 15_000_000,
      totalExpense: 120_000,
      netCashflow: 14_880_000,
    });

    const catMap = new Map([['c-food', 'Ăn uống'], ['c-sal', 'Lương']]);
    expect(computeExpenseBreakdown(txs, catMap)).toHaveLength(1);
    expect(computeExpenseBreakdown(txs, catMap)[0].amount).toBe(120_000);

    const bars = computeLast7DaysExpense(txs, '2026-12-10');
    expect(bars[bars.length - 1].amount).toBe(120_000);

    const groups = groupTransactionsByCategory(txs, catMap);
    expect(groups.some((g) => g.isTransfer)).toBe(true);

    const budgets = [{ id: 'b1', category_id: 'c-food', limit_amount: 3_000_000 }];
    expect(computeBudgetProgress(budgets, txs)[0].spentAmount).toBe(120_000);
  });

  it('computes daily Safe-to-Spend and early warning counts accurately', () => {
    const budgets = [
      { id: 'b1', category_id: 'c1', limit_amount: 3_100_000 },
      { id: 'b2', category_id: 'c2', limit_amount: 1_000_000 },
    ];
    const txs = [
      { category_id: 'c1', kind: 'expense' as const, amount: 2_500_000, note: 'Ăn' },
      { category_id: 'c2', kind: 'expense' as const, amount: 1_100_000, note: 'Hóa đơn' },
    ];
    // On Dec 27 (5 days left including 27..31): remaining = 4,100,000 - 3,600,000 = 500,000 -> 100,000/day
    const safe = computeSafeToSpendDaily(budgets, txs, '2026-12', '2026-12-27');
    expect(safe.daysRemaining).toBe(5);
    expect(safe.safePerDay).toBe(100_000);
    expect(safe.warningCount).toBe(1); // c1 is 81%
    expect(safe.exceededCount).toBe(1); // c2 is 110%
    expect(safe.isOverPace).toBe(true);
  });
});

describe('Voice Vietnamese Finance Parser & Receipt AI JSON Parser', () => {
  it('parses natural Vietnamese spoken expense and income phrases into structured form fields', () => {
    expect(extractVietnameseAmount('ăn trưa 45k')).toBe(45_000);
    expect(extractVietnameseAmount('thuê nhà 2 triệu rưỡi')).toBe(2_500_000);
    expect(extractVietnameseAmount('lương 15,5 triệu')).toBe(15_500_000);
    expect(extractVietnameseAmount('đổ xăng 80 nghìn')).toBe(80_000);

    const categories = [
      { id: 'c-eat', name: 'Ăn uống', kind: 'expense' as const },
      { id: 'c-sal', name: 'Lương', kind: 'income' as const },
    ];
    const wallets = [
      { id: 'w-cash', name: 'Tiền mặt', wallet_type: 'cash' as const },
      { id: 'w-momo', name: 'MoMo', wallet_type: 'ewallet' as const },
      { id: 'w-bank', name: 'Techcombank', wallet_type: 'bank' as const },
    ];

    const expense = parseVietnameseFinanceSpeech('cà phê sáng 35k tiền mặt', categories, wallets);
    expect(expense.kind).toBe('expense');
    expect(expense.amount).toBe(35_000);
    expect(expense.categoryId).toBe('c-eat');
    expect(expense.walletId).toBe('w-cash');

    const income = parseVietnameseFinanceSpeech('nhận lương 12 triệu Techcombank', categories, wallets);
    expect(income.kind).toBe('income');
    expect(income.amount).toBe(12_000_000);
    expect(income.categoryId).toBe('c-sal');
    expect(income.walletId).toBe('w-bank');

    const receipt = parseReceiptAiJson('```json\n{"amount": 185000, "kind": "expense", "category": "Ăn uống", "note": "Highlands Coffee"}\n```');
    expect(receipt).toEqual({
      amount: 185_000,
      kind: 'expense',
      categoryHint: 'Ăn uống',
      note: 'Highlands Coffee',
    });

    const receiptWithProducts = parseReceiptAiJson(
      '{"amount": 92000, "kind": "expense", "category": "Ăn uống", "products": ["Cà phê sữa đá", "Bánh mì", "Cà phê sữa đá"], "note": "Highlands"}',
    );
    expect(receiptWithProducts).toEqual({
      amount: 92_000,
      kind: 'expense',
      categoryHint: 'Ăn uống',
      note: 'Cà phê sữa đá, Bánh mì - Highlands',
      products: ['Cà phê sữa đá', 'Bánh mì'],
    });

    const receiptFromItemsOnly = parseReceiptAiJson(
      '{"amount": 120000, "kind": "expense", "category": "Cá nhân", "items": [{"name": "Sữa rửa mặt"}, {"name": "Bông tẩy trang"}]}',
    );
    expect(receiptFromItemsOnly).toEqual({
      amount: 120_000,
      kind: 'expense',
      categoryHint: 'Cá nhân',
      note: 'Sữa rửa mặt, Bông tẩy trang',
      products: ['Sữa rửa mặt', 'Bông tẩy trang'],
    });
  });

  it('handles compound Vietnamese amounts, word-boundary category matching, and dotted receipt totals', () => {
    expect(extractVietnameseAmount('đóng tiền nhà 2 triệu 500k')).toBe(2_500_000);
    expect(extractVietnameseAmount('mua xe 15 tr 250')).toBe(15_250_000);

    const categories = [
      { id: 'c-eat', name: 'Ăn uống', kind: 'expense' as const },
      { id: 'c-move', name: 'Di chuyển', kind: 'expense' as const },
    ];
    const wallets = [{ id: 'w-cash', name: 'Tiền mặt', wallet_type: 'cash' as const }];

    // "xăng" contains substring "ăn", must still classify under "Di chuyển", never "Ăn uống"
    const fuel = parseVietnameseFinanceSpeech('đổ xăng 100k', categories, wallets);
    expect(fuel.amount).toBe(100_000);
    expect(fuel.categoryId).toBe('c-move');

    // Dotted Vietnamese currency strings from OCR must not be parsed as decimals (45.000 -> 45000)
    expect(parseReceiptAiJson('{"amount": "45.000 đ", "kind": "expense", "note": "Cà phê"}')?.amount).toBe(45_000);
    expect(parseReceiptAiJson('{"amount": "1.250.000", "kind": "expense", "note": "Siêu thị"}')?.amount).toBe(1_250_000);
  });
});

describe('Recurring Tasks, Offline Ambient Audio, Global Search, Sleep & PWA Shortcuts', () => {
  it('matches daily, weekday, and monthly recurring rules without duplicating existing titles', () => {
    const rules: RecurringTaskRule[] = [
      {
        id: 'r1', title: 'Đọc sách 30p', category: 'study', priority: 2, estimatedMinutes: 30,
        frequency: 'daily', daysOfWeek: [], dayOfMonth: 1, enabled: true, createdAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 'r2', title: 'Tập Calisthenics', category: 'health', priority: 1, estimatedMinutes: 45,
        frequency: 'weekdays', daysOfWeek: [1, 3, 5], dayOfMonth: 1, enabled: true, createdAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 'r3', title: 'Đóng tiền nhà', category: 'finance', priority: 1, estimatedMinutes: 15,
        frequency: 'monthly', daysOfWeek: [], dayOfMonth: 31, enabled: true, createdAt: '2026-12-01T00:00:00Z',
      },
    ];

    // 2026-12-14 is Monday (ISO weekday 1)
    expect(shouldGenerateRuleForDate(rules[1], '2026-12-14')).toBe(true);
    expect(shouldGenerateRuleForDate(rules[1], '2026-12-15')).toBe(false);
    // Feb 28 caps dayOfMonth=31 cleanly
    expect(shouldGenerateRuleForDate(rules[2], '2026-02-28')).toBe(true);
    expect(describeRecurringRule(rules[1])).toContain('T2');

    // Deduplicates existing title on date
    const due = findDueRecurringRules(rules, '2026-12-14', ['đọc sách 30p']);
    expect(due.map((r) => r.id)).toEqual(['r2']);
  });

  it('exposes 5 offline ambient audio presets and searches across tasks, transactions, notes, and goals', () => {
    expect(FOCUS_AMBIENT_OPTIONS.map((o) => o.id)).toEqual(['off', 'rain', 'brown', 'ocean', 'fan']);

    const hits = searchGlobalItems('calisthenics', [
      { id: 't1', kind: 'task', title: 'Buổi tập Calisthenics thân trên', subtitle: '2026-12-17', path: '/schedule' },
      { id: 'n1', kind: 'note', title: 'Ghi chú ăn uống', subtitle: 'ức gà', path: '/' },
      { id: 't1', kind: 'task', title: 'Buổi tập Calisthenics thân trên', subtitle: 'dup', path: '/schedule' },
    ]);
    expect(hits).toHaveLength(1);
    expect(hits[0].id).toBe('t1');
  });

  it('computes average sleep correlation and exposes PWA app shortcuts in manifest.webmanifest', () => {
    const corr = correlateEnergyWithDiscipline(
      [
        { dateKey: '2026-12-10', level: 'high', sleepHours: 8, sleepQuality: 5, updatedAt: '' },
        { dateKey: '2026-12-11', level: 'low', sleepHours: 5.5, sleepQuality: 2, updatedAt: '' },
      ],
      [
        { review_date: '2026-12-10', discipline_pct: 92 },
        { review_date: '2026-12-11', discipline_pct: 58 },
      ],
    );
    expect(corr.avgSleepHours).toBe(6.8);
    expect(corr.sleepInsight).toContain('92%');
    expect(corr.sleepInsight).toContain('58%');

    const manifestRaw = fs.readFileSync(
      path.resolve(__dirname, '..', 'public/manifest.webmanifest'),
      'utf8',
    );
    const manifest = JSON.parse(manifestRaw) as { shortcuts?: { url: string }[] };
    expect(manifest.shortcuts?.map((s) => s.url)).toEqual([
      '/finance?action=quick-expense',
      '/?action=quick-task',
      '/focus',
    ]);
  });
});
