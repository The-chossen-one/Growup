import { Link } from 'react-router-dom';
import { Timer } from 'lucide-react';
import { formatClock } from '../../lib/focus';
import { useFocusCountdown, useRealtimeFocus } from './useRealtimeFocus';

export function ActiveFocusBar() {
  const { activeSession } = useRealtimeFocus();
  const remainingSeconds = useFocusCountdown(activeSession);

  if (!activeSession) {
    return null;
  }

  return (
    <Link
      to="/focus"
      className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-900 px-4 py-2 text-xs text-white transition hover:bg-slate-800 md:px-6 dark:border-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
    >
      <div className="flex min-w-0 items-center gap-2">
        <Timer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate font-medium">Đang tập trung: {activeSession.task_title}</span>
      </div>
      <span className="num-tabular shrink-0 rounded bg-white/15 px-2 py-0.5 font-mono text-xs font-semibold dark:bg-slate-900/15">
        {formatClock(remainingSeconds)}
      </span>
    </Link>
  );
}
