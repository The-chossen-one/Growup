import type {
  BudgetRecord,
  ExpenseCategoryRecord,
  TransactionKind,
  TransactionRecord,
  WalletRecord,
  WalletType,
} from '../../lib/domainTypes';
import {
  DEFAULT_FINANCE_CATEGORIES,
  buildTransferNote,
  planCategoryMigration,
} from '../../lib/finance';
import { getCachedOfflineQuery, patchOfflineQueries } from '../../lib/offlineCache';
import {
  enqueueOfflineAction,
  isLikelyOfflineError,
  isNavigatorOnline,
  removeOfflineQueueItem,
  updateQueuedOfflineAction,
} from '../../lib/offlineSync';
import { supabase } from '../../lib/supabase';
import {
  compressReceiptImageToBase64,
  parseReceiptAiJson,
  type ReceiptScanSuggestion,
} from '../../lib/voiceFinance';
import { extractEdgeFunctionError, getFreshAccessToken } from '../ai/aiService';

function requireClient() {
  if (!supabase) {
    throw new Error('Chưa cấu hình kết nối Supabase.');
  }
  return supabase;
}

const migratedCategoryUsers = new Set<string>();

export async function listWallets(userId: string): Promise<WalletRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('wallets')
    .select('*')
    .eq('user_id', userId)
    .eq('is_archived', false)
    .order('created_at', { ascending: true });

  if (error) throw new Error('Không tải được danh sách ví.');
  return (data ?? []).map((w) => ({ ...w, balance: Number(w.balance) })) as WalletRecord[];
}

export async function createWallet(
  userId: string,
  name: string,
  walletType: WalletType,
  initialBalance: number,
): Promise<WalletRecord> {
  const client = requireClient();
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Tên ví không được để trống.');
  const safeBalance = Number.isFinite(initialBalance) ? Math.round(initialBalance) : 0;

  const saveOffline = (): WalletRecord => {
    const queued = enqueueOfflineAction(
      userId,
      { type: 'create_wallet', payload: { userId, name: cleanName, walletType, initialBalance: safeBalance } },
      `Tạo ví mới: ${cleanName}`,
    );
    const nowIso = new Date().toISOString();
    const local: WalletRecord = {
      id: queued.id, user_id: userId, name: cleanName, wallet_type: walletType,
      balance: safeBalance, is_archived: false, created_at: nowIso, updated_at: nowIso,
    };
    patchOfflineQueries<WalletRecord[]>(['finance', 'wallets'], (old) => [...old, local]);
    return local;
  };
  if (!isNavigatorOnline()) return saveOffline();

  const { data, error } = await client
    .from('wallets')
    .insert({ user_id: userId, name: cleanName, wallet_type: walletType, balance: safeBalance })
    .select('*')
    .single();

  if (error || !data) {
    if (isLikelyOfflineError(error)) return saveOffline();
    throw new Error('Không tạo được ví mới.');
  }
  return { ...data, balance: Number(data.balance) } as WalletRecord;
}

export async function updateWallet(
  walletId: string,
  name: string,
  balance: number,
  userId?: string,
  walletType?: WalletType,
): Promise<void> {
  const client = requireClient();
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Tên ví không được để trống.');
  if (!Number.isFinite(balance) || balance < 0) throw new Error('Số dư ví phải là số hợp lệ (từ 0 trở lên).');
  const safeBalance = Math.round(balance);

  const saveOffline = () => {
    if (userId) {
      if (walletId.startsWith('offline-')) {
        updateQueuedOfflineAction(userId, walletId, (action) =>
          action.type === 'create_wallet'
            ? {
                ...action,
                payload: {
                  ...action.payload,
                  name: cleanName,
                  initialBalance: safeBalance,
                  walletType: walletType ?? action.payload.walletType,
                },
              }
            : action,
        );
      } else {
        enqueueOfflineAction(
          userId,
          { type: 'update_wallet', payload: { walletId, name: cleanName, balance: safeBalance, walletType } },
          `Sửa ví ${cleanName}: ${safeBalance.toLocaleString('vi-VN')} đ`,
        );
      }
    }
    patchOfflineQueries<WalletRecord[]>(['finance', 'wallets'], (old) =>
      old.map((w) =>
        w.id === walletId
          ? { ...w, name: cleanName, balance: safeBalance, wallet_type: walletType ?? w.wallet_type }
          : w,
      ),
    );
  };

  if (!isNavigatorOnline() || walletId.startsWith('offline-')) { saveOffline(); return; }
  const patch: Record<string, unknown> = { name: cleanName, balance: safeBalance };
  if (walletType) patch.wallet_type = walletType;
  const { error } = await client.from('wallets').update(patch).eq('id', walletId);
  if (error) {
    if (isLikelyOfflineError(error) && userId) { saveOffline(); return; }
    throw new Error('Không cập nhật được số dư ví.');
  }
}

export async function listCategories(userId: string): Promise<ExpenseCategoryRecord[]> {
  const client = requireClient();
  const fetchRows = async (): Promise<ExpenseCategoryRecord[]> => {
    const { data, error } = await client
      .from('expense_categories')
      .select('*')
      .eq('user_id', userId)
      .order('kind', { ascending: true })
      .order('name', { ascending: true });

    if (error) throw new Error('Không tải được danh mục thu chi.');
    return (data ?? []) as ExpenseCategoryRecord[];
  };

  const rows = await fetchRows();
  if (!isNavigatorOnline() || migratedCategoryUsers.has(userId) || rows.length === 0) {
    return rows;
  }

  const plan = planCategoryMigration(rows);
  if (plan.renames.length === 0 && plan.inserts.length === 0) {
    migratedCategoryUsers.add(userId);
    return rows;
  }

  try {
    for (const rename of plan.renames) {
      await client
        .from('expense_categories')
        .update({ name: rename.toName })
        .eq('id', rename.id)
        .eq('user_id', userId);
    }
    if (plan.inserts.length > 0) {
      await client
        .from('expense_categories')
        .upsert(
          plan.inserts.map((c) => ({ user_id: userId, ...c })),
          { onConflict: 'user_id,name,kind', ignoreDuplicates: true },
        );
    }
    migratedCategoryUsers.add(userId);
    return await fetchRows();
  } catch {
    return rows;
  }
}

export async function seedDefaultCategories(userId: string): Promise<void> {
  const client = requireClient();
  const nowIso = new Date().toISOString();
  const saveOffline = () => {
    const queued = enqueueOfflineAction(userId, { type: 'seed_categories', payload: { userId } }, 'Khởi tạo hạng mục mẫu');
    const locals: ExpenseCategoryRecord[] = DEFAULT_FINANCE_CATEGORIES.map((c, idx) => ({
      id: `${queued.id}-${idx}`, user_id: userId, name: c.name, kind: c.kind, color_token: c.color_token, created_at: nowIso,
    }));
    patchOfflineQueries<ExpenseCategoryRecord[]>(['finance', 'categories'], (old) => (old.length ? old : locals));
  };
  if (!isNavigatorOnline()) { saveOffline(); return; }
  const rows = DEFAULT_FINANCE_CATEGORIES.map((c) => ({ user_id: userId, ...c }));
  const { error } = await client
    .from('expense_categories')
    .upsert(rows, { onConflict: 'user_id,name,kind', ignoreDuplicates: true });
  if (error) {
    if (isLikelyOfflineError(error)) { saveOffline(); return; }
    throw new Error('Không khởi tạo được danh mục mặc định.');
  }
}

export async function createCategory(userId: string, name: string, kind: TransactionKind): Promise<void> {
  const client = requireClient();
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Tên danh mục không được để trống.');
  const saveOffline = () => {
    const queued = enqueueOfflineAction(userId, { type: 'create_category', payload: { userId, name: cleanName, kind } }, `Thêm hạng mục: ${cleanName}`);
    const local: ExpenseCategoryRecord = {
      id: queued.id, user_id: userId, name: cleanName, kind, color_token: 'amber', created_at: new Date().toISOString(),
    };
    patchOfflineQueries<ExpenseCategoryRecord[]>(['finance', 'categories'], (old) => [...old, local]);
  };
  if (!isNavigatorOnline()) { saveOffline(); return; }
  const { error } = await client.from('expense_categories').insert({ user_id: userId, name: cleanName, kind });
  if (error) {
    if (isLikelyOfflineError(error)) { saveOffline(); return; }
    throw new Error('Không tạo được danh mục mới (có thể bị trùng tên).');
  }
}

export async function listTransactionsForMonth(
  userId: string,
  monthKey: string,
): Promise<TransactionRecord[]> {
  const client = requireClient();
  const [year, month] = monthKey.split('-').map(Number);
  const startIso = `${monthKey}-01T00:00:00+07:00`;
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const endIso = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01T00:00:00+07:00`;

  const { data, error } = await client
    .from('transactions')
    .select('*')
    .eq('user_id', userId)
    .gte('occurred_at', startIso)
    .lt('occurred_at', endIso)
    .order('occurred_at', { ascending: false });

  if (error) throw new Error('Không tải được lịch sử giao dịch tháng.');
  return (data ?? []).map((tx) => ({ ...tx, amount: Number(tx.amount) })) as TransactionRecord[];
}

export async function listTransactionsInRange(
  userId: string,
  startMonthKey: string,
  endMonthKey: string,
): Promise<TransactionRecord[]> {
  if (!isNavigatorOnline()) {
    return getCachedOfflineQuery<TransactionRecord[]>(
      ['finance', 'multi-month', userId, startMonthKey, endMonthKey],
      [],
    );
  }
  const client = requireClient();
  const [endYear, endMonth] = endMonthKey.split('-').map(Number);
  const startIso = `${startMonthKey}-01T00:00:00+07:00`;
  const nextYear = endMonth === 12 ? endYear + 1 : endYear;
  const nextMonth = endMonth === 12 ? 1 : endMonth + 1;
  const endIso = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01T00:00:00+07:00`;

  const { data, error } = await client
    .from('transactions')
    .select('*')
    .eq('user_id', userId)
    .gte('occurred_at', startIso)
    .lt('occurred_at', endIso)
    .order('occurred_at', { ascending: false })
    .limit(2000);

  if (error) {
    if (isLikelyOfflineError(error)) {
      return getCachedOfflineQuery<TransactionRecord[]>(
        ['finance', 'multi-month', userId, startMonthKey, endMonthKey],
        [],
      );
    }
    throw new Error('Không tải được lịch sử giao dịch đa tháng.');
  }
  return (data ?? []).map((tx) => ({ ...tx, amount: Number(tx.amount) })) as TransactionRecord[];
}

export interface CreateTransactionInput {
  wallet_id: string;
  category_id: string | null;
  kind: TransactionKind;
  amount: number;
  note: string;
  occurred_at?: string;
}

export async function createTransaction(
  userId: string,
  input: CreateTransactionInput,
): Promise<void> {
  const client = requireClient();
  if (!input.wallet_id) throw new Error('Vui lòng chọn ví giao dịch.');
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Số tiền phải lớn hơn 0.');
  }

  const occurredAt = input.occurred_at ?? new Date().toISOString();
  const saveOffline = () => {
    const queued = enqueueOfflineAction(
      userId,
      { type: 'create_transaction', payload: { userId, input: { ...input, occurred_at: occurredAt } } },
      `${input.kind === 'expense' ? 'Chi' : 'Thu'} ${input.amount.toLocaleString('vi-VN')} đ`,
    );
    const localTx: TransactionRecord = {
      id: queued.id,
      user_id: userId,
      wallet_id: input.wallet_id,
      category_id: input.category_id,
      kind: input.kind,
      amount: input.amount,
      note: input.note.trim(),
      occurred_at: occurredAt,
      created_at: occurredAt,
      updated_at: occurredAt,
    };
    patchOfflineQueries<TransactionRecord[]>(['finance', 'transactions'], (old) => [localTx, ...old]);
    const delta = input.kind === 'income' ? input.amount : -input.amount;
    patchOfflineQueries<WalletRecord[]>(['finance', 'wallets'], (old) =>
      old.map((w) => (w.id === input.wallet_id ? { ...w, balance: w.balance + delta } : w)),
    );
  };

  if (!isNavigatorOnline()) {
    saveOffline();
    return;
  }

  const { error } = await client.from('transactions').insert({
    user_id: userId,
    wallet_id: input.wallet_id,
    category_id: input.category_id,
    kind: input.kind,
    amount: input.amount,
    note: input.note.trim(),
    occurred_at: occurredAt,
  });
  if (error) {
    if (isLikelyOfflineError(error)) {
      saveOffline();
      return;
    }
    throw new Error('Không ghi nhận được giao dịch.');
  }
}

export interface UpdateTransactionInput {
  wallet_id: string;
  category_id: string | null;
  kind: TransactionKind;
  amount: number;
  note: string;
}

export async function updateTransaction(
  transactionId: string,
  prevTx: TransactionRecord,
  patch: UpdateTransactionInput,
  userId?: string,
): Promise<void> {
  const client = requireClient();
  if (!patch.wallet_id) throw new Error('Vui lòng chọn ví giao dịch.');
  if (!Number.isFinite(patch.amount) || patch.amount <= 0) {
    throw new Error('Số tiền phải lớn hơn 0.');
  }
  const cleanNote = patch.note.trim();

  const saveOffline = () => {
    if (userId) {
      if (transactionId.startsWith('offline-')) {
        updateQueuedOfflineAction(userId, transactionId, (action) =>
          action.type === 'create_transaction'
            ? {
                ...action,
                payload: {
                  ...action.payload,
                  input: {
                    ...action.payload.input,
                    wallet_id: patch.wallet_id,
                    category_id: patch.category_id,
                    kind: patch.kind,
                    amount: patch.amount,
                    note: cleanNote,
                  },
                },
              }
            : action,
        );
      } else {
        enqueueOfflineAction(
          userId,
          {
            type: 'update_transaction',
            payload: {
              transactionId,
              patch: { ...patch, note: cleanNote },
            },
          },
          `Sửa giao dịch: ${patch.amount.toLocaleString('vi-VN')} đ`,
        );
      }
    }
    patchOfflineQueries<TransactionRecord[]>(['finance', 'transactions'], (old) =>
      old.map((t) =>
        t.id === transactionId
          ? {
              ...t,
              wallet_id: patch.wallet_id,
              category_id: patch.category_id,
              kind: patch.kind,
              amount: patch.amount,
              note: cleanNote,
              updated_at: new Date().toISOString(),
            }
          : t,
      ),
    );
    patchOfflineQueries<WalletRecord[]>(['finance', 'wallets'], (old) =>
      old.map((w) => {
        let nextBal = w.balance;
        if (w.id === prevTx.wallet_id) {
          nextBal += prevTx.kind === 'income' ? -prevTx.amount : prevTx.amount;
        }
        if (w.id === patch.wallet_id) {
          nextBal += patch.kind === 'income' ? patch.amount : -patch.amount;
        }
        return nextBal === w.balance ? w : { ...w, balance: nextBal };
      }),
    );
  };

  if (!isNavigatorOnline() || transactionId.startsWith('offline-')) {
    saveOffline();
    return;
  }

  const { error } = await client
    .from('transactions')
    .update({
      wallet_id: patch.wallet_id,
      category_id: patch.category_id,
      kind: patch.kind,
      amount: patch.amount,
      note: cleanNote,
    })
    .eq('id', transactionId);

  if (error) {
    if (isLikelyOfflineError(error) && userId) {
      saveOffline();
      return;
    }
    throw new Error('Không cập nhật được giao dịch.');
  }
}

export interface TransferWalletsInput {
  fromWalletId: string;
  toWalletId: string;
  fromWalletName: string;
  toWalletName: string;
  amount: number;
  note?: string;
}

export async function transferBetweenWallets(
  userId: string,
  input: TransferWalletsInput,
): Promise<void> {
  const client = requireClient();
  if (!input.fromWalletId || !input.toWalletId) {
    throw new Error('Vui lòng chọn đầy đủ ví nguồn và ví đích.');
  }
  if (input.fromWalletId === input.toWalletId) {
    throw new Error('Ví nguồn và ví đích phải khác nhau.');
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Số tiền chuyển phải lớn hơn 0.');
  }

  const safeAmount = Math.round(input.amount);
  const transferId = Date.now().toString(36);
  const transferNote = buildTransferNote(
    transferId,
    input.fromWalletName,
    input.toWalletName,
    input.note,
  );
  const occurredAt = new Date().toISOString();

  const saveOffline = () => {
    const queued = enqueueOfflineAction(
      userId,
      {
        type: 'transfer_wallets',
        payload: {
          userId,
          fromWalletId: input.fromWalletId,
          toWalletId: input.toWalletId,
          amount: safeAmount,
          note: transferNote,
          occurredAt,
        },
      },
      `Chuyển ví ${input.fromWalletName} -> ${input.toWalletName}: ${safeAmount.toLocaleString('vi-VN')} đ`,
    );
    const outTx: TransactionRecord = {
      id: `${queued.id}-out`,
      user_id: userId,
      wallet_id: input.fromWalletId,
      category_id: null,
      kind: 'expense',
      amount: safeAmount,
      note: transferNote,
      occurred_at: occurredAt,
      created_at: occurredAt,
      updated_at: occurredAt,
    };
    const inTx: TransactionRecord = {
      id: `${queued.id}-in`,
      user_id: userId,
      wallet_id: input.toWalletId,
      category_id: null,
      kind: 'income',
      amount: safeAmount,
      note: transferNote,
      occurred_at: occurredAt,
      created_at: occurredAt,
      updated_at: occurredAt,
    };
    patchOfflineQueries<TransactionRecord[]>(['finance', 'transactions'], (old) => [
      outTx,
      inTx,
      ...old,
    ]);
    patchOfflineQueries<WalletRecord[]>(['finance', 'wallets'], (old) =>
      old.map((w) => {
        if (w.id === input.fromWalletId) return { ...w, balance: w.balance - safeAmount };
        if (w.id === input.toWalletId) return { ...w, balance: w.balance + safeAmount };
        return w;
      }),
    );
  };

  if (!isNavigatorOnline()) {
    saveOffline();
    return;
  }

  const { error } = await client.from('transactions').insert([
    {
      user_id: userId,
      wallet_id: input.fromWalletId,
      category_id: null,
      kind: 'expense',
      amount: safeAmount,
      note: transferNote,
      occurred_at: occurredAt,
    },
    {
      user_id: userId,
      wallet_id: input.toWalletId,
      category_id: null,
      kind: 'income',
      amount: safeAmount,
      note: transferNote,
      occurred_at: occurredAt,
    },
  ]);

  if (error) {
    if (isLikelyOfflineError(error)) {
      saveOffline();
      return;
    }
    throw new Error('Không thực hiện được lệnh chuyển tiền giữa các ví.');
  }
}

export async function scanReceiptWithAi(file: File): Promise<ReceiptScanSuggestion> {
  const client = requireClient();
  if (!isNavigatorOnline()) {
    throw new Error('Quét ảnh hóa đơn bằng AI cần kết nối Internet.');
  }
  const { base64, mimeType } = await compressReceiptImageToBase64(file);
  const accessToken = await getFreshAccessToken();

  const prompt = [
    'Đọc ảnh hóa đơn/biên lai đính kèm và trích xuất đúng 1 đối tượng JSON duy nhất theo mẫu:',
    '{"amount": 45000, "kind": "expense", "category": "Ăn uống", "products": ["Cà phê sữa đá", "Bánh mì"], "note": "Cà phê sữa đá, Bánh mì - Highlands"}',
    'Quy tắc:',
    '- Chỉ trả về JSON hợp lệ, không giải thích thêm.',
    '- amount: tổng tiền thanh toán cuối cùng dạng số nguyên VND (không dấu chấm/phẩy).',
    '- products: mảng tên từng sản phẩm/mặt hàng/dịch vụ trên hóa đơn (ngắn gọn, rõ tên sản phẩm).',
    '- note: tự động ghi lại tên các sản phẩm đã mua (kèm tên cửa hàng ngắn nếu có).',
  ].join('\n');

  const { data, error } = await client.functions.invoke('ai-chat-plan', {
    headers: { Authorization: `Bearer ${accessToken}` },
    body: {
      prompt,
      model_id: 'gemini-2.5-flash',
      use_web_search: false,
      image_base64: base64,
      image_mime_type: mimeType,
    },
  });

  if (error) {
    const detail = await extractEdgeFunctionError(error, 'Không quét được ảnh hóa đơn bằng AI.');
    throw new Error(detail);
  }

  const replyText =
    data && typeof data === 'object' && 'reply_markdown' in data
      ? String((data as { reply_markdown: unknown }).reply_markdown ?? '')
      : '';
  const parsed = parseReceiptAiJson(replyText);
  if (!parsed) {
    throw new Error('AI không nhận diện rõ số tiền trên hóa đơn. Hãy chụp rõ hơn hoặc nhập tay.');
  }
  return parsed;
}

function extractTransferTagPrefix(note?: string | null): string | null {
  if (!note) return null;
  const match = /^(\[TRANSFER:[^\]]+\])/i.exec(note.trim());
  return match ? match[1] : null;
}

export async function deleteTransaction(
  transactionId: string,
  userId?: string,
  tx?: Pick<TransactionRecord, 'wallet_id' | 'kind' | 'amount' | 'note'>,
): Promise<void> {
  const client = requireClient();
  const transferPrefix = extractTransferTagPrefix(tx?.note);

  const saveOffline = () => {
    // Capture all legs being deleted (both legs for [TRANSFER:...]) before removing from cache
    const cachedTxs = getCachedOfflineQuery<TransactionRecord[]>(['finance', 'transactions'], []);
    const matchedLegs = transferPrefix
      ? cachedTxs.filter((t) => (t.note ?? '').trim().startsWith(transferPrefix))
      : tx
        ? [tx]
        : cachedTxs.filter((t) => t.id === transactionId);

    if (userId) {
      if (transactionId.startsWith('offline-')) {
        // Offline transfer rows use `${queued.id}-out` / `${queued.id}-in`
        const queueId = transferPrefix ? transactionId.replace(/-(?:out|in)$/, '') : transactionId;
        removeOfflineQueueItem(userId, queueId);
      } else {
        enqueueOfflineAction(
          userId,
          {
            type: 'delete_transaction',
            payload: {
              transactionId,
              userId,
              transferPrefix: transferPrefix ?? undefined,
            },
          },
          transferPrefix ? 'Xóa lệnh chuyển ví 2 chiều' : 'Xóa giao dịch',
        );
      }
    }
    patchOfflineQueries<TransactionRecord[]>(['finance', 'transactions'], (old) =>
      old.filter((t) =>
        transferPrefix ? !(t.note ?? '').trim().startsWith(transferPrefix) : t.id !== transactionId,
      ),
    );
    const legsToRevert = matchedLegs.length > 0 ? matchedLegs : tx ? [tx] : [];
    if (legsToRevert.length > 0) {
      const deltaByWallet = new Map<string, number>();
      for (const leg of legsToRevert) {
        const delta = leg.kind === 'income' ? -Number(leg.amount) : Number(leg.amount);
        if (Number.isFinite(delta) && delta !== 0) {
          deltaByWallet.set(leg.wallet_id, (deltaByWallet.get(leg.wallet_id) ?? 0) + delta);
        }
      }
      if (deltaByWallet.size > 0) {
        patchOfflineQueries<WalletRecord[]>(['finance', 'wallets'], (old) =>
          old.map((w) => {
            const delta = deltaByWallet.get(w.id);
            return delta ? { ...w, balance: w.balance + delta } : w;
          }),
        );
      }
    }
  };
  if (!isNavigatorOnline() || transactionId.startsWith('offline-')) {
    saveOffline();
    return;
  }
  if (transferPrefix && userId) {
    const { error } = await client
      .from('transactions')
      .delete()
      .eq('user_id', userId)
      .like('note', `${transferPrefix}%`);
    if (error) {
      if (isLikelyOfflineError(error)) {
        saveOffline();
        return;
      }
      throw new Error('Không xóa được lệnh chuyển ví 2 chiều.');
    }
    return;
  }
  const { error } = await client.from('transactions').delete().eq('id', transactionId);
  if (error) {
    if (isLikelyOfflineError(error) && userId) {
      saveOffline();
      return;
    }
    throw new Error('Không xóa được giao dịch.');
  }
}

export async function listBudgetsForMonth(
  userId: string,
  monthKey: string,
): Promise<BudgetRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('budgets')
    .select('*')
    .eq('user_id', userId)
    .eq('month_key', monthKey);

  if (error) throw new Error('Không tải được ngân sách tháng.');
  return (data ?? []).map((b) => ({ ...b, limit_amount: Number(b.limit_amount) })) as BudgetRecord[];
}

export async function upsertBudget(
  userId: string,
  categoryId: string,
  monthKey: string,
  limitAmount: number,
): Promise<void> {
  const client = requireClient();
  if (!categoryId || !Number.isFinite(limitAmount) || limitAmount <= 0) {
    throw new Error('Danh mục và hạn mức ngân sách phải hợp lệ.');
  }
  const saveOffline = () => {
    const queued = enqueueOfflineAction(
      userId,
      { type: 'upsert_budget', payload: { userId, categoryId, monthKey, limitAmount } },
      `Đặt hạn mức tháng ${monthKey}`,
    );
    const nowIso = new Date().toISOString();
    patchOfflineQueries<BudgetRecord[]>(['finance', 'budgets'], (old) => {
      const idx = old.findIndex((b) => b.category_id === categoryId && b.month_key === monthKey);
      if (idx >= 0) return old.map((b, i) => (i === idx ? { ...b, limit_amount: limitAmount } : b));
      return [...old, { id: queued.id, user_id: userId, category_id: categoryId, month_key: monthKey, limit_amount: limitAmount, created_at: nowIso, updated_at: nowIso }];
    });
  };
  if (!isNavigatorOnline() || categoryId.startsWith('offline-')) { saveOffline(); return; }
  const { error } = await client.from('budgets').upsert(
    { user_id: userId, category_id: categoryId, month_key: monthKey, limit_amount: limitAmount },
    { onConflict: 'user_id,category_id,month_key' },
  );
  if (error) {
    if (isLikelyOfflineError(error)) { saveOffline(); return; }
    throw new Error('Không lưu được hạn mức ngân sách.');
  }
}
