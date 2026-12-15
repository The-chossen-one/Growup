import { memo } from 'react';
import type { FocusSessionWithTask } from './focusService';

export const FocusHistoryTable = memo(function FocusHistoryTable({
  sessions,
}: {
  sessions: FocusSessionWithTask[];
}) {
  return (
    <section className="glass-panel rounded-2xl p-5">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
        Lịch sử phiên tập trung gần đây
      </h3>
      {!sessions.length ? (
        <p className="mt-3 text-xs text-slate-500">Chưa có phiên tập trung nào được ghi nhận.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <th className="py-2 pr-3 font-medium">Nhiệm vụ</th>
                <th className="py-2 pr-3 font-medium">Trạng thái</th>
                <th className="py-2 pr-3 font-medium">Thực tế / Kế hoạch</th>
                <th className="py-2 font-medium">Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sessions.map((row) => (
                <tr key={row.id}>
                  <td className="py-2 pr-3 font-medium text-slate-800 dark:text-slate-200">
                    {row.task_title}
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                        row.status === 'completed'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {row.status === 'completed' ? 'Hoàn thành' : 'Đã hủy'}
                    </span>
                  </td>
                  <td className="num-tabular py-2 pr-3 text-slate-600 dark:text-slate-300">
                    {row.actual_minutes} / {row.planned_minutes} phút
                  </td>
                  <td className="py-2 text-slate-500">{row.abort_reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
});
