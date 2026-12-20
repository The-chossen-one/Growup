import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check, Copy, FileText, ListPlus, Pencil, Pin, Save, Sparkles, Trash2, X,
} from 'lucide-react';
import type { NoteRecord, NoteType } from '../../lib/domainTypes';
import { formatLocalDateKey } from '../../lib/timezone';
import type { UpdateNoteInput } from '../notes/noteService';
import {
  formatTagsForInput, getVisibleNoteTags, isLongOrMultilineNote, isNotePinned, JOURNAL_TEMPLATE,
} from '../notes/noteUtils';

const NOTE_LABELS: Record<NoteType, string> = {
  journal: 'Nhật ký',
  note: 'Ghi chú',
  idea: 'Ý tưởng',
};

interface NoteDetailModalProps {
  note: NoteRecord | null;
  busy: boolean;
  extracting: boolean;
  onClose: () => void;
  onUpdate: (noteId: string, input: UpdateNoteInput) => Promise<boolean>;
  onTogglePin: (note: NoteRecord) => Promise<void>;
  onDelete: (noteId: string) => Promise<void>;
  onExtract: (note: NoteRecord) => Promise<void>;
}

export function NoteDetailModal({
  note, busy, extracting, onClose, onUpdate, onTogglePin, onDelete, onExtract,
}: NoteDetailModalProps) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [noteType, setNoteType] = useState<NoteType>('note');
  const [rawTags, setRawTags] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const editAreaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!note) return;
    setEditing(false);
    setTitle(note.title);
    setContent(note.content);
    setNoteType(note.note_type);
    setRawTags(formatTagsForInput(note));
    setConfirmDelete(false);
  }, [note?.id]);

  const hasUnsavedDraft = Boolean(
    note &&
      editing &&
      (title !== note.title || content !== note.content || noteType !== note.note_type || rawTags !== formatTagsForInput(note)),
  );

  const requestClose = () => {
    if (busy) return;
    if (hasUnsavedDraft && typeof window !== 'undefined' && !window.confirm('Bạn đang có nội dung chỉnh sửa chưa lưu. Đóng mà không lưu?')) {
      return;
    }
    onClose();
  };

  useEffect(() => {
    if (!note) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        if (hasUnsavedDraft && !window.confirm('Bạn đang có nội dung chỉnh sửa chưa lưu. Đóng mà không lưu?')) {
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [note, busy, hasUnsavedDraft, onClose]);

  useEffect(() => {
    const el = editAreaRef.current;
    if (!editing || !el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(380, Math.max(180, el.scrollHeight))}px`;
  }, [editing, content]);

  if (!note) return null;

  const pinned = isNotePinned(note);
  const visibleTags = getVisibleNoteTags(note);
  const metrics = isLongOrMultilineNote(editing ? content : note.content);

  const handleStartEdit = () => {
    setTitle(note.title);
    setContent(note.content);
    setNoteType(note.note_type);
    setRawTags(formatTagsForInput(note));
    setConfirmDelete(false);
    setEditing(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onUpdate(note.id, { title, content, noteType, rawTags, pinned });
    if (ok) setEditing(false);
  };

  const handleCopy = async () => {
    const full = note.content ? `${note.title}\n\n${note.content}` : note.title;
    try {
      if (!navigator.clipboard) return;
      await navigator.clipboard.writeText(full);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore denied clipboard permissions
    }
  };

  const handleInsertBullet = () => {
    setContent((prev) => (prev.trim() ? `${prev.replace(/\s+$/, '')}\n- ` : '- '));
  };

  const handleInsertTemplate = () => {
    setNoteType('journal');
    setContent((prev) => (prev.trim() ? `${prev.replace(/\s+$/, '')}\n\n${JOURNAL_TEMPLATE}` : JOURNAL_TEMPLATE));
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    await onDelete(note.id);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="note-detail-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 sm:items-center sm:p-4"
      onClick={requestClose}
    >
      <div
        className="animate-fade-up flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-stone-200/90 bg-white shadow-2xl sm:rounded-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-stone-200/80 px-4 py-3 dark:border-slate-800">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px]">
            <span className="rounded-md bg-stone-100 px-2 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {NOTE_LABELS[note.note_type]}
            </span>
            <span className="num-tabular text-slate-500 dark:text-slate-400">
              {formatLocalDateKey(new Date(note.updated_at))}
            </span>
            {pinned && (
              <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                <Pin className="h-3 w-3" aria-hidden="true" />
                <span>Đã ghim</span>
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" disabled={busy} onClick={() => void onTogglePin(note)} title={pinned ? 'Bỏ ghim' : 'Ghim lên đầu'} className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${pinned ? 'border-amber-400 bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'border-stone-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>
              <Pin className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => void handleCopy()} title="Sao chép toàn bộ ghi chú" className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Đã chép' : 'Chép'}</span>
            </button>
            <button type="button" aria-label="Đóng ghi chú" disabled={busy} onClick={requestClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-stone-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {editing ? (
          <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
            <h3 id="note-detail-modal-title" className="sr-only">Chỉnh sửa ghi chú</h3>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
              <div className="flex flex-wrap gap-2">
                <select aria-label="Loại ghi chú" value={noteType} onChange={(e) => setNoteType(e.target.value as NoteType)} className="rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                  <option value="note">Ghi chú</option>
                  <option value="journal">Nhật ký</option>
                  <option value="idea">Ý tưởng</option>
                </select>
                <input aria-label="Tiêu đề ghi chú" type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tiêu đề ghi chú..." className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium dark:border-slate-700 dark:bg-slate-950" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={handleInsertBullet} className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2 py-1 text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                    <ListPlus className="h-3 w-3" aria-hidden="true" /><span>Gạch đầu dòng</span>
                  </button>
                  <button type="button" onClick={handleInsertTemplate} className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2 py-1 text-slate-600 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                    <FileText className="h-3 w-3" aria-hidden="true" /><span>Mẫu nhật ký</span>
                  </button>
                </div>
                <span className="num-tabular text-slate-400">{metrics.lineCount} dòng • {metrics.charCount} ký tự</span>
              </div>
              <textarea
                ref={editAreaRef}
                aria-label="Nội dung ghi chú"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Nhập nội dung đầy đủ, có thể xuống nhiều dòng..."
                className="w-full resize-none rounded-xl border border-stone-300 bg-white p-3 text-sm leading-relaxed dark:border-slate-700 dark:bg-slate-950"
              />
              <input aria-label="Thẻ tag" type="text" value={rawTags} onChange={(e) => setRawTags(e.target.value)} placeholder="Tag phân cách bằng dấu phẩy (VD: học, công việc, sách)" className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-stone-200/80 px-4 py-3 dark:border-slate-800">
              <button type="button" disabled={busy} onClick={() => setEditing(false)} className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300">Hủy</button>
              <button type="submit" disabled={busy} className="theme-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold disabled:opacity-50">
                <Save className="h-3.5 w-3.5" aria-hidden="true" /><span>{busy ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
              <h3 id="note-detail-modal-title" className="break-words text-base font-semibold text-slate-900 dark:text-slate-100">
                {note.title}
              </h3>
              {note.content ? (
                <div className="whitespace-pre-wrap break-words rounded-xl border border-stone-200/70 bg-stone-50/70 p-3.5 text-sm leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
                  {note.content}
                </div>
              ) : (
                <p className="text-xs italic text-slate-400">Ghi chú này chưa có nội dung chi tiết.</p>
              )}
              {visibleTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {visibleTags.map((tag) => (
                    <span key={tag} className="rounded-full border border-sky-400/35 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
              <p className="num-tabular text-[11px] text-slate-400">
                {metrics.lineCount} dòng • {metrics.charCount} ký tự
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/80 px-4 py-3 dark:border-slate-800">
              <button type="button" disabled={busy} onClick={() => void handleConfirmDelete()} className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium ${confirmDelete ? 'bg-rose-600 text-white' : 'border border-rose-300/70 text-rose-600 hover:bg-rose-50 dark:border-rose-900/70 dark:text-rose-400 dark:hover:bg-rose-950/40'}`}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{confirmDelete ? 'Bấm lại để xóa' : 'Xóa'}</span>
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={extracting || busy} onClick={() => void onExtract(note).then(() => onClose())} className="inline-flex items-center gap-1 rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-stone-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                  <span>{extracting ? 'Đang tách...' : 'AI Tách việc'}</span>
                </button>
                <button type="button" disabled={busy} onClick={handleStartEdit} className="theme-accent-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold">
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" /><span>Chỉnh sửa</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
