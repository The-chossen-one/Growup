import { SYSTEM_SYNC_TAG } from '../../lib/cloudSyncStore';
import type { NoteRecord, NoteType, ProposedTaskItem } from '../../lib/domainTypes';
import { extractEdgeFunctionError, getFreshAccessToken } from '../ai/aiService';
import { getCachedOfflineQuery, patchOfflineQueries } from '../../lib/offlineCache';
import {
  enqueueOfflineAction,
  isLikelyOfflineError,
  isNavigatorOnline,
} from '../../lib/offlineSync';
import { supabase } from '../../lib/supabase';
import { buildTagsWithPin, formatTagsForInput, isNotePinned, parseRawTagsInput } from './noteUtils';

export interface UpdateNoteInput {
  title: string;
  content: string;
  noteType: NoteType;
  rawTags: string;
  pinned: boolean;
}

function requireClient() {
  if (!supabase) throw new Error('Chưa cấu hình kết nối Supabase.');
  return supabase;
}

export async function listNotes(userId: string): Promise<NoteRecord[]> {
  if (!isNavigatorOnline()) {
    return getCachedOfflineQuery<NoteRecord[]>(['notes', userId], []);
  }
  const client = requireClient();
  const { data, error } = await client
    .from('notes')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  if (error) {
    if (isLikelyOfflineError(error)) {
      return getCachedOfflineQuery<NoteRecord[]>(['notes', userId], []);
    }
    throw new Error('Không tải được danh sách ghi chú.');
  }
  return ((data ?? []) as NoteRecord[]).filter(
    (note) =>
      !Array.isArray(note.tags) ||
      (!note.tags.includes('day-note') && !note.tags.includes(SYSTEM_SYNC_TAG)),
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
  const tags = parseRawTagsInput(rawTags);

  const saveOffline = () => {
    const queued = enqueueOfflineAction(
      userId,
      { type: 'create_note', payload: { userId, title: cleanTitle, content, noteType, rawTags } },
      `Thêm ghi chú: ${cleanTitle}`,
    );
    const nowIso = new Date().toISOString();
    const localNote: NoteRecord = {
      id: queued.id,
      user_id: userId,
      title: cleanTitle,
      content: content.trim(),
      note_type: noteType,
      tags,
      created_at: nowIso,
      updated_at: nowIso,
    };
    patchOfflineQueries<NoteRecord[]>(['notes'], (old) => [localNote, ...old]);
  };

  if (!isNavigatorOnline()) {
    saveOffline();
    return;
  }

  const { error } = await client.from('notes').insert({
    user_id: userId,
    title: cleanTitle,
    content: content.trim(),
    note_type: noteType,
    tags,
  });
  if (error) {
    if (isLikelyOfflineError(error)) {
      saveOffline();
      return;
    }
    throw new Error('Không lưu được ghi chú.');
  }
}

export async function updateNote(
  userId: string,
  noteId: string,
  input: UpdateNoteInput,
): Promise<void> {
  const client = requireClient();
  const cleanTitle = input.title.trim();
  if (!cleanTitle) throw new Error('Tiêu đề ghi chú không được để trống.');
  const cleanContent = input.content.trim();
  const tags = buildTagsWithPin(input.rawTags, input.pinned);
  const nowIso = new Date().toISOString();

  const saveOffline = () => {
    if (!noteId.startsWith('offline-')) {
      enqueueOfflineAction(
        userId,
        {
          type: 'update_note',
          payload: { userId, noteId, title: cleanTitle, content: cleanContent, noteType: input.noteType, tags },
        },
        `Cập nhật ghi chú: ${cleanTitle}`,
      );
    }
    patchOfflineQueries<NoteRecord[]>(['notes'], (old) =>
      old.map((n) =>
        n.id === noteId
          ? { ...n, title: cleanTitle, content: cleanContent, note_type: input.noteType, tags, updated_at: nowIso }
          : n,
      ),
    );
  };

  if (!isNavigatorOnline() || noteId.startsWith('offline-')) {
    saveOffline();
    return;
  }

  const { error } = await client
    .from('notes')
    .update({
      title: cleanTitle,
      content: cleanContent,
      note_type: input.noteType,
      tags,
      updated_at: nowIso,
    })
    .eq('id', noteId)
    .eq('user_id', userId);
  if (error) {
    if (isLikelyOfflineError(error)) {
      saveOffline();
      return;
    }
    throw new Error('Không cập nhật được ghi chú.');
  }
}

export async function toggleNotePin(userId: string, note: NoteRecord): Promise<void> {
  await updateNote(userId, note.id, {
    title: note.title,
    content: note.content,
    noteType: note.note_type,
    rawTags: formatTagsForInput(note),
    pinned: !isNotePinned(note),
  });
}

export async function deleteNote(noteId: string, userId?: string): Promise<void> {
  const client = requireClient();
  const saveOffline = () => {
    if (userId && !noteId.startsWith('offline-')) {
      enqueueOfflineAction(userId, { type: 'delete_note', payload: { noteId } }, 'Xóa ghi chú');
    }
    patchOfflineQueries<NoteRecord[]>(['notes'], (old) => old.filter((n) => n.id !== noteId));
  };
  if (!isNavigatorOnline() || noteId.startsWith('offline-')) {
    saveOffline();
    return;
  }
  const { error } = await client.from('notes').delete().eq('id', noteId);
  if (error) {
    if (isLikelyOfflineError(error) && userId) {
      saveOffline();
      return;
    }
    throw new Error('Không xóa được ghi chú.');
  }
}

export async function extractTasksFromNote(
  noteId: string,
  rawText: string,
): Promise<ProposedTaskItem[]> {
  if (!isNavigatorOnline()) {
    throw new Error('Tính năng AI tách việc cần kết nối Internet. Bạn vẫn có thể thêm việc thủ công ngay khi ngoại tuyến.');
  }
  const client = requireClient();
  const accessToken = await getFreshAccessToken();
  const { data, error } = await client.functions.invoke('ai-extract-tasks', {
    headers: { Authorization: `Bearer ${accessToken}` },
    body: { note_id: noteId, raw_text: rawText },
  });
  if (error) {
    throw new Error(await extractEdgeFunctionError(error, 'ai-extract-tasks'));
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
