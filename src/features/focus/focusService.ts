import { computeElapsedMinutes } from '../../lib/focus';
import {
  cancelFocusEndNotification,
  scheduleFocusEndNotification,
} from '../../lib/notifications';
import { getCachedOfflineQuery, patchOfflineQueries } from '../../lib/offlineCache';
import {
  enqueueOfflineAction,
  getLocalOfflineFocusSession,
  isLikelyOfflineError,
  isNavigatorOnline,
  setLocalOfflineFocusSession,
} from '../../lib/offlineSync';
import { supabase } from '../../lib/supabase';
import type { FocusMode, FocusSessionRecord, TaskRecord } from '../../lib/types';

function requireClient() {
  if (!supabase) {
    throw new Error('Chưa cấu hình kết nối Supabase.');
  }
  return supabase;
}

export interface FocusSessionWithTask extends FocusSessionRecord {
  task_title: string;
}

interface RawSessionRow extends FocusSessionRecord {
  tasks?: { title: string } | { title: string }[] | null;
}

function mapSession(row: RawSessionRow): FocusSessionWithTask {
  const taskRel = Array.isArray(row.tasks) ? row.tasks[0] : row.tasks;
  return {
    id: row.id,
    user_id: row.user_id,
    task_id: row.task_id,
    mode: row.mode,
    planned_minutes: row.planned_minutes,
    actual_minutes: row.actual_minutes,
    started_at: row.started_at,
    paused_at: row.paused_at,
    ended_at: row.ended_at,
    status: row.status,
    abort_reason: row.abort_reason,
    created_at: row.created_at,
    task_title: taskRel?.title ?? 'Nhiệm vụ',
  };
}

export async function getActiveFocusSession(userId: string): Promise<FocusSessionWithTask | null> {
  const local = getLocalOfflineFocusSession(userId);
  if (!isNavigatorOnline()) return local;

  const client = requireClient();
  const { data, error } = await client
    .from('focus_sessions')
    .select('*, tasks(title)')
    .eq('user_id', userId)
    .eq('status', 'running')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    if (isLikelyOfflineError(error)) return local;
    throw new Error('Không kiểm tra được phiên tập trung đang chạy.');
  }
  return data ? mapSession(data as RawSessionRow) : local;
}

export async function listRecentFocusSessions(
  userId: string,
  limit: number = 12,
): Promise<FocusSessionWithTask[]> {
  if (!isNavigatorOnline()) {
    return getCachedOfflineQuery<FocusSessionWithTask[]>(['focus', 'recent', userId], []).slice(0, limit);
  }
  const client = requireClient();
  const { data, error } = await client
    .from('focus_sessions')
    .select('*, tasks(title)')
    .eq('user_id', userId)
    .in('status', ['completed', 'aborted'])
    .order('started_at', { ascending: false })
    .limit(limit);

  if (error) {
    if (isLikelyOfflineError(error)) {
      return getCachedOfflineQuery<FocusSessionWithTask[]>(['focus', 'recent', userId], []).slice(0, limit);
    }
    throw new Error('Không tải được lịch sử phiên tập trung.');
  }
  return ((data ?? []) as RawSessionRow[]).map(mapSession);
}

export async function startFocusSession(
  userId: string,
  taskId: string,
  plannedMinutes: number,
  mode: FocusMode = 'pomodoro',
  taskTitle: string = 'Nhiệm vụ',
): Promise<FocusSessionWithTask> {
  const nowIso = new Date().toISOString();
  const safeMinutes = Math.max(5, Math.min(180, Math.round(plannedMinutes)));

  const startLocalOffline = async (): Promise<FocusSessionWithTask> => {
    const localSession: FocusSessionWithTask = {
      id: `offline-focus-${Date.now()}`,
      user_id: userId,
      task_id: taskId,
      mode,
      planned_minutes: safeMinutes,
      actual_minutes: 0,
      started_at: nowIso,
      paused_at: null,
      ended_at: null,
      status: 'running',
      abort_reason: null,
      created_at: nowIso,
      task_title: taskTitle,
    };
    setLocalOfflineFocusSession(userId, localSession);
    patchOfflineQueries<FocusSessionWithTask | null>(['focus', 'active'], () => localSession);
    await scheduleFocusEndNotification(localSession.task_title, localSession.started_at, localSession.planned_minutes);
    return localSession;
  };

  if (!isNavigatorOnline() || taskId.startsWith('offline-')) {
    return startLocalOffline();
  }

  const client = requireClient();
  const existing = await getActiveFocusSession(userId);
  if (existing) {
    await abortFocusSession(existing, 'Chuyển sang phiên tập trung mới');
  }

  const { data, error } = await client
    .from('focus_sessions')
    .insert({
      user_id: userId,
      task_id: taskId,
      mode,
      planned_minutes: safeMinutes,
      actual_minutes: 0,
      started_at: nowIso,
      status: 'running',
    })
    .select('*, tasks(title)')
    .single();

  if (error || !data) {
    if (isLikelyOfflineError(error)) return startLocalOffline();
    throw new Error('Không bắt đầu được phiên tập trung.');
  }

  await client
    .from('tasks')
    .update({ status: 'in_progress' })
    .eq('id', taskId)
    .neq('status', 'done');

  const mapped = mapSession(data as RawSessionRow);
  await scheduleFocusEndNotification(mapped.task_title, mapped.started_at, mapped.planned_minutes);
  return mapped;
}

export async function completeFocusSession(
  session: FocusSessionRecord,
  markTaskDone: boolean,
): Promise<void> {
  const endedAt = new Date().toISOString();
  const elapsed = Math.max(1, computeElapsedMinutes(session.started_at, endedAt));
  // Guard against overnight forgotten timers corrupting monthly focus stats
  const maxReasonableMinutes = Math.max(240, session.planned_minutes * 3);
  const actualMinutes = Math.min(elapsed, maxReasonableMinutes);

  const saveOffline = async () => {
    setLocalOfflineFocusSession(session.user_id, null);
    patchOfflineQueries<FocusSessionWithTask | null>(['focus', 'active'], () => null);
    const completedRecord: FocusSessionWithTask = {
      ...session,
      status: 'completed',
      ended_at: endedAt,
      actual_minutes: actualMinutes,
      task_title: 'task_title' in session ? String((session as FocusSessionWithTask).task_title) : 'Nhiệm vụ',
    };
    patchOfflineQueries<FocusSessionWithTask[]>(['focus', 'recent'], (old) =>
      Array.isArray(old) ? [completedRecord, ...old.filter((s) => s.id !== completedRecord.id)] : [completedRecord],
    );
    patchOfflineQueries<TaskRecord[]>(['tasks'], (old) =>
      Array.isArray(old)
        ? old.map((t) =>
            t.id === session.task_id
              ? {
                  ...t,
                  actual_focus_minutes: (Number(t.actual_focus_minutes) || 0) + actualMinutes,
                  status: markTaskDone ? 'done' : t.status === 'in_progress' ? 'scheduled' : t.status,
                  completed_at: markTaskDone ? endedAt : t.completed_at,
                }
              : t,
          )
        : old,
    );
    enqueueOfflineAction(
      session.user_id,
      {
        type: 'save_offline_focus',
        payload: {
          userId: session.user_id,
          taskId: session.task_id,
          sessionId: session.id,
          mode: session.mode,
          plannedMinutes: session.planned_minutes,
          actualMinutes,
          startedAt: session.started_at,
          endedAt,
          status: 'completed',
          markTaskDone,
        },
      },
      `Lưu phiên Focus (${actualMinutes} phút)`,
    );
    await cancelFocusEndNotification();
  };

  if (!isNavigatorOnline() || session.id.startsWith('offline-')) {
    await saveOffline();
    return;
  }

  const client = requireClient();
  const { error } = await client
    .from('focus_sessions')
    .update({ status: 'completed', ended_at: endedAt, actual_minutes: actualMinutes })
    .eq('id', session.id);

  if (error) {
    if (isLikelyOfflineError(error)) { await saveOffline(); return; }
    throw new Error('Không hoàn tất được phiên tập trung.');
  }

  await cancelFocusEndNotification();

  if (markTaskDone) {
    await client.from('tasks').update({ status: 'done', completed_at: endedAt }).eq('id', session.task_id);
  } else {
    await client.from('tasks').update({ status: 'scheduled' }).eq('id', session.task_id).eq('status', 'in_progress');
  }
}

export async function abortFocusSession(
  session: FocusSessionRecord,
  reason: string,
): Promise<void> {
  const endedAt = new Date().toISOString();
  const rawElapsed = computeElapsedMinutes(session.started_at, endedAt);
  // Same overnight guard as completeFocusSession
  const elapsed = Math.min(rawElapsed, Math.max(240, session.planned_minutes * 3));
  const cleanReason = reason.trim() || 'Hủy giữa chừng';

  const saveOffline = async () => {
    setLocalOfflineFocusSession(session.user_id, null);
    patchOfflineQueries<FocusSessionWithTask | null>(['focus', 'active'], () => null);
    const abortedRecord: FocusSessionWithTask = {
      ...session,
      status: 'aborted',
      ended_at: endedAt,
      actual_minutes: elapsed,
      abort_reason: cleanReason,
      task_title: 'task_title' in session ? String((session as FocusSessionWithTask).task_title) : 'Nhiệm vụ',
    };
    patchOfflineQueries<FocusSessionWithTask[]>(['focus', 'recent'], (old) =>
      Array.isArray(old) ? [abortedRecord, ...old.filter((s) => s.id !== abortedRecord.id)] : [abortedRecord],
    );
    patchOfflineQueries<TaskRecord[]>(['tasks'], (old) =>
      Array.isArray(old)
        ? old.map((t) => (t.id === session.task_id && t.status === 'in_progress' ? { ...t, status: 'scheduled' } : t))
        : old,
    );
    enqueueOfflineAction(
      session.user_id,
      {
        type: 'save_offline_focus',
        payload: {
          userId: session.user_id,
          taskId: session.task_id,
          sessionId: session.id,
          mode: session.mode,
          plannedMinutes: session.planned_minutes,
          actualMinutes: elapsed,
          startedAt: session.started_at,
          endedAt,
          status: 'aborted',
          abortReason: cleanReason,
        },
      },
      `Hủy phiên Focus (${elapsed} phút)`,
    );
    await cancelFocusEndNotification();
  };

  if (!isNavigatorOnline() || session.id.startsWith('offline-')) {
    await saveOffline();
    return;
  }

  const client = requireClient();
  const { error } = await client
    .from('focus_sessions')
    .update({ status: 'aborted', ended_at: endedAt, actual_minutes: elapsed, abort_reason: cleanReason })
    .eq('id', session.id);

  if (error) {
    if (isLikelyOfflineError(error)) { await saveOffline(); return; }
    throw new Error('Không hủy được phiên tập trung.');
  }

  await cancelFocusEndNotification();
  await client.from('tasks').update({ status: 'scheduled' }).eq('id', session.task_id).eq('status', 'in_progress');
}
