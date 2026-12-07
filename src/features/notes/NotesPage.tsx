import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Sparkles, Trash2 } from 'lucide-react';
import type { NoteRecord, NoteType, ProposedTaskItem } from '../../lib/domainTypes';
import { formatLocalDateKey } from '../../lib/timezone';
import { useTodayKey } from '../../lib/useTodayKey';
import { useAuth } from '../auth/AuthContext';
import { NOTE_TYPE_LABELS, NoteComposerForm } from './NoteComposerForm';
import {
  approveExtractedTasks,
  createNote,
  deleteNote,
  extractTasksFromNote,
  listNotes,
} from './noteService';

export function NotesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const todayKey = useTodayKey();

  const [filterType, setFilterType] = useState<'all' | NoteType>('all');
  const [busy, setBusy] = useState(false);
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ noteId: string; items: ProposedTaskItem[] } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const notesQuery = useQuery({
    queryKey: ['notes', user?.id],
    queryFn: () => (user ? listNotes(user.id) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['notes'] });
  };

  const handleCreate = async (
    title: string,
    content: string,
    noteType: NoteType,
    rawTags: string,
  ): Promise<boolean> => {
    if (!user) return false;
    setErrorMsg(null);
    setFeedback(null);
    setBusy(true);
    try {
      await createNote(user.id, title, content, noteType, rawTags);
      await refresh();
      setFeedback('Đã lưu ghi chú riêng biệt (chưa đẩy sang Lịch).');
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không lưu được ghi chú.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    setErrorMsg(null);
    try {
      await deleteNote(noteId);
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không xóa được ghi chú.');
    }
  };

  const handleExtract = async (note: NoteRecord) => {
    setErrorMsg(null);
    setFeedback(null);
    setExtractingId(note.id);
    try {
      const items = await extractTasksFromNote(note.id, `${note.title}\n${note.content}`);
      if (items.length === 0) {
        setFeedback('AI không tìm thấy đầu việc hành động cụ thể trong ghi chú này.');
        setPreview(null);
      } else {
        setPreview({ noteId: note.id, items });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi khi bóc tách việc từ ghi chú.');
    } finally {
      setExtractingId(null);
    }
  };

  const handleApprove = async (asToday: boolean) => {
    if (!user || !preview) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const count = await approveExtractedTasks(
        user.id,
        preview.noteId,
        preview.items,
        asToday ? todayKey : null,
      );
      setPreview(null);
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      setFeedback(
        `Đã duyệt và chuyển ${count} đầu việc sang ${asToday ? 'Lịch hôm nay' : 'Backlog'}.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không chuyển được sang Lịch.');
    } finally {
      setBusy(false);
    }
  };

  const visibleNotes = (notesQuery.data ?? []).filter(
    (n) => filterType === 'all' || n.note_type === filterType,
  );

  return (
    <div className="space-y-5">
      {errorMsg && (
        <p role="alert" className="rounded-lg bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </p>
      )}
      {feedback && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          {feedback}
        </p>
      )}

      <NoteComposerForm busy={busy} onCreate={handleCreate} />

      {preview && (
        <section className="glass-panel animate-fade-up rounded-2xl border-slate-900 p-5 dark:border-slate-200">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <CalendarCheck className="h-4 w-4" aria-hidden="true" />
            <span>Duyệt {preview.items.length} đầu việc AI bóc tách từ ghi chú</span>
          </h3>
          <ul className="mt-3 space-y-2 text-xs">
            {preview.items.map((item, idx) => (
              <li
                key={`${item.title}-${idx}`}
                className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-950"
              >
                <span className="font-medium">
                  [P{item.priority}] {item.title}
                </span>
                <span className="num-tabular text-slate-500">{item.estimated_minutes} phút</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleApprove(true)}
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
            >
              Duyệt đưa vào Lịch hôm nay
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleApprove(false)}
              className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Duyệt đưa vào Backlog
            </button>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:underline"
            >
              Hủy
            </button>
          </div>
        </section>
      )}

      <div className="flex gap-2">
        {(['all', 'journal', 'note', 'idea'] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilterType(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              filterType === key
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {key === 'all' ? 'Tất cả' : NOTE_TYPE_LABELS[key]}
          </button>
        ))}
      </div>

      {!visibleNotes.length ? (
        <p className="glass-panel rounded-2xl p-5 text-xs text-slate-500">
          Chưa có ghi chú nào trong mục này.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {visibleNotes.map((note) => (
            <article
              key={note.id}
              className="glass-panel motion-card flex flex-col justify-between rounded-2xl p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {NOTE_TYPE_LABELS[note.note_type]}
                    </span>
                    <h3 className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {note.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Xóa ghi chú"
                    onClick={() => void handleDeleteNote(note.id)}
                    className="rounded p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                {note.content && (
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {note.content}
                  </p>
                )}
                {note.tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {note.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="num-tabular text-[11px] text-slate-400">
                  {formatLocalDateKey(new Date(note.updated_at))}
                </span>
                <button
                  type="button"
                  disabled={extractingId === note.id}
                  onClick={() => void handleExtract(note)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>{extractingId === note.id ? 'Đang tách...' : 'AI tách việc'}</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
