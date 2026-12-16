import { isNavigatorOnline } from '../../lib/offlineSync';
import { appendSecurityAuditLog, generateWebhookSecret, sha256Hex } from '../../lib/securityVault';
import { supabase } from '../../lib/supabase';

export type BankSyncProvider = 'sepay' | 'casso' | 'custom_hmac';

export interface BankSyncLinkRecord {
  id: string;
  user_id: string;
  wallet_id: string;
  provider: BankSyncProvider;
  institution_name: string;
  account_last4: string;
  is_active: boolean;
  last_observed_balance: number | null;
  last_synced_at: string | null;
  created_at: string;
}

export interface BankSyncEventRecord {
  id: string;
  link_id: string | null;
  external_tx_id: string;
  provider: string;
  kind: 'income' | 'expense';
  amount: number;
  reported_balance: number | null;
  description: string;
  occurred_at: string;
  received_at: string;
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /bank_sync_links|bank_sync_events|schema cache/i.test(error.message ?? '')
  );
}

export async function listBankSyncLinks(
  userId: string,
): Promise<{ links: BankSyncLinkRecord[]; schemaMissing: boolean }> {
  if (!supabase || !userId || !isNavigatorOnline()) {
    return { links: [], schemaMissing: false };
  }
  const { data, error } = await supabase
    .from('bank_sync_links')
    .select(
      'id, user_id, wallet_id, provider, institution_name, account_last4, is_active, last_observed_balance, last_synced_at, created_at',
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingTableError(error)) return { links: [], schemaMissing: true };
    throw new Error('Không tải được danh sách liên kết ngân hàng.');
  }
  return {
    links: (data ?? []).map((row) => ({
      ...row,
      last_observed_balance:
        row.last_observed_balance !== null && row.last_observed_balance !== undefined
          ? Number(row.last_observed_balance)
          : null,
    })) as BankSyncLinkRecord[],
    schemaMissing: false,
  };
}

export async function listRecentBankSyncEvents(
  userId: string,
  limit: number = 12,
): Promise<BankSyncEventRecord[]> {
  if (!supabase || !userId || !isNavigatorOnline()) return [];
  const { data, error } = await supabase
    .from('bank_sync_events')
    .select(
      'id, link_id, external_tx_id, provider, kind, amount, reported_balance, description, occurred_at, received_at',
    )
    .eq('user_id', userId)
    .order('received_at', { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data ?? []).map((e) => ({
    ...e,
    amount: Number(e.amount),
    reported_balance:
      e.reported_balance !== null && e.reported_balance !== undefined
        ? Number(e.reported_balance)
        : null,
  })) as BankSyncEventRecord[];
}

export async function createBankSyncLink(
  userId: string,
  walletId: string,
  provider: BankSyncProvider,
  institutionName: string,
  accountLast4: string,
): Promise<{ link: BankSyncLinkRecord; plainSecret: string }> {
  if (!supabase || !isNavigatorOnline()) {
    throw new Error('Cần kết nối Internet để tạo liên kết Webhook ngân hàng.');
  }
  const cleanInst = institutionName.trim().slice(0, 80);
  const cleanLast4 = accountLast4.replace(/\D/g, '').slice(-4);
  if (!cleanInst || !walletId) {
    throw new Error('Vui lòng chọn ví và nhập tên ngân hàng/ví điện tử.');
  }

  const plainSecret = generateWebhookSecret();
  const secretHash = await sha256Hex(plainSecret);

  const { data, error } = await supabase
    .from('bank_sync_links')
    .insert({
      user_id: userId,
      wallet_id: walletId,
      provider,
      institution_name: cleanInst,
      account_last4: cleanLast4,
      secret_hash: secretHash,
      is_active: true,
    })
    .select(
      'id, user_id, wallet_id, provider, institution_name, account_last4, is_active, last_observed_balance, last_synced_at, created_at',
    )
    .single();

  if (error || !data) {
    if (isMissingTableError(error)) {
      throw new Error('Chưa chạy migration 0002_bank_readonly_sync.sql trên Supabase.');
    }
    throw new Error('Không tạo được liên kết Webhook chỉ đọc.');
  }

  appendSecurityAuditLog(
    userId,
    'webhook_created',
    `Tạo liên kết Webhook chỉ đọc (${provider}) cho ${cleanInst}.`,
  );

  return {
    link: {
      ...data,
      last_observed_balance: null,
    } as BankSyncLinkRecord,
    plainSecret,
  };
}

export async function rotateBankSyncSecret(
  userId: string,
  linkId: string,
): Promise<string> {
  if (!supabase || !isNavigatorOnline()) {
    throw new Error('Cần kết nối Internet để xoay khóa Webhook.');
  }
  const plainSecret = generateWebhookSecret();
  const secretHash = await sha256Hex(plainSecret);
  const { error } = await supabase
    .from('bank_sync_links')
    .update({ secret_hash: secretHash })
    .eq('id', linkId)
    .eq('user_id', userId);
  if (error) throw new Error('Không xoay được khóa bí mật Webhook.');
  appendSecurityAuditLog(userId, 'webhook_rotated', 'Đã xoay khóa bí mật Webhook 256-bit (khóa cũ đã hủy).');
  return plainSecret;
}

export async function toggleBankSyncLink(
  userId: string,
  linkId: string,
  isActive: boolean,
): Promise<void> {
  if (!supabase || !isNavigatorOnline()) {
    throw new Error('Cần kết nối Internet để thay đổi trạng thái liên kết.');
  }
  const { error } = await supabase
    .from('bank_sync_links')
    .update({ is_active: isActive })
    .eq('id', linkId)
    .eq('user_id', userId);
  if (error) throw new Error('Không cập nhật được trạng thái liên kết.');
  appendSecurityAuditLog(
    userId,
    'webhook_toggled',
    isActive ? 'Đã bật lại cổng Webhook chỉ đọc.' : 'Đã kích hoạt công tắc ngắt khẩn cấp Webhook.',
  );
}

export async function deleteBankSyncLink(userId: string, linkId: string): Promise<void> {
  if (!supabase || !isNavigatorOnline()) {
    throw new Error('Cần kết nối Internet để xóa liên kết.');
  }
  const { error } = await supabase
    .from('bank_sync_links')
    .delete()
    .eq('id', linkId)
    .eq('user_id', userId);
  if (error) throw new Error('Không xóa được liên kết Webhook.');
}

export function getBankWebhookEndpointUrl(): string {
  const base = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  return base ? `${base}/functions/v1/bank-webhook-ingest` : '/functions/v1/bank-webhook-ingest';
}
