import { useState, type FormEvent } from 'react';
import { BookOpen } from 'lucide-react';
import type { NoteType } from '../../lib/domainTypes';

export const NOTE_TYPE_LABELS: Record<NoteType, string> = {
  journal: 'Nhật ký',
  note: 'Ghi chú',
  idea: 'Ý tưởng',
};

interface NoteComposerFormProps {
  busy: boolean;
  onCreate: (title: string, content: string, noteType: NoteType, rawTags: string) => Promise<boolean>;
}

export function NoteComposerForm({ busy, onCreate }: NoteComposerFormProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [noteType, setNoteType] = useState<NoteType>('journal');
  const [rawTags, setRawTags] = useState('');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ok = await onCreate(title, content, noteType, rawTags);
    if (ok) {
      setTitle('');
      setContent('');
      setRawTags('');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="glass-panel space-y-3 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <BookOpen className="h-4 w-4 text-amber-500" aria-hidden="true" />
          <span>Viết Ghi chú / Nhật ký mới</span>
        </h2>
        <select
          aria-label="Phân loại ghi chú"
          value={noteType}
          onChange={(e) => setNoteType(e.target.value as NoteType)}
          className="rounded-xl border border-stone-300 bg-white/80 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950/80"
        >
          {Object.entries(NOTE_TYPE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>

      <input
        aria-label="Tiêu đề ghi chú"
        type="text"
        required
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Tiêu đề ngắn..."
        className="w-full rounded-xl border border-stone-300 bg-white/80 px-3 py-2 text-sm outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/80"
      />

      <textarea
        aria-label="Nội dung ghi chú"
        rows={4}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="Ghi lại suy nghĩ, tổng kết hoặc ý tưởng. Nội dung này không tự đổ vào lịch trừ khi bạn bấm AI tách việc và duyệt."
        className="w-full rounded-xl border border-stone-300 bg-white/80 px-3 py-2 text-sm outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950/80"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          aria-label="Thẻ phân loại"
          type="text"
          value={rawTags}
          onChange={(e) => setRawTags(e.target.value)}
          placeholder="Thẻ cách nhau dấu phẩy (VD: ky-luat, tap-luyen)"
          className="min-w-[220px] flex-1 rounded-xl border border-stone-300 bg-white/80 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950/80"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 active:scale-95 disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950"
        >
          Lưu ghi chú
        </button>
      </div>
    </form>
  );
}
