import { isNavigatorOnline } from './offlineSync';
import { supabase } from './supabase';

export type CloudSyncNamespace =
  | 'finance-debts'
  | 'finance-jars'
  | 'finance-fixed-bills'
  | 'recurring-tasks'
  | 'energy-sleep-logs'
  | 'habit-schedules'
  | 'task-subtasks'
  | 'goal-metrics'
  | 'life-rpg'
  | 'workout-logs'
  | 'impulse-vault'
  | 'challenge-sprints';

export const SYSTEM_SYNC_TAG = 'system-sync';
const MAX_SYNC_PAYLOAD_CHARS = 250_000;
const DIRTY_PREFIX = 'novalife-cloud-sync-dirty:v1:';

function dirtyKey(userId: string, namespace: CloudSyncNamespace): string {
  return `${DIRTY_PREFIX}${userId}:${namespace}`;
}

export function markCloudSyncDirty(userId: string, namespace: CloudSyncNamespace): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(dirtyKey(userId, namespace), String(Date.now()));
  } catch { /* ignore storage restrictions */ }
}

export function clearCloudSyncDirty(userId: string, namespace: CloudSyncNamespace): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.removeItem(dirtyKey(userId, namespace));
  } catch { /* ignore storage restrictions */ }
}

export function isCloudSyncDirty(userId: string, namespace: CloudSyncNamespace): boolean {
  if (typeof window === 'undefined' || !userId) return false;
  try {
    return window.localStorage.getItem(dirtyKey(userId, namespace)) !== null;
  } catch {
    return false;
  }
}

function nsTag(namespace: CloudSyncNamespace): string {
  return `sync:${namespace}`;
}

export async function pullCloudSyncBlob<T>(
  userId: string,
  namespace: CloudSyncNamespace,
): Promise<{ data: T; updatedAt: string } | null> {
  if (!supabase || !userId || !isNavigatorOnline()) return null;
  try {
    const { data, error } = await supabase
      .from('notes')
      .select('id, content, updated_at')
      .eq('user_id', userId)
      .contains('tags', [SYSTEM_SYNC_TAG, nsTag(namespace)])
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !data || typeof data.content !== 'string') return null;
    const parsed = JSON.parse(data.content) as T;
    return { data: parsed, updatedAt: String(data.updated_at ?? '') };
  } catch {
    return null;
  }
}

export async function pushCloudSyncBlob<T>(
  userId: string,
  namespace: CloudSyncNamespace,
  payload: T,
): Promise<boolean> {
  if (!supabase || !userId || !isNavigatorOnline()) {
    markCloudSyncDirty(userId, namespace);
    return false;
  }
  let serialized: string;
  try {
    serialized = JSON.stringify(payload);
  } catch {
    return false;
  }
  if (serialized.length > MAX_SYNC_PAYLOAD_CHARS) return false;

  try {
    const { data: existing } = await supabase
      .from('notes')
      .select('id')
      .eq('user_id', userId)
      .contains('tags', [SYSTEM_SYNC_TAG, nsTag(namespace)])
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing?.id) {
      const { error } = await supabase
        .from('notes')
        .update({ content: serialized })
        .eq('id', existing.id)
        .eq('user_id', userId);
      if (!error) {
        clearCloudSyncDirty(userId, namespace);
        return true;
      }
      markCloudSyncDirty(userId, namespace);
      return false;
    }

    const { error } = await supabase.from('notes').insert({
      user_id: userId,
      title: `Sync ${namespace}`,
      content: serialized,
      note_type: 'note',
      tags: [SYSTEM_SYNC_TAG, nsTag(namespace)],
    });
    if (!error) {
      clearCloudSyncDirty(userId, namespace);
      return true;
    }
    markCloudSyncDirty(userId, namespace);
    return false;
  } catch {
    markCloudSyncDirty(userId, namespace);
    return false;
  }
}
