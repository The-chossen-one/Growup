import { Trash2 } from 'lucide-react';
import { usePrivacy } from '../../components/PrivacyContext';
import type { TransactionRecord } from '../../lib/domainTypes';
import { formatMaskedCurrency } from '../../lib/privacyLock';
import { formatLocalDateKey } from '../../lib/timezone';

interface TransactionHistoryTableProps {
  monthKey: string;
  transactions: TransactionRecord[];
  walletNameMap: Map<string, string>;
  catNameMap: Map<string, string>;
  onDelete: (id: string) => void;
}

export function TransactionHistoryTable({
  monthKey,
  transactions,
  walletNameMap,
  catNameMap,
  onDelete,
}: TransactionHistoryTableProps) {
  const { hideAmounts } = usePrivacy();
  return (
    <section className="glass-panel rounded-2xl p-5">
      <h2 className="text-sm font-semibold">
        Lịch sử giao dịch tháng {monthKey} ({transactions.length})
      </h2>
      {!transactions.length ? (
        <p className="mt-3 text-xs text-slate-500">Chưa có giao dịch nào trong tháng này.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <th className="py-2 pr-3 font-medium">Ngày</th>
                <th className="py-2 pr-3 font-medium">Hạng mục</th>
                <th className="py-2 pr-3 font-medium">Ví</th>
                <th className="py-2 pr-3 font-medium">Ghi chú</th>
                <th className="py-2 pr-3 text-right font-medium">Số tiền</th>
                <th className="py-2 text-right font-medium">Xóa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="num-tabular py-2 pr-3 text-slate-500">
                    {formatLocalDateKey(new Date(tx.occurred_at))}
                  </td>
                  <td className="py-2 pr-3 font-medium">
                    {(tx.category_id && catNameMap.get(tx.category_id)) || 'Khác'}
                  </td>
                  <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                    {walletNameMap.get(tx.wallet_id) ?? '—'}
                  </td>
                  <td className="py-2 pr-3 text-slate-500">{tx.note || '—'}</td>
                  <td
                    className={`num-tabular py-2 pr-3 text-right font-semibold ${
                      tx.kind === 'income'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {tx.kind === 'income' ? '+' : '-'}
                    {formatMaskedCurrency(tx.amount, hideAmounts)}
                  </td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      aria-label="Xóa giao dịch"
                      onClick={() => onDelete(tx.id)}
                      className="rounded p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
