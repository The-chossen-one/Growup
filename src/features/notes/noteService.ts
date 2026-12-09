import type { NoteRecord, NoteType, ProposedTaskItem } from '../../lib/domainTypes';
import { supabase } from '../../lib/supabase';

function requireClient() {
  if (!supabase) throw new Error('Chưa cấu hình kết nối Supabase.');
  return supabase;
}

export async function listNotes(userId: string): Promise<NoteRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('notes')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  if (error) throw new Error('Không tải được danh sách ghi chú.');
  return ((data ?? []) as NoteRecord[]).filter(
    (note) => !Array.isArray(note.tags) || !note.tags.includes('day-note'),
  );
}

export async function createNote(
  userId: string,
  title: string,
  content: string,
  noteType: NoteType,
  rawTags: string,
): Promise<void> {
  const client = requireClient();
  const cleanTitle = title.trim();
  if (!cleanTitle) throw new Error('Tiêu đề ghi chú không được để trống.');
  const tags = rawTags
    .split(',')
    .map((t) => t.trim().replace(/^#/, ''))
    .filter((t) => t.length > 0);

  const { error } = await client.from('notes').insert({
    user_id: userId,
    title: cleanTitle,
    content: content.trim(),
    note_type: noteType,
    tags,
  });
  if (error) throw new Error('Không lưu được ghi chú.');
}

export async function deleteNote(noteId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('notes').delete().eq('id', noteId);
  if (error) throw new Error('Không xóa được ghi chú.');
}

export async function extractTasksFromNote(
  noteId: string,
  rawText: string,
): Promise<ProposedTaskItem[]> {
  const client = requireClient();
  const { data, error } = await client.functions.invoke('ai-extract-tasks', {
    body: { note_id: noteId, raw_text: rawText },
  });
  if (error) {
    throw new Error(
      'Chưa gọi được Edge Function ai-extract-tasks. Hãy kiểm tra triển khai Edge Functions và GEMINI_API_KEY trên Supabase.',
    );
  }
  const tasks = (data as { proposed_tasks?: ProposedTaskItem[] } | null)?.proposed_tasks;
  return Array.isArray(tasks) ? tasks : [];
}

export async function approveExtractedTasks(
  userId: string,
  sourceNoteId: string,
  items: ProposedTaskItem[],
  targetDate: string | null,
): Promise<number> {
  const client = requireClient();
  if (items.length === 0) return 0;

  const rows = items.map((item) => ({
    user_id: userId,
    source_note_id: sourceNoteId,
    title: item.title.trim(),
    description: (item.notes ?? '').trim(),
    category: item.category ?? 'personal',
    priority: item.priority ?? 2,
    estimated_minutes: Math.max(5, Math.min(360, Math.round(item.estimated_minutes || 30))),
    scheduled_date: targetDate,
    status: targetDate ? 'scheduled' : 'backlog',
    ai_generated: true,
  }));

  const { error } = await client.from('tasks').insert(rows);
  if (error) throw new Error('Không đẩy được các việc đã duyệt sang Lịch.');
  return rows.length;
}
