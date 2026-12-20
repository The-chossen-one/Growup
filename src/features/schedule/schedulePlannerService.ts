import { encodeGoalTier, type GoalTier } from '../../lib/calendar';
import type { GoalRecord } from '../../lib/domainTypes';
import { patchOfflineQueries } from '../../lib/offlineCache';
import { enqueueOfflineAction, isLikelyOfflineError, isNavigatorOnline } from '../../lib/offlineSync';
import { buildIsoWithOffset, parseTimeToMinutes } from '../../lib/schedule';
import { supabase } from '../../lib/supabase';
import type { TaskCategory, TaskRecord } from '../../lib/types';

function requireClient() {
  if (!supabase) throw new Error('Chưa cấu hình kết nối Supabase.');
  return supabase;
}

export interface DayNoteEntry {
  id: string;
  dateKey: string;
  text: string;
}

export const DAY_NOTE_TAG = 'day-note';

export async function listTasksInRange(userId: string, startDate: string, endDate: string): Promise<TaskRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('tasks').select('*').eq('user_id', userId)
    .gte('scheduled_date', startDate).lte('scheduled_date', endDate)
    .order('scheduled_date', { ascending: true }).order('priority', { ascending: true })
    .order('scheduled_start', { ascending: true, nullsFirst: false });
  if (error) throw new Error('Không tải được danh sách nhiệm vụ theo kỳ.');
  return (data ?? []) as TaskRecord[];
}

export async function listGoalsInRange(userId: string, startDate: string, endDate: string): Promise<GoalRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('goals').select('*').eq('user_id', userId)
    .gte('target_date', startDate).lte('target_date', endDate)
    .order('target_date', { ascending: true }).order('created_at', { ascending: true });
  if (error) throw new Error('Không tải được danh sách mục tiêu theo kỳ.');
  return (data ?? []) as GoalRecord[];
}

export async function createDatedGoal(userId: string, title: string, tier: GoalTier, targetDate: string, description: string = ''): Promise<GoalRecord> {
  const client = requireClient();
  const cleanTitle = title.trim();
  if (!cleanTitle) throw new Error('Tên mục tiêu không được để trống.');
  const encoded = encodeGoalTier(tier, description);
  const saveOffline = (): GoalRecord => {
    const queued = enqueueOfflineAction(
      userId,
      { type: 'create_dated_goal', payload: { userId, title: cleanTitle, tier, targetDate, description } },
      `Thêm mục tiêu: ${cleanTitle}`,
    );
    const nowIso = new Date().toISOString();
    const local: GoalRecord = {
      id: queued.id, user_id: userId, title: cleanTitle, description: encoded,
      target_date: targetDate, status: 'active', created_at: nowIso, updated_at: nowIso,
    };
    patchOfflineQueries<GoalRecord[]>(['goals', 'list'], (old) => (Array.isArray(old) ? [...old, local] : old));
    patchOfflineQueries<GoalRecord[]>(['goals', 'range'], (old) => (Array.isArray(old) ? [...old, local] : old));
    return local;
  };
  if (!isNavigatorOnline()) return saveOffline();
  const { data, error } = await client
    .from('goals')
    .insert({ user_id: userId, title: cleanTitle, description: encoded, target_date: targetDate, status: 'active' })
    .select('*').single();
  if (error || !data) {
    if (isLikelyOfflineError(error)) return saveOffline();
    throw new Error('Không thêm được mục tiêu.');
  }
  return data as GoalRecord;
}

export async function toggleDatedGoalDone(goal: GoalRecord): Promise<void> {
  const client = requireClient();
  const nextStatus: GoalRecord['status'] = goal.status === 'completed' ? 'active' : 'completed';
  const saveOffline = () => {
    if (!goal.id.startsWith('offline-')) {
      enqueueOfflineAction(goal.user_id, { type: 'toggle_dated_goal', payload: { goal } }, `Cập nhật mục tiêu: ${goal.title}`);
    }
    const patchGoals = (old: GoalRecord[]) =>
      Array.isArray(old) ? old.map((g) => (g.id === goal.id ? { ...g, status: nextStatus } : g)) : old;
    patchOfflineQueries<GoalRecord[]>(['goals', 'list'], patchGoals);
    patchOfflineQueries<GoalRecord[]>(['goals', 'range'], patchGoals);
  };
  if (!isNavigatorOnline() || goal.id.startsWith('offline-')) { saveOffline(); return; }
  const { error } = await client.from('goals').update({ status: nextStatus }).eq('id', goal.id);
  if (error) {
    if (isLikelyOfflineError(error)) { saveOffline(); return; }
    throw new Error('Không cập nhật được trạng thái mục tiêu.');
  }
}

export async function updateGoalTitle(goalId: string, title: string, userId?: string): Promise<void> {
  const client = requireClient();
  const clean = title.trim();
  if (!clean) throw new Error('Tên mục tiêu không được để trống.');
  const saveOffline = () => {
    if (userId && !goalId.startsWith('offline-')) {
      enqueueOfflineAction(userId, { type: 'update_goal_title', payload: { goalId, title: clean } }, `Đổi tên mục tiêu: ${clean}`);
    }
    const patchGoalRename = (old: GoalRecord[]) =>
      Array.isArray(old) ? old.map((g) => (g.id === goalId ? { ...g, title: clean } : g)) : old;
    patchOfflineQueries<GoalRecord[]>(['goals', 'list'], patchGoalRename);
    patchOfflineQueries<GoalRecord[]>(['goals', 'range'], patchGoalRename);
  };
  if (!isNavigatorOnline() || goalId.startsWith('offline-')) { saveOffline(); return; }
  const { error } = await client.from('goals').update({ title: clean }).eq('id', goalId);
  if (error) {
    if (isLikelyOfflineError(error) && userId) { saveOffline(); return; }
    throw new Error('Không cập nhật được tên mục tiêu.');
  }
}

export async function listDayNotesInRange(userId: string, startDate: string, endDate: string): Promise<Record<string, DayNoteEntry>> {
  const client = requireClient();
  const { data, error } = await client
    .from('notes').select('id, content, tags').eq('user_id', userId)
    .contains('tags', [DAY_NOTE_TAG]).order('updated_at', { ascending: false });
  if (error) throw new Error('Không tải được lưu ý theo ngày.');
  const result: Record<string, DayNoteEntry> = {};
  for (const row of data ?? []) {
    const tags = Array.isArray(row.tags) ? (row.tags as string[]) : [];
    const dateTag = tags.find((t) => t.startsWith('date:'));
    if (!dateTag) continue;
    const dateKey = dateTag.slice(5);
    if (dateKey < startDate || dateKey > endDate) continue;
    if (!result[dateKey]) {
      result[dateKey] = { id: String(row.id), dateKey, text: String(row.content ?? '').trim() };
    }
  }
  return result;
}

export async function upsertDayNote(userId: string, dateKey: string, rawText: string, existingId?: string): Promise<void> {
  const client = requireClient();
  const cleanText = rawText.trim().slice(0, 180);
  const saveOffline = () => {
    const queued = enqueueOfflineAction(
      userId,
      { type: 'upsert_day_note', payload: { userId, dateKey, rawText: cleanText, existingId } },
      `Lưu ý lịch ngày ${dateKey}`,
    );
    patchOfflineQueries<Record<string, DayNoteEntry>>(['day-notes'], (old) => {
      const next = { ...old };
      if (!cleanText) { delete next[dateKey]; }
      else { next[dateKey] = { id: existingId ?? queued.id, dateKey, text: cleanText }; }
      return next;
    });
  };
  if (!isNavigatorOnline()) { saveOffline(); return; }
  if (!cleanText) {
    if (existingId && !existingId.startsWith('offline-')) {
      const { error } = await client.from('notes').delete().eq('id', existingId);
      if (error) {
        if (isLikelyOfflineError(error)) { saveOffline(); return; }
        throw new Error('Không xóa được lưu ý ngày.');
      }
    }
    return;
  }
  if (existingId && !existingId.startsWith('offline-')) {
    const { error } = await client.from('notes').update({ content: cleanText, title: `Lưu ý ${dateKey}` }).eq('id', existingId);
    if (error) {
      if (isLikelyOfflineError(error)) { saveOffline(); return; }
      throw new Error('Không cập nhật được lưu ý ngày.');
    }
    return;
  }
  const { error } = await client.from('notes').insert({
    user_id: userId, title: `Lưu ý ${dateKey}`, content: cleanText, note_type: 'note', tags: [DAY_NOTE_TAG, `date:${dateKey}`],
  });
  if (error) {
    if (isLikelyOfflineError(error)) { saveOffline(); return; }
    throw new Error('Không lưu được lưu ý ngày.');
  }
}

export interface BulkTaskPayload {
  title: string; category: TaskCategory; priority: 1 | 2 | 3 | 4; estimatedMinutes: number; startTimeHm?: string;
}

export async function bulkCreateTasksForDates(userId: string, dateKeys: string[], payload: BulkTaskPayload): Promise<number> {
  const client = requireClient();
  const cleanTitle = payload.title.trim();
  if (!cleanTitle) throw new Error('Tên nhiệm vụ không được để trống.');
  if (!dateKeys.length) throw new Error('Vui lòng chọn ít nhất 1 ngày.');
  const estimated = Math.max(5, Math.min(360, Math.round(payload.estimatedMinutes || 30)));
  const nowIso = new Date().toISOString();
  const rows = dateKeys.map((dateKey) => {
    let scheduledStart: string | null = null;
    let scheduledEnd: string | null = null;
    if (payload.startTimeHm?.trim()) {
      const startMin = parseTimeToMinutes(payload.startTimeHm, 8 * 60);
      const endMin = Math.min(23 * 60 + 55, startMin + estimated);
      scheduledStart = buildIsoWithOffset(dateKey, startMin);
      scheduledEnd = buildIsoWithOffset(dateKey, endMin);
    }
    return {
      user_id: userId, title: cleanTitle, description: '', category: payload.category, priority: payload.priority,
      estimated_minutes: estimated, scheduled_date: dateKey, scheduled_start: scheduledStart, scheduled_end: scheduledEnd, status: 'scheduled' as const,
    };
  });
  const saveOffline = () => {
    const queued = enqueueOfflineAction(
      userId,
      { type: 'bulk_create_tasks', payload: { userId, dateKeys, payload } },
      `Xếp chung nhiệm vụ (${dateKeys.length} ngày): ${cleanTitle}`,
    );
    const localRows: TaskRecord[] = rows.map((r, idx) => ({
      ...r, id: `${queued.id}-${idx}`, goal_id: null, source_note_id: null,
      actual_focus_minutes: 0, missed_count: 0, ai_generated: false, completed_at: null, created_at: nowIso, updated_at: nowIso,
    }));
    patchOfflineQueries<TaskRecord[]>(['tasks', 'range'], (old) => [...old, ...localRows]);
    for (const localRow of localRows) {
      if (localRow.scheduled_date) {
        patchOfflineQueries<TaskRecord[]>(['tasks', 'day', userId, localRow.scheduled_date], (old) => [
          ...old,
          localRow,
        ]);
      }
    }
  };
  if (!isNavigatorOnline()) { saveOffline(); return rows.length; }
  const { error } = await client.from('tasks').insert(rows);
  if (error) {
    if (isLikelyOfflineError(error)) { saveOffline(); return rows.length; }
    throw new Error('Không xếp đồng loạt được nhiệm vụ.');
  }
  return rows.length;
}

export async function bulkCreateGoalsForDates(userId: string, dateKeys: string[], title: string, tier: GoalTier, description: string = ''): Promise<number> {
  const client = requireClient();
  const cleanTitle = title.trim();
  if (!cleanTitle) throw new Error('Tên mục tiêu không được để trống.');
  if (!dateKeys.length) throw new Error('Vui lòng chọn ít nhất 1 ngày.');
  const encoded = encodeGoalTier(tier, description);
  const nowIso = new Date().toISOString();
  const rows = dateKeys.map((dateKey) => ({
    user_id: userId, title: cleanTitle, description: encoded, target_date: dateKey, status: 'active' as const,
  }));
  const saveOffline = () => {
    const queued = enqueueOfflineAction(
      userId,
      { type: 'bulk_create_goals', payload: { userId, dateKeys, title: cleanTitle, tier, description } },
      `Xếp chung mục tiêu (${dateKeys.length} ngày): ${cleanTitle}`,
    );
    const localRows: GoalRecord[] = rows.map((r, idx) => ({ ...r, id: `${queued.id}-${idx}`, created_at: nowIso, updated_at: nowIso }));
    const appendGoals = (old: GoalRecord[]) => (Array.isArray(old) ? [...old, ...localRows] : old);
    patchOfflineQueries<GoalRecord[]>(['goals', 'list'], appendGoals);
    patchOfflineQueries<GoalRecord[]>(['goals', 'range'], appendGoals);
  };
  if (!isNavigatorOnline()) { saveOffline(); return rows.length; }
  const { error } = await client.from('goals').insert(rows);
  if (error) {
    if (isLikelyOfflineError(error)) { saveOffline(); return rows.length; }
    throw new Error('Không tạo đồng loạt được mục tiêu.');
  }
  return rows.length;
}

export async function bulkUpsertDayNotes(userId: string, dateKeys: string[], rawText: string, existingNotes: Record<string, DayNoteEntry>): Promise<number> {
  if (!dateKeys.length) throw new Error('Vui lòng chọn ít nhất 1 ngày.');
  for (const dateKey of dateKeys) {
    await upsertDayNote(userId, dateKey, rawText, existingNotes[dateKey]?.id);
  }
  return dateKeys.length;
}

export interface BulkEditWeekParams {
  taskIds: string[]; goalIds: string[]; status?: 'done' | 'active'; priority?: 1 | 2 | 3 | 4; targetDate?: string; titleOverride?: string;
}

export async function bulkDeleteWeekItems(taskIds: string[], goalIds: string[], userId?: string): Promise<number> {
  const client = requireClient();
  if (!taskIds.length && !goalIds.length) throw new Error('Vui lòng tích chọn ít nhất 1 mục để xóa.');
  const taskSet = new Set(taskIds);
  const goalSet = new Set(goalIds);
  const saveOffline = () => {
    if (userId) enqueueOfflineAction(userId, { type: 'bulk_delete_week', payload: { taskIds, goalIds } }, `Xóa hàng loạt ${taskIds.length + goalIds.length} mục`);
    if (taskIds.length) patchOfflineQueries<TaskRecord[]>(['tasks'], (old) => (Array.isArray(old) ? old.filter((t) => !taskSet.has(t.id)) : old));
    if (goalIds.length) {
      const dropGoals = (old: GoalRecord[]) => (Array.isArray(old) ? old.filter((g) => !goalSet.has(g.id)) : old);
      patchOfflineQueries<GoalRecord[]>(['goals', 'list'], dropGoals);
      patchOfflineQueries<GoalRecord[]>(['goals', 'range'], dropGoals);
    }
  };
  if (!isNavigatorOnline()) { saveOffline(); return taskIds.length + goalIds.length; }
  const realTasks = taskIds.filter((id) => !id.startsWith('offline-'));
  const realGoals = goalIds.filter((id) => !id.startsWith('offline-'));
  if (realTasks.length) {
    const { error } = await client.from('tasks').delete().in('id', realTasks);
    if (error) {
      if (isLikelyOfflineError(error) && userId) { saveOffline(); return taskIds.length + goalIds.length; }
      throw new Error('Không xóa hàng loạt được nhiệm vụ.');
    }
  }
  if (realGoals.length) {
    const { error } = await client.from('goals').delete().in('id', realGoals);
    if (error) {
      if (isLikelyOfflineError(error) && userId) { saveOffline(); return taskIds.length + goalIds.length; }
      throw new Error('Không xóa hàng loạt được mục tiêu.');
    }
  }
  return taskIds.length + goalIds.length;
}

export async function bulkEditWeekItems(params: BulkEditWeekParams, userId?: string): Promise<number> {
  const client = requireClient();
  const { taskIds, goalIds, status, priority, targetDate, titleOverride } = params;
  if (!taskIds.length && !goalIds.length) throw new Error('Vui lòng tích chọn ít nhất 1 mục để sửa.');
  const cleanTitle = titleOverride?.trim();
  const taskSet = new Set(taskIds);
  const goalSet = new Set(goalIds);
  const saveOffline = () => {
    if (userId) enqueueOfflineAction(userId, { type: 'bulk_edit_week', payload: params }, `Sửa hàng loạt ${taskIds.length + goalIds.length} mục`);
    if (taskIds.length) {
      patchOfflineQueries<TaskRecord[]>(['tasks'], (old) =>
        Array.isArray(old)
          ? old.map((t) =>
              taskSet.has(t.id)
                ? {
                    ...t,
                    status: status === 'done' ? 'done' : status === 'active' ? 'scheduled' : t.status,
                    priority: priority ?? t.priority,
                    scheduled_date: targetDate ?? t.scheduled_date,
                    scheduled_start: targetDate ? null : t.scheduled_start,
                    scheduled_end: targetDate ? null : t.scheduled_end,
                    title: cleanTitle || t.title,
                  }
                : t,
            )
          : old,
      );
    }
    if (goalIds.length) {
      const editGoals = (old: GoalRecord[]) =>
        Array.isArray(old)
          ? old.map((g) =>
              goalSet.has(g.id)
                ? {
                    ...g,
                    status: status === 'done' ? 'completed' : status === 'active' ? 'active' : g.status,
                    target_date: targetDate ?? g.target_date,
                    title: cleanTitle || g.title,
                  }
                : g,
            )
          : old;
      patchOfflineQueries<GoalRecord[]>(['goals', 'list'], editGoals);
      patchOfflineQueries<GoalRecord[]>(['goals', 'range'], editGoals);
    }
  };
  if (!isNavigatorOnline()) { saveOffline(); return taskIds.length + goalIds.length; }
  const realTasks = taskIds.filter((id) => !id.startsWith('offline-'));
  const realGoals = goalIds.filter((id) => !id.startsWith('offline-'));
  if (realTasks.length) {
    const taskPatch: Record<string, unknown> = {};
    if (status === 'done') { taskPatch.status = 'done'; taskPatch.completed_at = new Date().toISOString(); }
    else if (status === 'active') { taskPatch.status = 'scheduled'; taskPatch.completed_at = null; }
    if (priority) taskPatch.priority = priority;
    if (targetDate) { taskPatch.scheduled_date = targetDate; taskPatch.scheduled_start = null; taskPatch.scheduled_end = null; }
    if (cleanTitle) taskPatch.title = cleanTitle;
    if (Object.keys(taskPatch).length) {
      const { error } = await client.from('tasks').update(taskPatch).in('id', realTasks);
      if (error) {
        if (isLikelyOfflineError(error) && userId) { saveOffline(); return taskIds.length + goalIds.length; }
        throw new Error('Không sửa hàng loạt được nhiệm vụ.');
      }
    }
  }
  if (realGoals.length) {
    const goalPatch: Record<string, unknown> = {};
    if (status === 'done') goalPatch.status = 'completed';
    else if (status === 'active') goalPatch.status = 'active';
    if (targetDate) goalPatch.target_date = targetDate;
    if (cleanTitle) goalPatch.title = cleanTitle;
    if (Object.keys(goalPatch).length) {
      const { error } = await client.from('goals').update(goalPatch).in('id', realGoals);
      if (error) {
        if (isLikelyOfflineError(error) && userId) { saveOffline(); return taskIds.length + goalIds.length; }
        throw new Error('Không sửa hàng loạt được mục tiêu.');
      }
    }
  }
  return taskIds.length + goalIds.length;
}

export function buildDateStats(items: { date: string | null; done: boolean }[]): Record<string, { total: number; done: number }> {
  const stats: Record<string, { total: number; done: number }> = {};
  for (const item of items) {
    if (!item.date) continue;
    const entry = stats[item.date] ?? { total: 0, done: 0 };
    entry.total += 1;
    if (item.done) entry.done += 1;
    stats[item.date] = entry;
  }
  return stats;
}
