import { computeElapsedMinutes } from '../../lib/focus';
import {
  cancelFocusEndNotification,
  scheduleFocusEndNotification,
} from '../../lib/notifications';
import { supabase } from '../../lib/supabase';
import type { FocusMode, FocusSessionRecord } from '../../lib/types';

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
    throw new Error('Không kiểm tra được phiên tập trung đang chạy.');
  }
  return data ? mapSession(data as RawSessionRow) : null;
}

export async function listRecentFocusSessions(
  userId: string,
  limit: number = 12,
): Promise<FocusSessionWithTask[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('focus_sessions')
    .select('*, tasks(title)')
    .eq('user_id', userId)
    .in('status', ['completed', 'aborted'])
    .order('started_at', { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error('Không tải được lịch sử phiên tập trung.');
  }
  return ((data ?? []) as RawSessionRow[]).map(mapSession);
}

export async function startFocusSession(
  userId: string,
  taskId: string,
  plannedMinutes: number,
  mode: FocusMode = 'pomodoro',
): Promise<FocusSessionWithTask> {
  const client = requireClient();
  const nowIso = new Date().toISOString();

  // Close any stale running session before starting a new one
  const existing = await getActiveFocusSession(userId);
  if (existing) {
    await abortFocusSession(existing, 'Chuyển sang phiên tập trung mới');
  }

  const safeMinutes = Math.max(5, Math.min(180, Math.round(plannedMinutes)));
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
  const client = requireClient();
  const endedAt = new Date().toISOString();
  const elapsed = Math.max(1, computeElapsedMinutes(session.started_at, endedAt));

  const { error } = await client
    .from('focus_sessions')
    .update({
      status: 'completed',
      ended_at: endedAt,
      actual_minutes: Math.min(elapsed, Math.max(session.planned_minutes, elapsed)),
    })
    .eq('id', session.id);

  if (error) {
    throw new Error('Không hoàn tất được phiên tập trung.');
  }

  await cancelFocusEndNotification();

  if (markTaskDone) {
    await client
      .from('tasks')
      .update({ status: 'done', completed_at: endedAt })
      .eq('id', session.task_id);
  } else {
    await client
      .from('tasks')
      .update({ status: 'scheduled' })
      .eq('id', session.task_id)
      .eq('status', 'in_progress');
  }
}

export async function abortFocusSession(
  session: FocusSessionRecord,
  reason: string,
): Promise<void> {
  const client = requireClient();
  const endedAt = new Date().toISOString();
  const elapsed = computeElapsedMinutes(session.started_at, endedAt);

  const { error } = await client
    .from('focus_sessions')
    .update({
      status: 'aborted',
      ended_at: endedAt,
      actual_minutes: elapsed,
      abort_reason: reason.trim() || 'Hủy giữa chừng',
    })
    .eq('id', session.id);

  if (error) {
    throw new Error('Không hủy được phiên tập trung.');
  }

  await cancelFocusEndNotification();

  await client
    .from('tasks')
    .update({ status: 'scheduled' })
    .eq('id', session.task_id)
    .eq('status', 'in_progress');
}
