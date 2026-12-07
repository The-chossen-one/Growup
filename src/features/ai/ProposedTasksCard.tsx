import { CalendarCheck, ExternalLink } from 'lucide-react';
import type { AiCitation, ProposedTaskItem } from '../../lib/domainTypes';
import { isSafeHttpUrl } from './aiService';

interface ProposedTasksCardProps {
  tasks: ProposedTaskItem[];
  citations: AiCitation[];
  busy: boolean;
  onPushToday: (items: ProposedTaskItem[]) => Promise<void>;
  onPushBacklog: (items: ProposedTaskItem[]) => Promise<void>;
}

export function ProposedTasksCard({
  tasks,
  citations,
  busy,
  onPushToday,
  onPushBacklog,
}: ProposedTasksCardProps) {
  const safeCitations = citations.filter((c) => isSafeHttpUrl(c.url));

  if (!tasks.length && !safeCitations.length) {
    return null;
  }

  return (
    <div className="mt-3 space-y-3 border-t border-slate-200 pt-3 dark:border-slate-700">
      {tasks.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <CalendarCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Biểu lịch đề xuất ({tasks.length} đầu việc)</span>
          </p>
          <ul className="mt-2 space-y-1.5 text-xs">
            {tasks.map((item, idx) => (
              <li
                key={`${item.title}-${idx}`}
                className="flex items-start justify-between gap-2 rounded bg-slate-50 px-2.5 py-1.5 dark:bg-slate-950"
              >
                <div>
                  <span className="font-medium">
                    [P{item.priority}] {item.title}
                  </span>
                  {item.notes && <p className="text-[11px] text-slate-500">{item.notes}</p>}
                </div>
                <span className="num-tabular shrink-0 text-[11px] text-slate-500">
                  {item.estimated_minutes} phút
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onPushToday(tasks)}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
            >
              Đưa vào Lịch hôm nay
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onPushBacklog(tasks)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Đưa vào Backlog
            </button>
          </div>
        </div>
      )}

      {safeCitations.length > 0 && (
        <div>
          <p className="text-[11px] font-medium text-slate-500">Nguồn tra cứu đối chiếu:</p>
          <ul className="mt-1 flex flex-wrap gap-2">
            {safeCitations.map((cite) => (
              <li key={cite.url}>
                <a
                  href={cite.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 hover:underline dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  <span className="max-w-[200px] truncate">{cite.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
