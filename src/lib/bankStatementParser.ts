import type { ExpenseCategoryRecord, TransactionKind, TransactionRecord } from './domainTypes';
import { formatLocalDateKey } from './timezone';

export interface ParsedBankMovement {
  externalId: string;
  institution: string;
  kind: TransactionKind;
  amount: number;
  reportedBalance: number | null;
  note: string;
  occurredAt: string;
  categoryId: string | null;
}

export interface BalanceReconciliationResult {
  diff: number;
  isMatched: boolean;
  statusText: string;
}

const EXPENSE_HINTS: readonly { kws: readonly string[]; target: string }[] = [
  { kws: ['grabfood', 'shopeefood', 'coffee', 'cafe', 'cà phê', 'phở', 'bún', 'cơm', 'highlands', 'katinat', 'ăn', 'trà sữa', 'siêu thị', 'winmart', 'coopmart'], target: 'ăn uống' },
  { kws: ['grab', 'xanh sm', 'taxi', 'petrolimex', 'xăng', 'gửi xe', 'vetc', 'epass'], target: 'di chuyển' },
  { kws: ['evn', 'tiền điện', 'điện lực', 'nước', 'fpt', 'vnpt', 'viettel', 'internet', 'wifi', 'hóa đơn'], target: 'hóa đơn' },
  { kws: ['tiền nhà', 'thuê nhà', 'phòng trọ', 'chung cư'], target: 'nhà ở' },
  { kws: ['gym', 'thể thao', 'citigym', 'california', 'tập'], target: 'tập luyện' },
  { kws: ['nhà thuốc', 'long châu', 'pharmacity', 'bệnh viện', 'khám', 'thuốc'], target: 'sức khỏe' },
  { kws: ['fahasa', 'tiki', 'sách', 'học phí', 'khóa học', 'udemy'], target: 'học tập' },
  { kws: ['shopee', 'lazada', 'tiktok shop', 'mua sắm', 'cá nhân'], target: 'cá nhân' },
];

const INCOME_HINTS: readonly { kws: readonly string[]; target: string }[] = [
  { kws: ['lương', 'luong', 'salary'], target: 'lương' },
  { kws: ['thưởng', 'thuong', 'freelance', 'hoàn tiền', 'cashback'], target: 'thu nhập phụ' },
  { kws: ['chuyển khoản', 'chuyen khoan', 'ibft', 'napas', 'nhận tiền'], target: 'chuyển khoản' },
];

const INSTITUTIONS: readonly [string, RegExp][] = [
  ['MoMo', /momo/i], ['ZaloPay', /zalopay/i], ['VNPay', /vnpay/i], ['ShopeePay', /shopeepay/i],
  ['Viettel Money', /viettel\s*money|viettelpay|vtpay/i],
  ['Vietcombank', /vietcombank|vcb/i], ['Techcombank', /techcombank|tcb/i], ['MB Bank', /mbbank|\bmb\b/i],
  ['ACB', /\bacb\b/i], ['BIDV', /bidv/i], ['TPBank', /tpbank/i], ['VPBank', /vpbank/i], ['VietinBank', /vietinbank|\bctg\b/i],
  ['Agribank', /agribank/i], ['Sacombank', /sacombank/i], ['VIB', /\bvib\b|myvib/i], ['Cake', /\bcake\b/i],
];

const OTP_SECURITY_RX =
  /\b(?:otp|smart\s*otp|soft\s*otp|cvv|password|verification\s*code)\b|(?:mã\s*xác\s*thực|ma\s*xac\s*thuc|mã\s*pin|ma\s*pin|mật\s*khẩu|mat\s*khau|mã\s*kích\s*hoạt|ma\s*kich\s*hoat|mã\s*bảo\s*mật|ma\s*bao\s*mat)/i;

export function isOtpOrSecurityNotification(text: string): boolean {
  return OTP_SECURITY_RX.test(text);
}

function quickHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function parseVndNumberAllowZero(raw: string): number | null {
  const cleaned = raw.replace(/\s+/g, '').replace(/(?:vnd|vnđ|đ|d)$/i, '').replace(/[.,]00$/, '');
  const digits = cleaned.replace(/[^\d]/g, '');
  if (!digits) return null;
  const num = Number(digits);
  return Number.isSafeInteger(num) && num >= 0 ? num : null;
}

function parseVndNumber(raw: string): number {
  const val = parseVndNumberAllowZero(raw);
  return val !== null && val > 0 ? val : 0;
}

function escapeBankRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function detectInstitution(line: string): string {
  for (const [name, rx] of INSTITUTIONS) {
    if (rx.test(line)) return name;
  }
  return 'Ngân hàng';
}

function matchCategory(
  note: string,
  kind: TransactionKind,
  categories: Pick<ExpenseCategoryRecord, 'id' | 'name' | 'kind'>[],
): string | null {
  const lower = note.toLowerCase();
  const pool = categories.filter((c) => c.kind === kind);
  for (const h of kind === 'income' ? INCOME_HINTS : EXPENSE_HINTS) {
    if (
      h.kws.some((kw) =>
        new RegExp(`(?:^|[\\s,.;:()\\-_/\\[\\]])${escapeBankRegex(kw)}(?=$|[\\s,.;:()\\-_/\\[\\]])`, 'i').test(lower),
      )
    ) {
      const hit = pool.find((c) => c.name.toLowerCase().includes(h.target));
      if (hit) return hit.id;
    }
  }
  return null;
}

function extractDateIso(line: string, fallbackIso: string): string {
  const dmy = /(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(line);
  if (dmy) {
    const d = dmy[1].padStart(2, '0');
    const m = dmy[2].padStart(2, '0');
    const hh = (dmy[4] ?? '09').padStart(2, '0');
    return `${dmy[3]}-${m}-${d}T${hh}:${dmy[5] ?? '00'}:${dmy[6] ?? '00'}+07:00`;
  }
  const ymd = /(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(line);
  if (ymd) {
    const m = ymd[2].padStart(2, '0');
    const d = ymd[3].padStart(2, '0');
    const hh = (ymd[4] ?? '09').padStart(2, '0');
    return `${ymd[1]}-${m}-${d}T${hh}:${ymd[5] ?? '00'}:${ymd[6] ?? '00'}+07:00`;
  }
  return fallbackIso;
}

export function parseVietnameseBankNotifications(
  rawText: string,
  categories: Pick<ExpenseCategoryRecord, 'id' | 'name' | 'kind'>[] = [],
  nowIso: string = new Date().toISOString(),
): ParsedBankMovement[] {
  const blocks = rawText.split(/\r?\n+/).map((l) => l.trim()).filter((l) => l.length >= 8);
  const results: ParsedBankMovement[] = [];

  for (const line of blocks) {
    if (isOtpOrSecurityNotification(line)) continue;
    const institution = detectInstitution(line);
    const signedMatch = /([+-])\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,12})(?:\s*(?:vnd|vnđ|đ))?/i.exec(line);
    const phraseMatch =
      /(?:thanh toán|chi tiêu|trừ|chuyển tiền|chuyển khoản đi|nhận được|nhận tiền|cộng|nạp tiền)[^0-9]{0,20}(\d{1,3}(?:[.,]\d{3})+|\d{4,12})\s*(?:vnd|vnđ|đ)?/i.exec(
        line,
      );

    let kind: TransactionKind | null = null;
    let amount = 0;
    if (signedMatch) {
      kind = signedMatch[1] === '+' ? 'income' : 'expense';
      amount = parseVndNumber(signedMatch[2]);
    } else if (phraseMatch) {
      kind = /(?:nhận được|nhận tiền|cộng|hoàn tiền|được chuyển)/i.test(line) ? 'income' : 'expense';
      amount = parseVndNumber(phraseMatch[1]);
    }
    if (!kind || amount <= 0 || amount > 50_000_000_000) continue;

    const balMatch = /(?<![\p{L}\p{N}])(?:số dư(?:\s+hiện tại|\s+khả dụng)?|so du|sd)(?![\p{L}\p{N}])\s*[:.]?\s*([+-]?\d{1,3}(?:[.,]\d{3})+|[+-]?\d{1,12})(?![.,]\d)(?=\s*(?:vn[dđ]|đ|d(?![\p{L}\p{N}])|[.,;]|$))/iu.exec(line);
    const reportedBalance = balMatch ? parseVndNumberAllowZero(balMatch[1]) : null;
    const refMatch = /(?<![\p{L}\p{N}])(?:nd|nội dung|noi dung|ref|mô tả|lời nhắn|tại)(?![\p{L}\p{N}])\s*[:.]?\s*(.+)$/iu.exec(line);
    const rawNote = refMatch ? refMatch[1].trim() : line;
    const note = `[${institution}] ${rawNote.replace(/\s+/g, ' ').slice(0, 180)}`;
    const occurredAt = extractDateIso(line, nowIso);
    const externalId = `sms:${quickHash(`${institution}|${kind}|${amount}|${occurredAt.slice(0, 10)}|${rawNote.toLowerCase().slice(0, 40)}`)}`;

    results.push({
      externalId,
      institution,
      kind,
      amount,
      reportedBalance,
      note,
      occurredAt,
      categoryId: matchCategory(note, kind, categories),
    });
  }
  return results;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i += 1; }
      else inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

export function parseBankStatementCsv(
  csvText: string,
  categories: Pick<ExpenseCategoryRecord, 'id' | 'name' | 'kind'>[] = [],
  institution: string = 'Sao kê',
): ParsedBankMovement[] {
  const lines = csvText.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const delimiter = lines[0].includes('\t') ? '\t' : lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase().trim());
  const usedCols = new Set<number>();
  const findCol = (patterns: RegExp[]) => {
    const idx = headers.findIndex((h, i) => !usedCols.has(i) && patterns.some((rx) => rx.test(h)));
    if (idx >= 0) usedCols.add(idx);
    return idx;
  };

  const dateCol = findCol([/ngày|ngay|\bdate\b|thời gian|\btime\b/]);
  const balCol = findCol([/số dư|so du|\bbalance\b/]);
  const descCol = findCol([/nội dung|noi dung|diễn giải|dien giai|\bdescription\b|ghi chú|mô tả|chi tiết/]);
  const refCol = findCol([/mã gd|ma gd|\bref\b|\btrace\b|^id$/]);
  const debitCol = findCol([/ghi nợ|ghi no|\bdebit\b|\bchi tiêu\b|^chi$|rút|tiền ra|\bmoney out\b|\bcash out\b/]);
  const creditCol = findCol([/ghi có|ghi co|\bcredit\b|\bthu nhập\b|^thu$|tiền vào|\bmoney in\b|\bcash in\b/]);
  const amountCol = findCol([/số tiền|so tien|\bamount\b/]);
  const nowIso = new Date().toISOString();
  const results: ParsedBankMovement[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i], delimiter);
    if (cols.length < 2) continue;

    let kind: TransactionKind | null = null;
    let amount = 0;
    if (debitCol >= 0 || creditCol >= 0) {
      const deb = debitCol >= 0 ? parseVndNumber(cols[debitCol] ?? '') : 0;
      const cre = creditCol >= 0 ? parseVndNumber(cols[creditCol] ?? '') : 0;
      if (cre > 0) { kind = 'income'; amount = cre; }
      else if (deb > 0) { kind = 'expense'; amount = deb; }
    } else if (amountCol >= 0) {
      const raw = (cols[amountCol] ?? '').trim();
      const val = parseVndNumber(raw);
      if (val > 0) { kind = raw.startsWith('-') ? 'expense' : 'income'; amount = val; }
    }
    if (!kind || amount <= 0 || amount > 50_000_000_000) continue;

    const desc = (descCol >= 0 ? cols[descCol] : '') || 'Giao dịch sao kê';
    const occurredAt = dateCol >= 0 ? extractDateIso(cols[dateCol] ?? '', nowIso) : nowIso;
    const reportedBalance = balCol >= 0 ? parseVndNumberAllowZero(cols[balCol] ?? '') : null;
    const ref = refCol >= 0 ? (cols[refCol] ?? '').trim() : '';
    const note = `[${institution}] ${desc.replace(/\s+/g, ' ').slice(0, 180)}`;
    const externalId = ref
      ? `csv:${ref}`
      : `csv:${quickHash(`${kind}|${amount}|${occurredAt.slice(0, 10)}|${desc.toLowerCase().slice(0, 40)}`)}`;

    results.push({
      externalId,
      institution,
      kind,
      amount,
      reportedBalance,
      note,
      occurredAt,
      categoryId: matchCategory(note, kind, categories),
    });
  }
  return results;
}

function toLocalDayKey(iso: string): string {
  const parsed = new Date(iso);
  if (!Number.isNaN(parsed.getTime())) return formatLocalDateKey(parsed);
  return String(iso).slice(0, 10);
}

export function filterDuplicateMovements(
  parsed: ParsedBankMovement[],
  existingTransactions: Pick<TransactionRecord, 'kind' | 'amount' | 'occurred_at' | 'note'>[],
): { unique: ParsedBankMovement[]; duplicateCount: number } {
  const existingKeys = new Set<string>();
  for (const tx of existingTransactions) {
    const day = toLocalDayKey(tx.occurred_at);
    const normNote = (tx.note ?? '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 32);
    existingKeys.add(`${tx.kind}|${Math.round(Number(tx.amount))}|${day}|${normNote}`);
  }
  const seenBatch = new Set<string>();
  const unique: ParsedBankMovement[] = [];
  let duplicateCount = 0;

  for (const item of parsed) {
    const day = toLocalDayKey(item.occurredAt);
    const normNote = item.note.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 32);
    const sig = `${item.kind}|${Math.round(item.amount)}|${day}|${normNote}`;
    if (existingKeys.has(sig) || seenBatch.has(item.externalId) || seenBatch.has(sig)) {
      duplicateCount += 1;
      continue;
    }
    seenBatch.add(item.externalId);
    seenBatch.add(sig);
    unique.push(item);
  }
  return { unique, duplicateCount };
}

export function computeBalanceReconciliation(
  walletBalance: number,
  reportedBalance: number | null,
): BalanceReconciliationResult | null {
  if (reportedBalance === null || !Number.isFinite(reportedBalance)) return null;
  const diff = Math.round(reportedBalance - walletBalance);
  if (diff === 0) return { diff: 0, isMatched: true, statusText: 'Khớp chính xác 100% với số dư thực tế ngân hàng.' };
  const absText = Math.abs(diff).toLocaleString('vi-VN');
  return {
    diff,
    isMatched: false,
    statusText:
      diff > 0
        ? `Số dư ngân hàng cao hơn ví NovaLife +${absText} đ (có thể thiếu giao dịch thu hoặc cần cập nhật số dư đầu).`
        : `Số dư ngân hàng thấp hơn ví NovaLife -${absText} đ (có thể còn khoản chi chưa ghi nhận).`,
  };
}
