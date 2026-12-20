import type { TaskCategory } from './types';

export type QuickCaptureResult =
  | {
      kind: 'task';
      title: string;
      priority: 1 | 2 | 3 | 4;
      estimatedMinutes: number;
      startTimeHm?: string;
      category: TaskCategory;
    }
  | {
      kind: 'expense' | 'income';
      amount: number;
      note: string;
    }
  | {
      kind: 'note';
      title: string;
      content: string;
      rawTags: string;
    };

export function parseVietnameseShortAmount(token: string): number | null {
  const clean = token.trim().toLowerCase().replace(/(?:vnd|đ|d)$/, '');
  const match = /^(\d+(?:[.,]\d+)?)\s*(tr|triệu|trieu|m|k|nghin|nghìn)?$/i.exec(clean);
  if (!match) return null;

  const rawNum = match[1];
  const unit = (match[2] ?? '').toLowerCase();

  let num: number;
  if (!unit && /^\d{1,3}(?:[.,]\d{3})+$/.test(rawNum)) {
    num = Number(rawNum.replace(/[.,]/g, ''));
  } else {
    num = Number(rawNum.replace(',', '.'));
  }
  if (!Number.isFinite(num) || num <= 0) return null;

  if (unit === 'tr' || unit === 'triệu' || unit === 'trieu' || unit === 'm') {
    return Math.round(num * 1_000_000);
  }
  if (unit === 'k' || unit === 'nghin' || unit === 'nghìn') {
    return Math.round(num * 1_000);
  }
  return Math.round(num);
}

function parseTaskBody(body: string): QuickCaptureResult | null {
  let working = body.trim();
  if (!working) return null;

  let priority: 1 | 2 | 3 | 4 = 2;
  const prioMatch = /\bp([1-4])\b/i.exec(working);
  if (prioMatch) {
    priority = Number(prioMatch[1]) as 1 | 2 | 3 | 4;
    working = working.replace(prioMatch[0], ' ');
  }

  let estimatedMinutes = 30;
  const minMatch = /\b(\d{1,3})\s*(?:p|phút|phut|m|min)\b/i.exec(working);
  if (minMatch) {
    estimatedMinutes = Math.max(5, Math.min(360, Number(minMatch[1])));
    working = working.replace(minMatch[0], ' ');
  }

  let startTimeHm: string | undefined;
  const timeMatch = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(working);
  if (timeMatch) {
    startTimeHm = `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`;
    working = working.replace(timeMatch[0], ' ');
  }

  const title = working.replace(/\s+/g, ' ').trim();
  if (!title) return null;

  return {
    kind: 'task',
    title,
    priority,
    estimatedMinutes,
    startTimeHm,
    category: 'work',
  };
}

function parseFinanceBody(kind: 'expense' | 'income', body: string): QuickCaptureResult | null {
  const parts = body.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;

  let amount: number | null = null;
  let amountIdx = -1;

  // Prefer tokens with explicit currency/unit suffix or thousand separators (e.g. 60k, 1.5tr, 50.000)
  // so quantity numbers like "mua 2 ly cafe 60k" don't capture "2".
  const explicitAmountPattern = /(?:k|tr|triệu|trieu|m|nghin|nghìn|đ|d|vnd)$|\d[.,]\d{3}/i;
  for (let i = 0; i < parts.length; i += 1) {
    if (!explicitAmountPattern.test(parts[i])) continue;
    const parsed = parseVietnameseShortAmount(parts[i]);
    if (parsed !== null && parsed > 0) {
      amount = parsed;
      amountIdx = i;
      break;
    }
  }

  if (amount === null) {
    for (let i = 0; i < parts.length; i += 1) {
      const parsed = parseVietnameseShortAmount(parts[i]);
      if (parsed !== null && parsed > 0) {
        amount = parsed;
        amountIdx = i;
        break;
      }
    }
  }
  if (amount === null) return null;

  const note = parts
    .filter((_, idx) => idx !== amountIdx)
    .join(' ')
    .trim();

  return {
    kind,
    amount,
    note: note || (kind === 'expense' ? 'Chi tiêu nhanh' : 'Thu nhập nhanh'),
  };
}

function parseNoteBody(body: string): QuickCaptureResult | null {
  const trimmed = body.trim();
  if (!trimmed) return null;

  const tags: string[] = [];
  const cleanText = trimmed
    .replace(/#([\p{L}\p{N}_-]+)/gu, (_, tag: string) => {
      tags.push(tag);
      return '';
    })
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanText) return null;
  const title = cleanText.length > 64 ? `${cleanText.slice(0, 61)}...` : cleanText;
  return {
    kind: 'note',
    title,
    content: cleanText,
    rawTags: tags.join(', '),
  };
}

export function parseQuickCaptureCommand(raw: string): QuickCaptureResult | null {
  const text = raw.trim();
  if (!text) return null;

  const prefixMatch = /^(v|viec|việc|c|chi|t|thu|n|note|ghichu)\s*:\s*(.+)$/i.exec(text);
  if (!prefixMatch) {
    return parseTaskBody(text);
  }

  const prefix = prefixMatch[1].toLowerCase();
  const body = prefixMatch[2];

  if (prefix === 'c' || prefix === 'chi') {
    return parseFinanceBody('expense', body);
  }
  if (prefix === 't' || prefix === 'thu') {
    return parseFinanceBody('income', body);
  }
  if (prefix === 'n' || prefix === 'note' || prefix === 'ghichu') {
    return parseNoteBody(body);
  }
  return parseTaskBody(body);
}

export interface GlobalSearchItem {
  id: string;
  kind: 'task' | 'transaction' | 'note' | 'goal';
  title: string;
  subtitle: string;
  path: string;
}

export function searchGlobalItems(
  query: string,
  items: GlobalSearchItem[],
  limit = 12,
): GlobalSearchItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const results: GlobalSearchItem[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const key = `${item.kind}:${item.id}`;
    if (seen.has(key)) continue;
    if (
      item.title.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q)
    ) {
      seen.add(key);
      results.push(item);
      if (results.length >= limit) break;
    }
  }
  return results;
}
