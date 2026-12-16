import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleCors, jsonResponse } from '../_shared/cors.ts';

const MAX_BODY_BYTES = 32_768;
const MAX_AMOUNT_VND = 50_000_000_000;
const RATE_LIMIT_PER_MINUTE = 30;
const HMAC_REPLAY_WINDOW_SEC = 300;

interface NormalizedMovement {
  externalId: string;
  kind: 'income' | 'expense';
  amount: number;
  reportedBalance: number | null;
  description: string;
  occurredAt: string;
}

interface LinkRow {
  id: string;
  user_id: string;
  wallet_id: string;
  provider: 'sepay' | 'casso' | 'custom_hmac';
  institution_name: string;
  secret_hash: string;
  is_active: boolean;
}

const bytesToHex = (bytes: Uint8Array) =>
  Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256Hex(input: string): Promise<string> {
  return bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))));
}

async function hmacSha256Hex(keyText: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(keyText), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return bytesToHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))));
}

function parseIsoOrNow(raw: unknown): string {
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw.includes('T') ? raw.trim() : raw.trim().replace(' ', 'T'));
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  return new Date().toISOString();
}

function parseMovements(payload: Record<string, unknown>, provider: string): NormalizedMovement[] {
  const out: NormalizedMovement[] = [];
  if (Array.isArray(payload.data)) {
    for (const item of payload.data) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const rawAmt = Number(row.amount);
      const amount = Math.round(Math.abs(rawAmt));
      const extId = String(row.tid ?? row.id ?? '').trim();
      if (!Number.isFinite(rawAmt) || rawAmt === 0 || amount <= 0 || amount > MAX_AMOUNT_VND || !extId) continue;
      const bal = Number(row.cusum_balance);
      out.push({
        externalId: `casso:${extId}`.slice(0, 150),
        kind: rawAmt > 0 ? 'income' : 'expense',
        amount,
        reportedBalance: Number.isFinite(bal) ? Math.round(bal) : null,
        description: String(row.description ?? '').trim().slice(0, 240),
        occurredAt: parseIsoOrNow(row.when),
      });
    }
    return out;
  }

  if (payload.transferAmount !== undefined && payload.transferType !== undefined) {
    const amount = Math.round(Math.abs(Number(payload.transferAmount)));
    if (Number.isFinite(amount) && amount > 0 && amount <= MAX_AMOUNT_VND) {
      const ref = String(payload.referenceCode ?? payload.id ?? Date.now()).trim();
      const bal = Number(payload.accumulated);
      out.push({
        externalId: `sepay:${ref}`.slice(0, 150),
        kind: String(payload.transferType).toLowerCase() === 'in' ? 'income' : 'expense',
        amount,
        reportedBalance: Number.isFinite(bal) ? Math.round(bal) : null,
        description: String(payload.content ?? payload.description ?? '').trim().slice(0, 240),
        occurredAt: parseIsoOrNow(payload.transactionDate),
      });
    }
    return out;
  }

  const rawAmt = Number(payload.amount);
  const extId = String(payload.external_id ?? payload.id ?? '').trim();
  if (Number.isFinite(rawAmt) && rawAmt > 0 && rawAmt <= MAX_AMOUNT_VND && extId) {
    const kindRaw = String(payload.kind ?? '').toLowerCase();
    const bal = Number(payload.balance);
    out.push({
      externalId: `${provider}:${extId}`.slice(0, 150),
      kind: kindRaw === 'income' || kindRaw === 'in' ? 'income' : 'expense',
      amount: Math.round(rawAmt),
      reportedBalance: Number.isFinite(bal) ? Math.round(bal) : null,
      description: String(payload.note ?? payload.description ?? '').trim().slice(0, 240),
      occurredAt: parseIsoOrNow(payload.occurred_at),
    });
  }
  return out;
}

function matchCategoryId(
  description: string,
  kind: 'income' | 'expense',
  categories: { id: string; name: string; kind: string }[],
): string | null {
  const lower = description.toLowerCase();
  const pool = categories.filter((c) => c.kind === kind);
  const hints: [string[], string][] =
    kind === 'income'
      ? [[['luong', 'lương', 'salary'], 'lương'], [['thuong', 'thưởng', 'freelance'], 'thu nhập phụ'], [['chuyen khoan', 'chuyển khoản', 'ck', 'ibft', 'napas'], 'chuyển khoản']]
      : [
          [['grabfood', 'shopeefood', 'coffee', 'cafe', 'phở', 'cơm', 'highlands', 'katinat'], 'ăn uống'],
          [['grab', 'xanh sm', 'petrolimex', 'xăng', 'xang', 'vetc'], 'di chuyển'],
          [['evn', 'tien dien', 'điện', 'nuoc', 'nước', 'fpt', 'vnpt', 'viettel', 'internet'], 'hóa đơn'],
          [['phong tro', 'thuê nhà', 'chung cu'], 'nhà ở'],
          [['gym', 'citigym', 'the thao'], 'tập luyện'],
          [['nha thuoc', 'long chau', 'pharmacity', 'benh vien'], 'sức khỏe'],
          [['fahasa', 'tiki', 'udemy', 'hoc phi'], 'học tập'],
        ];
  for (const [kws, target] of hints) {
    if (kws.some((kw) => lower.includes(kw))) {
      const hit = pool.find((c) => c.name.toLowerCase().includes(target));
      if (hit) return hit.id;
    }
  }
  return null;
}

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return jsonResponse({ error: 'Method Not Allowed' }, 405);

  const rawBody = await req.text();
  if (!rawBody || new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'Payload trống hoặc vượt quá giới hạn 32 KB.' }, 413);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceKey) return jsonResponse({ error: 'Thiếu cấu hình máy chủ Supabase.' }, 500);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const linkIdHeader = (req.headers.get('x-novalife-link-id') ?? '').trim();
  const tsHeader = (req.headers.get('x-novalife-timestamp') ?? '').trim();
  const sigHeader = (req.headers.get('x-novalife-signature') ?? '').trim().toLowerCase();
  const authHeader = (req.headers.get('authorization') ?? '').trim();
  const secureTokenHeader = (req.headers.get('x-secure-token') ?? '').trim();

  let matchedLink: LinkRow | null = null;
  if (linkIdHeader && tsHeader && sigHeader) {
    const tsSec = Number(tsHeader);
    if (!Number.isFinite(tsSec) || Math.abs(Math.floor(Date.now() / 1000) - tsSec) > HMAC_REPLAY_WINDOW_SEC) {
      return jsonResponse({ error: 'Dấu thời gian chữ ký HMAC đã hết hạn (quá 5 phút).' }, 401);
    }
    const { data: link } = await admin
      .from('bank_sync_links')
      .select('id, user_id, wallet_id, provider, institution_name, secret_hash, is_active')
      .eq('id', linkIdHeader)
      .eq('is_active', true)
      .maybeSingle();
    if (!link) return jsonResponse({ error: 'Liên kết không hợp lệ hoặc đã bị tắt.' }, 401);
    const expectedSig = await hmacSha256Hex(String(link.secret_hash), `${tsHeader}.${rawBody}`);
    if (!constantTimeEqual(expectedSig, sigHeader)) return jsonResponse({ error: 'Chữ ký HMAC-SHA256 không hợp lệ.' }, 401);
    matchedLink = link as LinkRow;
  } else {
    const rawToken = secureTokenHeader || authHeader.replace(/^(?:Bearer|Apikey)\s+/i, '').trim();
    if (!rawToken || rawToken.length < 16) return jsonResponse({ error: 'Thiếu khóa xác thực Webhook hợp lệ.' }, 401);
    const candidateHash = await sha256Hex(rawToken);
    const { data: link } = await admin
      .from('bank_sync_links')
      .select('id, user_id, wallet_id, provider, institution_name, secret_hash, is_active')
      .eq('secret_hash', candidateHash)
      .eq('is_active', true)
      .maybeSingle();
    if (!link || !constantTimeEqual(String(link.secret_hash), candidateHash)) {
      return jsonResponse({ error: 'Khóa xác thực không khớp hoặc liên kết đã bị ngắt.' }, 401);
    }
    matchedLink = link as LinkRow;
  }

  const oneMinAgo = new Date(Date.now() - 60_000).toISOString();
  const { count: recentCount } = await admin
    .from('bank_sync_events')
    .select('id', { count: 'exact', head: true })
    .eq('link_id', matchedLink.id)
    .gte('received_at', oneMinAgo);
  if ((recentCount ?? 0) >= RATE_LIMIT_PER_MINUTE) {
    return jsonResponse({ error: 'Vượt quá giới hạn tần suất (30 giao dịch/phút).' }, 429);
  }

  let parsedJson: Record<string, unknown>;
  try { parsedJson = JSON.parse(rawBody) as Record<string, unknown>; }
  catch { return jsonResponse({ error: 'Dữ liệu JSON không hợp lệ.' }, 400); }

  const movements = parseMovements(parsedJson, matchedLink.provider);
  if (!movements.length) return jsonResponse({ ok: true, ingested: 0, duplicates: 0 });

  const { data: cats } = await admin.from('expense_categories').select('id, name, kind').eq('user_id', matchedLink.user_id);
  const catList = (cats ?? []) as { id: string; name: string; kind: string }[];

  let ingested = 0;
  let duplicates = 0;
  let latestBalance: number | null = null;

  for (const mv of movements) {
    const { data: dup } = await admin
      .from('bank_sync_events')
      .select('id')
      .eq('user_id', matchedLink.user_id)
      .eq('external_tx_id', mv.externalId)
      .maybeSingle();
    if (dup) { duplicates += 1; continue; }

    const categoryId = matchCategoryId(mv.description, mv.kind, catList);
    const { data: tx, error: txErr } = await admin
      .from('transactions')
      .insert({
        user_id: matchedLink.user_id,
        wallet_id: matchedLink.wallet_id,
        category_id: categoryId,
        kind: mv.kind,
        amount: mv.amount,
        note: `[${matchedLink.institution_name}] ${mv.description || 'Biến động tự động'}`.slice(0, 260),
        occurred_at: mv.occurredAt,
      })
      .select('id')
      .single();
    if (txErr || !tx) continue;

    await admin.from('bank_sync_events').insert({
      user_id: matchedLink.user_id,
      link_id: matchedLink.id,
      transaction_id: tx.id,
      external_tx_id: mv.externalId,
      provider: matchedLink.provider,
      kind: mv.kind,
      amount: mv.amount,
      reported_balance: mv.reportedBalance,
      description: mv.description,
      occurred_at: mv.occurredAt,
    });
    if (mv.reportedBalance !== null) latestBalance = mv.reportedBalance;
    ingested += 1;
  }

  const linkPatch: Record<string, unknown> = { last_synced_at: new Date().toISOString() };
  if (latestBalance !== null) linkPatch.last_observed_balance = latestBalance;
  await admin.from('bank_sync_links').update(linkPatch).eq('id', matchedLink.id);

  return jsonResponse({ ok: true, ingested, duplicates });
});
