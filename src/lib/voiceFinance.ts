import type { ExpenseCategoryRecord, TransactionKind, WalletRecord, WalletType } from './domainTypes';

export interface ParsedVoiceFinanceResult {
  amount: number;
  kind: TransactionKind;
  categoryId: string | null;
  walletId: string | null;
  note: string;
}

const INCOME_KEYWORDS = [
  'lương', 'luong', 'thu nhập', 'thu nhap', 'nhận tiền', 'nhan tien',
  'thưởng', 'thuong', 'tiền vào', 'tien vao', 'bán được', 'ban duoc', 'thu về', 'thu ve',
];

const EXPENSE_CATEGORY_HINTS: readonly { keywords: readonly string[]; catName: string }[] = [
  { keywords: ['ăn', 'cơm', 'phở', 'bún', 'bánh', 'trà', 'cà phê', 'cafe', 'coffee', 'uống', 'nhậu', 'siêu thị', 'đồ ăn', 'bữa'], catName: 'ăn uống' },
  { keywords: ['xăng', 'grab', 'xanh sm', 'taxi', 'gửi xe', 'vé xe', 'di chuyển', 'đổ xăng'], catName: 'di chuyển' },
  { keywords: ['tiền nhà', 'thuê nhà', 'thuê trọ', 'phòng trọ', 'nhà ở', 'chung cư'], catName: 'nhà ở' },
  { keywords: ['tiền điện', 'tiền nước', 'wifi', 'internet', 'hóa đơn', 'cước', '4g'], catName: 'hóa đơn' },
  { keywords: ['sách', 'khóa học', 'tài liệu', 'học phí', 'học tập'], catName: 'học tập' },
  { keywords: ['thuốc', 'khám', 'y tế', 'vitamin', 'sức khỏe', 'nha khoa'], catName: 'sức khỏe' },
  { keywords: ['gym', 'thể thao', 'chạy bộ', 'cầu lông', 'whey', 'tập luyện', 'calisthenics'], catName: 'tập luyện' },
  { keywords: ['cá nhân', 'cắt tóc', 'quần áo', 'giày', 'mỹ phẩm', 'mua sắm', 'giải trí', 'xem phim'], catName: 'cá nhân' },
];

const INCOME_CATEGORY_HINTS: readonly { keywords: readonly string[]; catName: string }[] = [
  { keywords: ['tiền mặt', 'tien mat'], catName: 'tiền mặt' },
  { keywords: ['chuyển khoản', 'chuyen khoan', 'momo', 'zalopay', 'ngân hàng'], catName: 'chuyển khoản' },
  { keywords: ['lương', 'luong'], catName: 'lương' },
  { keywords: ['thưởng', 'freelance', 'thu nhập phụ', 'bán được'], catName: 'thu nhập phụ' },
  { keywords: ['thu nhập chính'], catName: 'thu nhập chính' },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsAnyKeyword(lowerText: string, keywords: readonly string[]): boolean {
  return keywords.some((kw) => {
    const pattern = new RegExp(`(?:^|[\\s,.;:()\\-_/])${escapeRegex(kw)}(?=$|[\\s,.;:()\\-_/])`, 'i');
    return pattern.test(lowerText);
  });
}

export function extractVietnameseAmount(raw: string): number {
  const text = raw.toLowerCase().trim();
  if (!text) return 0;

  // "2 triệu rưỡi"
  const trHalf = /(\d+)\s*(?:triệu|tr)\s*(?:rưỡi|ruoi)/i.exec(text);
  if (trHalf) return Math.round((Number(trHalf[1]) + 0.5) * 1_000_000);

  // "2 triệu 500k" / "2 triệu 500 nghìn"
  const trWithK = /(\d+)\s*(?:triệu|tr)\s*(\d{1,3})\s*(?:k|nghìn|nghin|ngàn|ngan)\b/i.exec(text);
  if (trWithK) {
    return Math.round(Number(trWithK[1]) * 1_000_000 + Number(trWithK[2]) * 1_000);
  }

  // "1tr5" / "2 triệu 5" / "1tr25" / "15 tr 250"
  const trShort = /(\d+)\s*(?:triệu|tr)\s*(\d{1,3})\b/i.exec(text);
  if (trShort) {
    const divisor = 10 ** trShort[2].length;
    const frac = Number(trShort[2]) / divisor;
    return Math.round((Number(trShort[1]) + frac) * 1_000_000);
  }

  const trDec = /(\d+(?:[.,]\d+)?)\s*(?:triệu|tr)\b/i.exec(text);
  if (trDec) {
    const val = Number(trDec[1].replace(',', '.'));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 1_000_000);
  }

  // "45k" / "45 nghìn" / "45 ngàn" / "45.5k"
  const kMatch = /(\d+(?:[.,]\d+)?)\s*(?:k|nghìn|nghin|ngàn|ngan)\b/i.exec(text);
  if (kMatch) {
    const val = Number(kMatch[1].replace(',', '.'));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 1_000);
  }

  // Plain numbers like "120.000", "50,000", "45000"
  const plainMatch = /\b(\d{1,3}(?:[.,]\d{3})+|\d{4,10})\b/.exec(text);
  if (plainMatch) {
    const digits = plainMatch[1].replace(/[.,]/g, '');
    const val = Number(digits);
    if (Number.isSafeInteger(val) && val > 0) return val;
  }

  return 0;
}

function detectWalletTypeHint(lowerText: string): WalletType | null {
  if (containsAnyKeyword(lowerText, ['tiền mặt', 'tien mat', 'ví tiền mặt'])) return 'cash';
  if (containsAnyKeyword(lowerText, ['momo', 'zalopay', 'vnpay', 'shopeepay', 'ví điện tử', 'vi dien tu'])) return 'ewallet';
  if (containsAnyKeyword(lowerText, ['ngân hàng', 'ngan hang', 'bank', 'chuyển khoản', 'chuyen khoan', 'vcb', 'tcb', 'mb', 'acb', 'bidv', 'techcombank'])) {
    return 'bank';
  }
  return null;
}

export function parseVietnameseFinanceSpeech(
  rawText: string,
  categories: Pick<ExpenseCategoryRecord, 'id' | 'name' | 'kind'>[],
  wallets: Pick<WalletRecord, 'id' | 'name' | 'wallet_type'>[],
): ParsedVoiceFinanceResult {
  const clean = rawText.trim();
  const lower = clean.toLowerCase();
  const amount = extractVietnameseAmount(clean);
  const kind: TransactionKind = containsAnyKeyword(lower, INCOME_KEYWORDS) ? 'income' : 'expense';
  const kindCats = categories.filter((c) => c.kind === kind);

  // Match category directly by exact name first, then keyword map
  let matchedCat =
    kindCats.find((c) => lower.includes(c.name.toLowerCase())) ?? null;

  if (!matchedCat) {
    const hints = kind === 'income' ? INCOME_CATEGORY_HINTS : EXPENSE_CATEGORY_HINTS;
    for (const hint of hints) {
      if (containsAnyKeyword(lower, hint.keywords)) {
        const found = kindCats.find((c) => c.name.toLowerCase().includes(hint.catName));
        if (found) {
          matchedCat = found;
          break;
        }
      }
    }
  }

  // Match wallet by exact name first, then wallet type keyword
  let matchedWallet =
    wallets.find((w) => lower.includes(w.name.toLowerCase())) ?? null;
  if (!matchedWallet) {
    const hintType = detectWalletTypeHint(lower);
    if (hintType) {
      matchedWallet = wallets.find((w) => w.wallet_type === hintType) ?? null;
    }
  }

  const cleanedNote = clean
    .replace(/\b\d+\s*(?:triệu|tr)\s*(?:rưỡi|ruoi)\b/gi, '')
    .replace(/\b\d+\s*(?:triệu|tr)\s*\d{1,3}\s*(?:k|nghìn|nghin|ngàn|ngan)?\b/gi, '')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:triệu|tr|k|nghìn|nghin|ngàn|ngan)\b/gi, '')
    .replace(/\b\d{1,3}(?:[.,]\d{3})+\b/g, '')
    .replace(/\b\d{4,10}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    amount,
    kind,
    categoryId: matchedCat?.id ?? null,
    walletId: matchedWallet?.id ?? null,
    note: cleanedNote || clean.slice(0, 80),
  };
}

const ALLOWED_RECEIPT_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RECEIPT_BYTES = 12 * 1024 * 1024;

export async function compressReceiptImageToBase64(file: File): Promise<{
  base64: string;
  mimeType: 'image/jpeg';
}> {
  const mime = (file.type || '').toLowerCase().trim();
  const hasAllowedExt = /\.(?:jpe?g|png|webp)$/i.test(file.name || '');
  if (!ALLOWED_RECEIPT_MIMES.has(mime) && !(mime === '' && hasAllowedExt)) {
    throw new Error('Chỉ hỗ trợ ảnh hóa đơn JPG, PNG hoặc WebP.');
  }
  if (file.size <= 0 || file.size > MAX_RECEIPT_BYTES) {
    throw new Error('Ảnh hóa đơn phải nhỏ hơn 12 MB.');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không đọc được ảnh hóa đơn.'));
      el.src = bitmapUrl;
    });

    const maxEdge = 1024;
    const scale = Math.min(1, maxEdge / Math.max(1, img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh hóa đơn.');
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    const base64 = dataUrl.split(',')[1] ?? '';
    if (!base64) throw new Error('Không mã hóa được ảnh hóa đơn.');
    return { base64, mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export interface ReceiptScanSuggestion {
  amount: number;
  kind: TransactionKind;
  categoryHint: string;
  note: string;
  products?: string[];
}

function extractReceiptProductNames(obj: Record<string, unknown>): string[] {
  const candidates = [
    obj.products,
    obj.items,
    obj.product_names,
    obj.productNames,
    obj.product_name,
    obj.productName,
  ];
  const rawNames: string[] = [];

  for (const source of candidates) {
    if (Array.isArray(source)) {
      for (const entry of source) {
        if (typeof entry === 'string') {
          rawNames.push(entry);
        } else if (entry && typeof entry === 'object') {
          const rec = entry as Record<string, unknown>;
          const label = rec.name ?? rec.title ?? rec.product ?? rec.item ?? rec.label;
          if (typeof label === 'string') rawNames.push(label);
        }
      }
      if (rawNames.length > 0) break;
    } else if (typeof source === 'string' && source.trim()) {
      for (const part of source.split(/[,;\n]+/)) {
        rawNames.push(part);
      }
      if (rawNames.length > 0) break;
    }
  }

  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of rawNames) {
    const normalized = item.replace(/\s+/g, ' ').trim();
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(normalized);
    if (cleaned.length >= 12) break;
  }
  return cleaned;
}

function parseReceiptAmount(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
  }
  const str = String(raw ?? '').trim().replace(/\s+/g, '').replace(/(?:vnd|vnđ|đ|d)$/i, '');
  if (!str) return 0;
  // Strip trailing .00 or ,00 decimal cents, then remove Vietnamese thousand separators
  const withoutCents = str.replace(/[.,]00$/, '');
  const digits = withoutCents.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const num = Number(digits);
  return Number.isSafeInteger(num) && num > 0 ? num : 0;
}

/**
 * Parses Gemini receipt JSON and automatically builds a concise note containing extracted product names.
 */
export function parseReceiptAiJson(rawText: string): ReceiptScanSuggestion | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(rawText);
  const candidate = (fenced ? fenced[1] : rawText).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const obj = JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
    const amount = parseReceiptAmount(obj.amount);
    const kind: TransactionKind = obj.kind === 'income' ? 'income' : 'expense';
    const categoryHint = typeof obj.category === 'string' ? obj.category.trim() : '';
    const rawNote = typeof obj.note === 'string' ? obj.note.replace(/\s+/g, ' ').trim() : '';
    const products = extractReceiptProductNames(obj);

    let note = rawNote.slice(0, 240);
    if (products.length > 0) {
      const productList = products.join(', ');
      if (!rawNote) {
        note = productList.slice(0, 240);
      } else if (!rawNote.toLowerCase().includes(products[0].toLowerCase())) {
        note = `${productList} - ${rawNote}`.slice(0, 240);
      }
    }

    if (amount <= 0 && !note && products.length === 0) return null;
    const result: ReceiptScanSuggestion = { amount, kind, categoryHint, note };
    if (products.length > 0) {
      result.products = products;
    }
    return result;
  } catch {
    return null;
  }
}
