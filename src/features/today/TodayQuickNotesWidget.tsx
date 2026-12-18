import { memo, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen, CalendarCheck, Check, ChevronDown, ChevronUp, Copy, FileText,
  ListPlus, Maximize2, Pin, Plus, Search, Sparkles, Trash2, X,
} from 'lucide-react';
import type { NoteRecord, NoteType, ProposedTaskItem } from '../../lib/domainTypes';
import { formatLocalDateKey } from '../../lib/timezone';
import { useAuth } from '../auth/AuthContext';
import {
  approveExtractedTasks, createNote, deleteNote, extractTasksFromNote,
  listNotes, toggleNotePin, updateNote, type UpdateNoteInput,
} from '../notes/noteService';
import {
  collectUniqueNoteTags, filterAndSortNotes, getVisibleNoteTags,
  isLongOrMultilineNote, isNotePinned, JOURNAL_TEMPLATE,
} from '../notes/noteUtils';
import { NoteDetailModal } from './NoteDetailModal';

const NOTE_LABELS: Record<NoteType, string> = { journal: 'Nhật ký', note: 'Ghi chú', idea: 'Ý tưởng' };
const PAGE_SIZE = 6;

export const TodayQuickNotesWidget = memo(function TodayQuickNotesWidget({ todayKey }: { todayKey: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const composerAreaRef = useRef<HTMLTextAreaElement | null>(null);

  const [composerOpen, setComposerOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | NoteType>('all');
  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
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

  useEffect(() => {
    const el = composerAreaRef.current;
    if (!composerOpen || !el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(220, Math.max(76, el.scrollHeight))}px`;
  }, [composerOpen, content]);

  const allNotes = notesQuery.data ?? [];
  const allTags = useMemo(() => collectUniqueNoteTags(allNotes, 8), [allNotes]);
  const visibleNotes = useMemo(() => filterAndSortNotes(allNotes, { filter, search, activeTag }), [allNotes, filter, search, activeTag]);
  const selectedNote = useMemo(() => (selectedNoteId ? allNotes.find((n) => n.id === selectedNoteId) ?? null : null), [allNotes, selectedNoteId]);
  const composerMetrics = useMemo(() => isLongOrMultilineNote(content), [content]);
  const refresh = async () => { await queryClient.invalidateQueries({ queryKey: ['notes'] }); };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg(null); setFeedback(null); setBusy(true);
    try {
      await createNote(user.id, title, content, noteType, rawTags);
      await refresh();
      setTitle(''); setContent(''); setRawTags(''); setComposerOpen(false);
      setFeedback('Đã lưu ghi chú nhanh.');
    } catch (err) { setErrorMsg(err instanceof Error ? err.message : 'Không lưu được ghi chú.'); }
    finally { setBusy(false); }
  };

  const handleUpdate = async (noteId: string, input: UpdateNoteInput): Promise<boolean> => {
    if (!user) return false;
    setErrorMsg(null); setFeedback(null); setBusy(true);
    try {
      await updateNote(user.id, noteId, input);
      await refresh();
      setFeedback('Đã cập nhật ghi chú.');
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không cập nhật được ghi chú.');
      return false;
    } finally { setBusy(false); }
  };

  const handleTogglePin = async (note: NoteRecord) => {
    if (!user) return;
    setErrorMsg(null); setBusy(true);
    try { await toggleNotePin(user.id, note); await refresh(); }
    catch (err) { setErrorMsg(err instanceof Error ? err.message : 'Không ghim được ghi chú.'); }
    finally { setBusy(false); }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    try {
      await deleteNote(id, user?.id);
      if (selectedNoteId === id) setSelectedNoteId(null);
      await refresh();
    } catch (err) { setErrorMsg(err instanceof Error ? err.message : 'Không xóa được ghi chú.'); }
  };

  const handleExtract = async (note: NoteRecord) => {
    setErrorMsg(null); setFeedback(null); setExtractingId(note.id);
    try {
      const items = await extractTasksFromNote(note.id, `${note.title}\n${note.content}`);
      if (!items.length) { setFeedback('AI không thấy đầu việc cụ thể trong ghi chú này.'); setPreview(null); }
      else setPreview({ noteId: note.id, items });
    } catch (err) { setErrorMsg(err instanceof Error ? err.message : 'Lỗi bóc tách việc từ ghi chú.'); }
    finally { setExtractingId(null); }
  };

  const handleApprove = async (asToday: boolean) => {
    if (!user || !preview) return;
    setErrorMsg(null); setBusy(true);
    try {
      const count = await approveExtractedTasks(user.id, preview.noteId, preview.items, asToday ? todayKey : null);
      setPreview(null);
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      setFeedback(`Đã đẩy ${count} việc sang ${asToday ? 'Lịch hôm nay' : 'Backlog'}.`);
    } catch (err) { setErrorMsg(err instanceof Error ? err.message : 'Không đẩy được sang Lịch.'); }
    finally { setBusy(false); }
  };

  const handleCopyCard = (note: NoteRecord) => {
    void navigator.clipboard?.writeText(note.content ? `${note.title}\n\n${note.content}` : note.title);
    setCopiedId(note.id);
    window.setTimeout(() => setCopiedId((cur) => (cur === note.id ? null : cur)), 2000);
  };

  return (
    <section className="glass-panel rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/70 pb-3 dark:border-slate-800">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <BookOpen className="h-4 w-4 text-sky-500" aria-hidden="true" />
          <span>Ghi chú &amp; Nhật ký nhanh ({visibleNotes.length})</span>
        </h2>
        <button type="button" onClick={() => setComposerOpen((prev) => !prev)} className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-400 dark:text-slate-950">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{composerOpen ? 'Thu gọn' : 'Viết nhanh'}</span>
        </button>
      </div>

      {errorMsg && <p role="alert" className="mt-2.5 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{errorMsg}</p>}
      {feedback && <p role="status" className="mt-2.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{feedback}</p>}

      {composerOpen && (
        <form onSubmit={handleCreate} className="animate-fade-up mt-3 space-y-2 rounded-xl border border-stone-200/80 bg-white/55 p-3 dark:border-slate-800 dark:bg-slate-950/45">
          <div className="flex flex-wrap gap-2">
            <select aria-label="Loại ghi chú" value={noteType} onChange={(e) => setNoteType(e.target.value as NoteType)} className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
              <option value="note">Ghi chú</option><option value="journal">Nhật ký</option><option value="idea">Ý tưởng</option>
            </select>
            <input aria-label="Tiêu đề ghi chú" type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tiêu đề ngắn..." className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setContent((p) => (p.trim() ? `${p.replace(/\s+$/, '')}\n- ` : '- '))} className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2 py-0.5 text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                <ListPlus className="h-3 w-3" aria-hidden="true" /><span>Gạch đầu dòng</span>
              </button>
              <button type="button" onClick={() => { setNoteType('journal'); if (!title.trim()) setTitle(`Nhật ký ${todayKey}`); setContent((p) => (p.trim() ? `${p.replace(/\s+$/, '')}\n\n${JOURNAL_TEMPLATE}` : JOURNAL_TEMPLATE)); }} className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2 py-0.5 text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                <FileText className="h-3 w-3" aria-hidden="true" /><span>Mẫu nhật ký</span>
              </button>
            </div>
            <span className="num-tabular text-[10px] text-slate-400">{composerMetrics.lineCount} dòng • {composerMetrics.charCount} ký tự</span>
          </div>
          <textarea ref={composerAreaRef} aria-label="Nội dung ghi chú" rows={3} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Ghi nhanh suy nghĩ, nhật ký hoặc danh sách nhiều dòng..." className="w-full resize-none rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-950" />
          <div className="flex gap-2">
            <input aria-label="Thẻ tag" type="text" value={rawTags} onChange={(e) => setRawTags(e.target.value)} placeholder="Tag (tùy chọn, VD: học, sách)" className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950" />
            <button type="submit" disabled={busy} className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950">Lưu</button>
          </div>
        </form>
      )}

      {preview && (
        <div className="mt-3 rounded-xl border border-amber-400/60 bg-amber-500/8 p-3 text-xs">
          <p className="flex items-center gap-1.5 font-semibold"><CalendarCheck className="h-3.5 w-3.5 text-amber-600" /><span>Duyệt {preview.items.length} việc AI tách từ ghi chú</span></p>
          <ul className="mt-2 space-y-1">
            {preview.items.map((it, idx) => (
              <li key={`${it.title}-${idx}`} className="flex justify-between"><span>[P{it.priority}] {it.title}</span><span className="num-tabular text-slate-500">{it.estimated_minutes}p</span></li>
            ))}
          </ul>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <button type="button" disabled={busy} onClick={() => void handleApprove(true)} className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-amber-400 dark:text-slate-950">Đưa vào Hôm nay</button>
            <button type="button" disabled={busy} onClick={() => void handleApprove(false)} className="rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] dark:border-slate-700">Đưa vào Backlog</button>
            <button type="button" onClick={() => setPreview(null)} className="px-2 py-1 text-[11px] text-slate-500">Hủy</button>
          </div>
        </div>
      )}

      <div className="mt-3 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[160px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input aria-label="Tìm ghi chú" type="search" value={search} onChange={(e) => { setSearch(e.target.value); setVisibleCount(PAGE_SIZE); }} placeholder="Tìm tiêu đề, nội dung, #tag..." className="w-full rounded-lg border border-stone-200 bg-white/75 py-1 pr-7 pl-8 text-xs dark:border-slate-700 dark:bg-slate-950/60" />
            {search && <button type="button" aria-label="Xóa từ khóa tìm kiếm" onClick={() => setSearch('')} className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"><X className="h-3 w-3" /></button>}
          </div>
          <div className="flex flex-wrap gap-1">
            {(['all', 'note', 'journal', 'idea'] as const).map((k) => (
              <button key={k} type="button" onClick={() => { setFilter(k); setVisibleCount(PAGE_SIZE); }} className={`rounded-lg px-2 py-1 text-[11px] font-medium ${filter === k ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'border border-stone-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>
                {k === 'all' ? 'Tất cả' : NOTE_LABELS[k]}
              </button>
            ))}
          </div>
        </div>
        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            {allTags.map((tag) => {
              const active = activeTag?.toLowerCase() === tag.toLowerCase();
              return (
                <button key={tag} type="button" onClick={() => { setActiveTag(active ? null : tag); setVisibleCount(PAGE_SIZE); }} className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition ${active ? 'bg-sky-600 text-white' : 'border border-sky-400/35 bg-sky-500/8 text-sky-700 hover:bg-sky-500/15 dark:text-sky-300'}`}>
                  #{tag}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {!visibleNotes.length ? (
        <p className="mt-3 text-xs text-slate-500">
          {allNotes.length > 0 ? 'Không tìm thấy ghi chú khớp bộ lọc hiện tại.' : 'Chưa có ghi chú nào. Bấm "Viết nhanh" để tạo mới.'}
        </p>
      ) : (
        <>
          <ul className="mt-3 space-y-2">
            {visibleNotes.slice(0, visibleCount).map((note) => {
              const pinned = isNotePinned(note);
              const tags = getVisibleNoteTags(note);
              const metrics = isLongOrMultilineNote(note.content);
              const isExpanded = Boolean(expandedIds[note.id]);
              return (
                <li key={note.id} className={`rounded-xl border p-3 transition ${pinned ? 'border-amber-400/60 bg-amber-500/6 dark:border-amber-500/40 dark:bg-amber-950/20' : 'border-stone-200/80 bg-white/55 dark:border-slate-800 dark:bg-slate-950/45'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {NOTE_LABELS[note.note_type]} • {formatLocalDateKey(new Date(note.updated_at))}
                        </span>
                        {pinned && <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300"><Pin className="h-2.5 w-2.5" aria-hidden="true" />Ghim</span>}
                        {tags.slice(0, 3).map((tag) => (
                          <button key={tag} type="button" onClick={() => setActiveTag((cur) => (cur?.toLowerCase() === tag.toLowerCase() ? null : tag))} className="rounded-full bg-sky-500/10 px-1.5 py-0.5 text-[10px] text-sky-700 hover:bg-sky-500/20 dark:text-sky-300">#{tag}</button>
                        ))}
                      </div>
                      <button type="button" onClick={() => setSelectedNoteId(note.id)} className="mt-1 block w-full text-left">
                        <p className="break-words text-xs font-semibold text-slate-900 hover:text-amber-600 dark:text-slate-100 dark:hover:text-amber-300">{note.title}</p>
                        {note.content && <p className={`mt-1 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-slate-600 dark:text-slate-300 ${isExpanded ? '' : 'line-clamp-3'}`}>{note.content}</p>}
                      </button>
                      {metrics.isOverflowing && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                          <button type="button" onClick={() => setExpandedIds((prev) => ({ ...prev, [note.id]: !isExpanded }))} className="inline-flex items-center gap-0.5 font-medium text-sky-600 hover:underline dark:text-sky-400">
                            {isExpanded ? <><ChevronUp className="h-3 w-3" />Thu gọn</> : <><ChevronDown className="h-3 w-3" />Xem đầy đủ (+{metrics.hiddenLineCount} dòng)</>}
                          </button>
                          <button type="button" onClick={() => setSelectedNoteId(note.id)} className="inline-flex items-center gap-0.5 font-medium text-amber-600 hover:underline dark:text-amber-400">
                            <Maximize2 className="h-3 w-3" />Mở toàn khung
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button type="button" aria-label="Mở đọc và chỉnh sửa" title="Mở đọc & sửa" onClick={() => setSelectedNoteId(note.id)} className="rounded p-1 text-slate-400 hover:text-sky-500"><Maximize2 className="h-3.5 w-3.5" /></button>
                      <button type="button" aria-label={pinned ? 'Bỏ ghim ghi chú' : 'Ghim ghi chú'} title={pinned ? 'Bỏ ghim' : 'Ghim lên đầu'} disabled={busy} onClick={() => void handleTogglePin(note)} className={`rounded p-1 ${pinned ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'}`}><Pin className="h-3.5 w-3.5" /></button>
                      <button type="button" aria-label="Sao chép ghi chú" title="Sao chép" onClick={() => handleCopyCard(note)} className="rounded p-1 text-slate-400 hover:text-emerald-500">{copiedId === note.id ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}</button>
                      <button type="button" disabled={extractingId === note.id} onClick={() => void handleExtract(note)} title="AI bóc tách đầu việc sang Lịch" className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-1.5 py-0.5 text-[10px] font-medium hover:bg-stone-100 dark:border-slate-700 dark:hover:bg-slate-800">
                        <Sparkles className="h-3 w-3 text-amber-500" /><span>{extractingId === note.id ? '...' : 'Tách'}</span>
                      </button>
                      <button type="button" aria-label="Xóa ghi chú" onClick={() => void handleDelete(note.id)} className="rounded p-1 text-slate-400 hover:text-rose-500"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {visibleNotes.length > PAGE_SIZE && (
            <div className="mt-2.5 flex items-center justify-center gap-2">
              {visibleCount < visibleNotes.length && (
                <button type="button" onClick={() => setVisibleCount((c) => c + PAGE_SIZE)} className="rounded-xl border border-stone-300 px-3 py-1 text-[11px] font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                  Xem thêm ({visibleNotes.length - visibleCount} ghi chú)
                </button>
              )}
              {visibleCount > PAGE_SIZE && (
                <button type="button" onClick={() => setVisibleCount(PAGE_SIZE)} className="rounded-xl px-2.5 py-1 text-[11px] text-slate-500 hover:underline">Thu gọn danh sách</button>
              )}
            </div>
          )}
        </>
      )}

      <NoteDetailModal note={selectedNote} busy={busy} extracting={Boolean(selectedNote && extractingId === selectedNote.id)} onClose={() => setSelectedNoteId(null)} onUpdate={handleUpdate} onTogglePin={handleTogglePin} onDelete={handleDelete} onExtract={handleExtract} />
    </section>
  );
});
