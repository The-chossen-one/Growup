import { memo, useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, CalendarCheck, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { NoteRecord, NoteType, ProposedTaskItem } from '../../lib/domainTypes';
import { formatLocalDateKey } from '../../lib/timezone';
import { useAuth } from '../auth/AuthContext';
import {
  approveExtractedTasks, createNote, deleteNote, extractTasksFromNote, listNotes,
} from '../notes/noteService';

const NOTE_LABELS: Record<NoteType, string> = {
  journal: 'Nhật ký',
  note: 'Ghi chú',
  idea: 'Ý tưởng',
};

export const TodayQuickNotesWidget = memo(function TodayQuickNotesWidget({ todayKey }: { todayKey: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [composerOpen, setComposerOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | NoteType>('all');
  const [noteType, setNoteType] = useState<NoteType>('note');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [rawTags, setRawTags] = useState('');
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

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusy(true);
    try {
      await createNote(user.id, title, content, noteType, rawTags);
      await refresh();
      setTitle('');
      setContent('');
      setRawTags('');
      setComposerOpen(false);
      setFeedback('Đã lưu ghi chú nhanh.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không lưu được ghi chú.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    try {
      await deleteNote(id, user?.id);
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
      if (!items.length) {
        setFeedback('AI không thấy đầu việc cụ thể trong ghi chú này.');
        setPreview(null);
      } else {
        setPreview({ noteId: note.id, items });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi bóc tách việc từ ghi chú.');
    } finally {
      setExtractingId(null);
    }
  };

  const handleApprove = async (asToday: boolean) => {
    if (!user || !preview) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const count = await approveExtractedTasks(user.id, preview.noteId, preview.items, asToday ? todayKey : null);
      setPreview(null);
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      setFeedback(`Đã đẩy ${count} việc sang ${asToday ? 'Lịch hôm nay' : 'Backlog'}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không đẩy được sang Lịch.');
    } finally {
      setBusy(false);
    }
  };

  const visibleNotes = useMemo(
    () => (notesQuery.data ?? []).filter((n) => filter === 'all' || n.note_type === filter),
    [notesQuery.data, filter],
  );

  return (
    <section className="glass-panel rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/70 pb-3 dark:border-slate-800">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <BookOpen className="h-4 w-4 text-sky-500" aria-hidden="true" />
          <span>Ghi chú &amp; Nhật ký nhanh ({visibleNotes.length})</span>
        </h2>
        <button
          type="button"
          onClick={() => setComposerOpen((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-400 dark:text-slate-950"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{composerOpen ? 'Thu gọn' : 'Viết nhanh'}</span>
        </button>
      </div>

      {errorMsg && <p role="alert" className="mt-2.5 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{errorMsg}</p>}
      {feedback && <p role="status" className="mt-2.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{feedback}</p>}

      {composerOpen && (
        <form onSubmit={handleCreate} className="animate-fade-up mt-3 space-y-2 rounded-xl border border-stone-200/80 bg-white/50 p-3 dark:border-slate-800 dark:bg-slate-950/40">
          <div className="flex flex-wrap gap-2">
            <select aria-label="Loại ghi chú" value={noteType} onChange={(e) => setNoteType(e.target.value as NoteType)} className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
              <option value="note">Ghi chú</option>
              <option value="journal">Nhật ký</option>
              <option value="idea">Ý tưởng</option>
            </select>
            <input aria-label="Tiêu đề ghi chú" type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tiêu đề ngắn..." className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <textarea aria-label="Nội dung ghi chú" rows={2} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Ghi nhanh suy nghĩ, nhật ký hoặc ý tưởng..." className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
          <div className="flex gap-2">
            <input aria-label="Thẻ tag" type="text" value={rawTags} onChange={(e) => setRawTags(e.target.value)} placeholder="Tag (tùy chọn, VD: học, sách)" className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950" />
            <button type="submit" disabled={busy} className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950">
              Lưu
            </button>
          </div>
        </form>
      )}

      {preview && (
        <div className="mt-3 rounded-xl border border-amber-400/60 bg-amber-500/8 p-3 text-xs">
          <p className="flex items-center gap-1.5 font-semibold">
            <CalendarCheck className="h-3.5 w-3.5 text-amber-600" />
            <span>Duyệt {preview.items.length} việc AI tách từ ghi chú</span>
          </p>
          <ul className="mt-2 space-y-1">
            {preview.items.map((it, idx) => (
              <li key={`${it.title}-${idx}`} className="flex justify-between">
                <span>[P{it.priority}] {it.title}</span>
                <span className="num-tabular text-slate-500">{it.estimated_minutes}p</span>
              </li>
            ))}
          </ul>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <button type="button" disabled={busy} onClick={() => void handleApprove(true)} className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-amber-400 dark:text-slate-950">Đưa vào Hôm nay</button>
            <button type="button" disabled={busy} onClick={() => void handleApprove(false)} className="rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] dark:border-slate-700">Đưa vào Backlog</button>
            <button type="button" onClick={() => setPreview(null)} className="px-2 py-1 text-[11px] text-slate-500">Hủy</button>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-1.5">
        {(['all', 'note', 'journal', 'idea'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
              filter === k
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'border border-stone-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            {k === 'all' ? 'Tất cả' : NOTE_LABELS[k]}
          </button>
        ))}
      </div>

      {!visibleNotes.length ? (
        <p className="mt-3 text-xs text-slate-500">Chưa có ghi chú nào. Bấm "Viết nhanh" để tạo mới.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {visibleNotes.slice(0, 6).map((note) => (
            <li key={note.id} className="rounded-xl border border-stone-200/80 bg-white/50 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {NOTE_LABELS[note.note_type]} • {formatLocalDateKey(new Date(note.updated_at))}
                  </span>
                  <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100">{note.title}</p>
                  {note.content && <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">{note.content}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={extractingId === note.id}
                    onClick={() => void handleExtract(note)}
                    title="AI bóc tách đầu việc sang Lịch"
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2 py-1 text-[10px] font-medium hover:bg-stone-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <Sparkles className="h-3 w-3 text-amber-500" />
                    <span>{extractingId === note.id ? '...' : 'Tách việc'}</span>
                  </button>
                  <button type="button" aria-label="Xóa ghi chú" onClick={() => void handleDelete(note.id)} className="rounded p-1 text-slate-400 hover:text-rose-500">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
});
