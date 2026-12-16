import { describe, expect, it } from 'vitest';
import {
  computeBalanceReconciliation,
  filterDuplicateMovements,
  parseBankStatementCsv,
  parseVietnameseBankNotifications,
} from '../src/lib/bankStatementParser';
import {
  PBKDF2_PIN_ITERATIONS,
  createPinRecord,
  evaluatePinFailure,
  hashPinWithSalt,
  verifyPinRecord,
} from '../src/lib/privacyLock';
import {
  constantTimeEqual,
  decryptLocalJson,
  encryptLocalJson,
  generateWebhookSecret,
  sha256Hex,
  toSafeQrImageSrc,
} from '../src/lib/securityVault';

const SAMPLE_CATS = [
  { id: 'cat-food', name: 'Ăn uống', kind: 'expense' as const },
  { id: 'cat-bill', name: 'Hóa đơn', kind: 'expense' as const },
  { id: 'cat-sal', name: 'Lương', kind: 'income' as const },
  { id: 'cat-ck', name: 'Chuyển khoản', kind: 'income' as const },
];

describe('Maximum security vault, PBKDF2 PIN, and lockout thresholds', () => {
  it('hashes PIN with PBKDF2-SHA256 150k rounds and stays backwards-compatible with legacy SHA-256 PINs', async () => {
    const rec = await createPinRecord('482910');
    expect(rec.algo).toBe('pbkdf2-sha256');
    expect(rec.iterations).toBe(PBKDF2_PIN_ITERATIONS);
    expect(await verifyPinRecord('482910', rec)).toBe(true);
    expect(await verifyPinRecord('000000', rec)).toBe(false);

    // Legacy SHA-256 record without algo field must still verify
    const legacyHash = await hashPinWithSalt('1357', 'aabbccdd11223344');
    expect(await verifyPinRecord('1357', { saltHex: 'aabbccdd11223344', hashHex: legacyHash })).toBe(true);
    expect(await verifyPinRecord('9999', { saltHex: 'aabbccdd11223344', hashHex: legacyHash })).toBe(false);
  });

  it('enforces progressive lockout: 5->5m, 8->30m, 10->emergency wipe', () => {
    const now = 1_700_000_000_000;
    const f4 = evaluatePinFailure(4, now);
    expect(f4.lockDurationMs).toBe(0);
    expect(f4.shouldWipe).toBe(false);

    const f5 = evaluatePinFailure(5, now);
    expect(f5.lockDurationMs).toBe(5 * 60 * 1000);
    expect(f5.lockedUntilMs).toBe(now + 5 * 60 * 1000);
    expect(f5.shouldWipe).toBe(false);

    const f8 = evaluatePinFailure(8, now);
    expect(f8.lockDurationMs).toBe(30 * 60 * 1000);
    expect(f8.shouldWipe).toBe(false);

    const f10 = evaluatePinFailure(10, now);
    expect(f10.shouldWipe).toBe(true);
  });

  it('encrypts and decrypts sensitive local JSON with AES-256-GCM and rejects wrong passphrases', async () => {
    const payload = { wallet: 'Techcombank', secretNote: 'Quỹ dự phòng 50 triệu' };
    const env = await encryptLocalJson('strong-pass-2026', payload);
    expect(env).not.toContain('Techcombank');
    expect(env).toContain('AES-256-GCM');

    const decoded = await decryptLocalJson<typeof payload>('strong-pass-2026', env);
    expect(decoded).toEqual(payload);

    await expect(decryptLocalJson('wrong-pass', env)).rejects.toThrow();
  });

  it('generates 256-bit webhook secrets, hashes consistently, and blocks unsafe QR payloads', async () => {
    const s1 = generateWebhookSecret();
    const s2 = generateWebhookSecret();
    expect(s1.startsWith('nl_wh_')).toBe(true);
    expect(s1.length).toBeGreaterThanOrEqual(45);
    expect(s1).not.toBe(s2);

    const h1 = await sha256Hex(s1);
    expect(h1).toHaveLength(64);
    expect(constantTimeEqual(h1, await sha256Hex(s1))).toBe(true);
    expect(constantTimeEqual(h1, await sha256Hex(s2))).toBe(false);

    expect(toSafeQrImageSrc('<svg xmlns="http://www.w3.org/2000/svg"></svg>')).toContain(
      'data:image/svg+xml',
    );
    const supabaseRawQr = 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg"><path fill="#000"/></svg>';
    const encodedQr = toSafeQrImageSrc(supabaseRawQr);
    expect(encodedQr).not.toBeNull();
    expect(encodedQr?.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(encodedQr?.includes('#')).toBe(false);
    expect(encodedQr?.includes('%23000')).toBe(true);

    expect(toSafeQrImageSrc('<svg onload="alert(1)"></svg>')).toBeNull();
    expect(toSafeQrImageSrc('javascript:alert(1)')).toBeNull();
    expect(toSafeQrImageSrc('data:image/svg+xml,<svg><script>alert(1)</script></svg>')).toBeNull();
  });
});

describe('Read-only Vietnamese bank & e-wallet parser, CSV import, deduplication, and reconciliation', () => {
  it('parses Vietcombank, Techcombank, MB Bank, MoMo, and ZaloPay notifications accurately', () => {
    const sms = [
      'Vietcombank: SD TK 0011xxxx -65,000VND luc 12:15 17/12/2026. SD 8,435,000VND. ND: Thanh toan Highlands Coffee',
      'Techcombank: +15,000,000 VND luc 08:30 05/12/2026. So du: 23,500,000 VND. Noi dung: Tra luong thang 12',
      'MBBank: TK 098xxx GD: -320,000VND luc 17/12/2026 19:00. SD: 4,100,000VND. ND: Thanh toan tien dien EVN',
      'MoMo: Bạn đã thanh toán 45.000đ tại Phở Thìn. Số dư hiện tại: 550.000đ',
      'ZaloPay: Bạn vừa nhận được 200.000đ chuyển khoản từ Nguyễn An. Số dư: 1.200.000đ',
    ].join('\n');

    const parsed = parseVietnameseBankNotifications(sms, SAMPLE_CATS, '2026-12-17T10:00:00Z');
    expect(parsed).toHaveLength(5);

    expect(parsed[0]).toMatchObject({
      institution: 'Vietcombank',
      kind: 'expense',
      amount: 65_000,
      reportedBalance: 8_435_000,
      categoryId: 'cat-food',
    });
    expect(parsed[1]).toMatchObject({
      institution: 'Techcombank',
      kind: 'income',
      amount: 15_000_000,
      reportedBalance: 23_500_000,
      categoryId: 'cat-sal',
    });
    expect(parsed[2]).toMatchObject({
      institution: 'MB Bank',
      kind: 'expense',
      amount: 320_000,
      reportedBalance: 4_100_000,
      categoryId: 'cat-bill',
    });
    expect(parsed[3]).toMatchObject({
      institution: 'MoMo',
      kind: 'expense',
      amount: 45_000,
      reportedBalance: 550_000,
      categoryId: 'cat-food',
    });
    expect(parsed[4]).toMatchObject({
      institution: 'ZaloPay',
      kind: 'income',
      amount: 200_000,
      reportedBalance: 1_200_000,
      categoryId: 'cat-ck',
    });
  });

  it('parses bank CSV statements, filters duplicates, and reconciles balance drift', () => {
    const csv = [
      'Ngày,Ghi nợ,Ghi có,Số dư,Nội dung,Mã GD',
      '17/12/2026,"65,000","","8,435,000","Highlands Coffee",TX1001',
      '17/12/2026,"","500,000","8,935,000","Chuyển khoản hoàn tiền",TX1002',
    ].join('\n');

    const parsed = parseBankStatementCsv(csv, SAMPLE_CATS, 'Vietcombank');
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({ kind: 'expense', amount: 65_000, reportedBalance: 8_435_000 });
    expect(parsed[1]).toMatchObject({ kind: 'income', amount: 500_000, reportedBalance: 8_935_000 });

    const dedup = filterDuplicateMovements(parsed, [
      {
        kind: 'expense',
        amount: 65_000,
        occurred_at: '2026-12-17T09:00:00+07:00',
        note: '[Vietcombank] Highlands Coffee',
      },
    ]);
    expect(dedup.duplicateCount).toBe(1);
    expect(dedup.unique).toHaveLength(1);
    expect(dedup.unique[0].amount).toBe(500_000);

    const exact = computeBalanceReconciliation(8_935_000, 8_935_000);
    expect(exact?.isMatched).toBe(true);
    const drift = computeBalanceReconciliation(9_000_000, 8_935_000);
    expect(drift?.isMatched).toBe(false);
    expect(drift?.diff).toBe(-65_000);
  });
});
