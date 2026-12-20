import { supabase } from '../../lib/supabase';
import { getMonthDateRange } from '../../lib/calendar';
import { getCachedOfflineQuery, loadLocalSettings, patchOfflineQueries } from '../../lib/offlineCache';
import {
  enqueueOfflineAction,
  isLikelyOfflineError,
  isNavigatorOnline,
} from '../../lib/offlineSync';
import { buildIsoWithOffset, parseTimeToMinutes } from '../../lib/schedule';
import { DEFAULT_TIMEZONE } from '../../lib/timezone';
import type { ScheduledPlacement, TaskCategory, TaskRecord, UserSettings } from '../../lib/types';

function requireClient() {
  if (!supabase) {
    throw new Error('Chưa cấu hình kết nối Supabase.');
  }
  return supabase;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  category: TaskCategory;
  priority: 1 | 2 | 3 | 4;
  estimated_minutes: number;
  scheduled_date: string | null;
  start_time_hm?: string;
  goal_id?: string | null;
}

export async function listTasksByDate(userId: string, dateKey: string): Promise<TaskRecord[]> {
  if (!isNavigatorOnline()) {
    return getCachedOfflineQuery<TaskRecord[]>(['tasks', 'day', userId, dateKey], []);
  }
  const client = requireClient();
  const { data, error } = await client
    .from('tasks')
    .select('*')
    .eq('user_id', userId)
    .eq('scheduled_date', dateKey)
    .order('scheduled_start', { ascending: true, nullsFirst: false })
    .order('priority', { ascending: true });

  if (error) {
    if (isLikelyOfflineError(error)) {
      return getCachedOfflineQuery<TaskRecord[]>(['tasks', 'day', userId, dateKey], []);
    }
    throw new Error('Không tải được danh sách nhiệm vụ trong ngày.');
  }
  return (data ?? []) as TaskRecord[];
}

export async function listBacklogTasks(userId: string): Promise<TaskRecord[]> {
  if (!isNavigatorOnline()) {
    return getCachedOfflineQuery<TaskRecord[]>(['tasks', 'backlog', userId], []);
  }
  const client = requireClient();
  const { data, error } = await client
    .from('tasks')
    .select('*')
    .eq('user_id', userId)
    .in('status', ['backlog', 'carried_over'])
    .is('scheduled_date', null)
    .is('scheduled_start', null)
    .order('priority', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    if (isLikelyOfflineError(error)) {
      return getCachedOfflineQuery<TaskRecord[]>(['tasks', 'backlog', userId], []);
    }
    throw new Error('Không tải được danh sách việc chờ xếp lịch.');
  }
  return (data ?? []) as TaskRecord[];
}

export async function createTask(userId: string, input: CreateTaskInput): Promise<TaskRecord> {
  const client = requireClient();
  const cleanTitle = input.title.trim();
  if (!cleanTitle) {
    throw new Error('Tên nhiệm vụ không được để trống.');
  }

  const estimated = Math.max(5, Math.min(360, Math.round(input.estimated_minutes)));
  let scheduledStart: string | null = null;
  let scheduledEnd: string | null = null;

  if (input.scheduled_date && input.start_time_hm && input.start_time_hm.trim()) {
    const startMin = parseTimeToMinutes(input.start_time_hm, 8 * 60);
    const endMin = Math.min(23 * 60 + 55, startMin + estimated);
    scheduledStart = buildIsoWithOffset(input.scheduled_date, startMin);
    scheduledEnd = buildIsoWithOffset(input.scheduled_date, endMin);
  }

  const status = input.scheduled_date ? 'scheduled' : 'backlog';
  const nowIso = new Date().toISOString();

  const buildLocalTask = (id: string): TaskRecord => ({
    id,
    user_id: userId,
    goal_id: input.goal_id ?? null,
    source_note_id: null,
    title: cleanTitle,
    description: (input.description ?? '').trim(),
    category: input.category,
    priority: input.priority,
    estimated_minutes: estimated,
    actual_focus_minutes: 0,
    scheduled_date: input.scheduled_date,
    scheduled_start: scheduledStart,
    scheduled_end: scheduledEnd,
    status,
    missed_count: 0,
    ai_generated: false,
    completed_at: null,
    created_at: nowIso,
    updated_at: nowIso,
  });

  const saveOffline = (): TaskRecord => {
    const queued = enqueueOfflineAction(
      userId,
      { type: 'create_task', payload: { userId, input } },
      `Thêm nhiệm vụ: ${cleanTitle}`,
    );
    const localTask = buildLocalTask(queued.id);
    patchOfflineQueries<TaskRecord[]>(['tasks', 'range'], (old) => [...old, localTask]);
    if (input.scheduled_date) {
      patchOfflineQueries<TaskRecord[]>(['tasks', 'day', userId, input.scheduled_date], (old) => [
        ...old,
        localTask,
      ]);
    } else {
      patchOfflineQueries<TaskRecord[]>(['tasks', 'backlog'], (old) => [...old, localTask]);
    }
    return localTask;
  };

  if (!isNavigatorOnline()) return saveOffline();

  const { data, error } = await client
    .from('tasks')
    .insert({
      user_id: userId,
      goal_id: input.goal_id ?? null,
      title: cleanTitle,
      description: (input.description ?? '').trim(),
      category: input.category,
      priority: input.priority,
      estimated_minutes: estimated,
      scheduled_date: input.scheduled_date,
      scheduled_start: scheduledStart,
      scheduled_end: scheduledEnd,
      status,
    })
    .select('*')
    .single();

  if (error || !data) {
    if (isLikelyOfflineError(error)) return saveOffline();
    throw new Error('Không tạo được nhiệm vụ mới.');
  }
  return data as TaskRecord;
}

export async function toggleTaskDone(task: TaskRecord): Promise<void> {
  const client = requireClient();
  const markingDone = task.status !== 'done';
  const nextStatus = markingDone
    ? 'done'
    : task.scheduled_date
      ? 'scheduled'
      : 'backlog';
  const completedAt = markingDone ? new Date().toISOString() : null;

  const patchLocal = (status: TaskRecord['status'], doneAt: string | null) => {
    patchOfflineQueries<TaskRecord[]>(['tasks'], (old) =>
      Array.isArray(old)
        ? old.map((t) => (t.id === task.id ? { ...t, status, completed_at: doneAt } : t))
        : old,
    );
  };

  patchLocal(nextStatus, completedAt);

  if (!isNavigatorOnline() || task.id.startsWith('offline-')) {
    enqueueOfflineAction(
      task.user_id,
      { type: 'toggle_task_done', payload: { task } },
      `${markingDone ? 'Hoàn thành' : 'Mở lại'}: ${task.title}`,
    );
    return;
  }

  const { error } = await client
    .from('tasks')
    .update({ status: nextStatus, completed_at: completedAt })
    .eq('id', task.id);

  if (error) {
    if (isLikelyOfflineError(error)) {
      enqueueOfflineAction(
        task.user_id,
        { type: 'toggle_task_done', payload: { task } },
        `${markingDone ? 'Hoàn thành' : 'Mở lại'}: ${task.title}`,
      );
      return;
    }
    patchLocal(task.status, task.completed_at);
    throw new Error('Không cập nhật được trạng thái nhiệm vụ.');
  }
}

export async function markTaskMissed(task: TaskRecord): Promise<void> {
  if (task.status === 'done' || task.status === 'missed') return;
  const nextMissedCount = task.missed_count + 1;
  const applyLocal = (status: TaskRecord['status'], missedCount: number) => {
    patchOfflineQueries<TaskRecord[]>(['tasks'], (old) =>
      Array.isArray(old)
        ? old.map((t) =>
            t.id === task.id ? { ...t, status, missed_count: missedCount } : t,
          )
        : old,
    );
  };
  applyLocal('missed', nextMissedCount);
  const queueOffline = () => {
    if (!task.id.startsWith('offline-')) {
      enqueueOfflineAction(
        task.user_id,
        { type: 'mark_task_missed', payload: { task } },
        `Quá giờ chưa hoàn thành: ${task.title}`,
      );
    }
  };
  if (!isNavigatorOnline() || task.id.startsWith('offline-')) {
    queueOffline();
    return;
  }
  const client = requireClient();
  const { error } = await client
    .from('tasks')
    .update({ status: 'missed', missed_count: nextMissedCount })
    .eq('id', task.id)
    .neq('status', 'done');
  if (error) {
    if (isLikelyOfflineError(error)) {
      queueOffline();
      return;
    }
    applyLocal(task.status, task.missed_count);
    throw new Error('Không cập nhật được trạng thái quá giờ.');
  }
}

export async function applySchedulePlacements(
  placements: ScheduledPlacement[],
  userId?: string,
): Promise<void> {
  if (!placements.length) return;
  const byId = new Map(placements.map((p) => [p.taskId, p]));
  const applyLocal = () => {
    patchOfflineQueries<TaskRecord[]>(['tasks'], (old) =>
      Array.isArray(old)
        ? old.map((t) => {
            const p = byId.get(t.id);
            return p
              ? {
                  ...t,
                  scheduled_date: p.scheduledDate,
                  scheduled_start: p.scheduledStart,
                  scheduled_end: p.scheduledEnd,
                  status: 'scheduled',
                }
              : t;
          })
        : old,
    );
  };
  if (!isNavigatorOnline()) {
    applyLocal();
    if (userId) {
      enqueueOfflineAction(
        userId,
        { type: 'apply_placements', payload: { placements } },
        `Tự động xếp ${placements.length} khung giờ`,
      );
    }
    return;
  }
  const client = requireClient();
  for (const item of placements) {
    if (item.taskId.startsWith('offline-')) continue;
    const { error } = await client
      .from('tasks')
      .update({
        scheduled_date: item.scheduledDate,
        scheduled_start: item.scheduledStart,
        scheduled_end: item.scheduledEnd,
        status: 'scheduled',
      })
      .eq('id', item.taskId);
    if (error) {
      if (isLikelyOfflineError(error) && userId) {
        applyLocal();
        enqueueOfflineAction(
          userId,
          { type: 'apply_placements', payload: { placements } },
          `Tự động xếp ${placements.length} khung giờ`,
        );
        return;
      }
      throw new Error('Lỗi khi lưu khung giờ tự động.');
    }
  }
}

export async function carryOverTask(task: TaskRecord, nextDateKey: string): Promise<void> {
  const client = requireClient();
  const patch = { scheduled_date: nextDateKey, scheduled_start: null, scheduled_end: null, status: 'carried_over' as const, missed_count: task.missed_count + 1 };
  const saveOffline = () => {
    enqueueOfflineAction(task.user_id, { type: 'carry_over_task', payload: { task, nextDateKey } }, `Dời việc sang ${nextDateKey}: ${task.title}`);
    patchOfflineQueries<TaskRecord[]>(['tasks'], (old) => (Array.isArray(old) ? old.map((t) => (t.id === task.id ? { ...t, ...patch } : t)) : old));
  };
  if (!isNavigatorOnline() || task.id.startsWith('offline-')) { saveOffline(); return; }
  const { error } = await client.from('tasks').update(patch).eq('id', task.id);
  if (error) {
    if (isLikelyOfflineError(error)) { saveOffline(); return; }
    throw new Error('Không dời được nhiệm vụ sang ngày tiếp theo.');
  }
}

export async function deleteTask(taskId: string, userId?: string): Promise<void> {
  const client = requireClient();
  const saveOffline = () => {
    if (userId && !taskId.startsWith('offline-')) {
      enqueueOfflineAction(userId, { type: 'delete_task', payload: { taskId } }, 'Xóa nhiệm vụ');
    }
    patchOfflineQueries<TaskRecord[]>(['tasks'], (old) => (Array.isArray(old) ? old.filter((t) => t.id !== taskId) : old));
  };
  if (!isNavigatorOnline() || taskId.startsWith('offline-')) { saveOffline(); return; }
  const { error } = await client.from('tasks').delete().eq('id', taskId);
  if (error) {
    if (isLikelyOfflineError(error) && userId) { saveOffline(); return; }
    throw new Error('Không xóa được nhiệm vụ.');
  }
}

export async function fetchUserScheduleConfig(userId: string): Promise<{ timezone: string; workStartTime: string; workEndTime: string; defaultFocusMinutes: number }> {
  const cached = loadLocalSettings<UserSettings>(userId);
  if (!isNavigatorOnline()) {
    return {
      timezone: cached?.timezone ?? DEFAULT_TIMEZONE,
      workStartTime: String(cached?.work_start_time ?? '08:00').slice(0, 5),
      workEndTime: String(cached?.work_end_time ?? '22:00').slice(0, 5),
      defaultFocusMinutes: Number(cached?.default_focus_minutes ?? 25),
    };
  }
  const client = requireClient();
  const { data } = await client
    .from('user_settings')
    .select('timezone, work_start_time, work_end_time, default_focus_minutes')
    .eq('user_id', userId)
    .maybeSingle();
  return {
    timezone: data?.timezone ?? cached?.timezone ?? DEFAULT_TIMEZONE,
    workStartTime: String(data?.work_start_time ?? cached?.work_start_time ?? '08:00').slice(0, 5),
    workEndTime: String(data?.work_end_time ?? cached?.work_end_time ?? '22:00').slice(0, 5),
    defaultFocusMinutes: Number(data?.default_focus_minutes ?? cached?.default_focus_minutes ?? 25),
  };
}

export interface DayTaskStat {
  total: number;
  done: number;
}

export async function listTaskStatsForMonth(userId: string, monthKey: string): Promise<Record<string, DayTaskStat>> {
  const client = requireClient();
  const { startDate, endDate } = getMonthDateRange(monthKey);
  const { data, error } = await client
    .from('tasks').select('scheduled_date, status').eq('user_id', userId)
    .gte('scheduled_date', startDate).lte('scheduled_date', endDate);
  if (error) throw new Error('Không tải được tổng quan nhiệm vụ theo tháng.');
  const stats: Record<string, DayTaskStat> = {};
  for (const row of data ?? []) {
    const dateKey = row.scheduled_date ? String(row.scheduled_date) : null;
    if (!dateKey) continue;
    const entry = stats[dateKey] ?? { total: 0, done: 0 };
    entry.total += 1;
    if (row.status === 'done') entry.done += 1;
    stats[dateKey] = entry;
  }
  return stats;
}
