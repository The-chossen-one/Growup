import type {
  BudgetRecord,
  ExpenseCategoryRecord,
  TransactionKind,
  TransactionRecord,
  WalletRecord,
  WalletType,
} from '../../lib/domainTypes';
import { DEFAULT_FINANCE_CATEGORIES, planCategoryMigration } from '../../lib/finance';
import { patchOfflineQueries } from '../../lib/offlineCache';
import {
  enqueueOfflineAction,
  isLikelyOfflineError,
  isNavigatorOnline,
} from '../../lib/offlineSync';
import { supabase } from '../../lib/supabase';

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
    if (userId && !walletId.startsWith('offline-')) {
      enqueueOfflineAction(
        userId,
        { type: 'update_wallet', payload: { walletId, name: cleanName, balance: safeBalance, walletType } },
        `Sửa ví ${cleanName}: ${safeBalance.toLocaleString('vi-VN')} đ`,
      );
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

export async function deleteTransaction(transactionId: string, userId?: string): Promise<void> {
  const client = requireClient();
  const saveOffline = () => {
    if (userId && !transactionId.startsWith('offline-')) {
      enqueueOfflineAction(
        userId,
        { type: 'delete_transaction', payload: { transactionId } },
        'Xóa giao dịch',
      );
    }
    patchOfflineQueries<TransactionRecord[]>(['finance', 'transactions'], (old) =>
      old.filter((t) => t.id !== transactionId),
    );
  };
  if (!isNavigatorOnline() || transactionId.startsWith('offline-')) {
    saveOffline();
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
