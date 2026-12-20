import { isCloudSyncDirty, pullCloudSyncBlob, pushCloudSyncBlob } from './cloudSyncStore';

export interface TaskSubtaskItem {
  id: string;
  title: string;
  done: boolean;
}

export interface GoalMetricConfig {
  current: number;
  target: number;
  unit: string;
}

const SUBTASKS_PREFIX = 'novalife-task-subtasks:v1:';
const GOAL_METRICS_PREFIX = 'novalife-goal-metrics:v1:';

function readRecord<T>(key: string): Record<string, T> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, T>)
      : {};
  } catch {
    return {};
  }
}

function writeRecord<T>(key: string, value: Record<string, T>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAllTaskSubtasks(userId: string): Record<string, TaskSubtaskItem[]> {
  if (!userId) return {};
  return readRecord<TaskSubtaskItem[]>(`${SUBTASKS_PREFIX}${userId}`);
}

export function saveTaskSubtasks(
  userId: string,
  taskId: string,
  items: TaskSubtaskItem[],
): Record<string, TaskSubtaskItem[]> {
  const all = loadAllTaskSubtasks(userId);
  const next = { ...all };
  if (items.length === 0) {
    delete next[taskId];
  } else {
    next[taskId] = items.slice(0, 30);
  }
  writeRecord(`${SUBTASKS_PREFIX}${userId}`, next);
  void pushCloudSyncBlob(userId, 'task-subtasks', next);
  return next;
}

export async function syncTaskSubtasks(userId: string): Promise<Record<string, TaskSubtaskItem[]>> {
  const local = loadAllTaskSubtasks(userId);
  if (isCloudSyncDirty(userId, 'task-subtasks')) {
    void pushCloudSyncBlob(userId, 'task-subtasks', local);
    return local;
  }
  const remote = await pullCloudSyncBlob<Record<string, TaskSubtaskItem[]>>(userId, 'task-subtasks');
  const latestLocal = loadAllTaskSubtasks(userId);
  if (!remote?.data || typeof remote.data !== 'object') {
    if (Object.keys(latestLocal).length > 0) {
      void pushCloudSyncBlob(userId, 'task-subtasks', latestLocal);
    }
    return latestLocal;
  }
  const merged = { ...remote.data, ...latestLocal };
  writeRecord(`${SUBTASKS_PREFIX}${userId}`, merged);
  return merged;
}

export function computeSubtaskSummary(items?: TaskSubtaskItem[]): {
  total: number;
  done: number;
  pct: number;
} {
  if (!items || items.length === 0) return { total: 0, done: 0, pct: 0 };
  const done = items.filter((item) => item.done).length;
  return {
    total: items.length,
    done,
    pct: Math.round((done / items.length) * 100),
  };
}

export function loadAllGoalMetrics(userId: string): Record<string, GoalMetricConfig> {
  if (!userId) return {};
  return readRecord<GoalMetricConfig>(`${GOAL_METRICS_PREFIX}${userId}`);
}

export function saveGoalMetric(
  userId: string,
  goalId: string,
  metric: GoalMetricConfig,
): Record<string, GoalMetricConfig> {
  const all = loadAllGoalMetrics(userId);
  const target = Math.max(1, Number(metric.target) || 1);
  const current = Math.max(0, Number(metric.current) || 0);
  const unit = metric.unit.trim().slice(0, 20) || 'đơn vị';
  const next: Record<string, GoalMetricConfig> = {
    ...all,
    [goalId]: { current, target, unit },
  };
  writeRecord(`${GOAL_METRICS_PREFIX}${userId}`, next);
  void pushCloudSyncBlob(userId, 'goal-metrics', next);
  return next;
}

export function removeGoalMetric(
  userId: string,
  goalId: string,
): Record<string, GoalMetricConfig> {
  const all = loadAllGoalMetrics(userId);
  if (!(goalId in all)) return all;
  const next = { ...all };
  delete next[goalId];
  writeRecord(`${GOAL_METRICS_PREFIX}${userId}`, next);
  void pushCloudSyncBlob(userId, 'goal-metrics', next);
  return next;
}

export async function syncGoalMetrics(userId: string): Promise<Record<string, GoalMetricConfig>> {
  const local = loadAllGoalMetrics(userId);
  if (isCloudSyncDirty(userId, 'goal-metrics')) {
    void pushCloudSyncBlob(userId, 'goal-metrics', local);
    return local;
  }
  const remote = await pullCloudSyncBlob<Record<string, GoalMetricConfig>>(userId, 'goal-metrics');
  const latestLocal = loadAllGoalMetrics(userId);
  if (!remote?.data || typeof remote.data !== 'object') {
    if (Object.keys(latestLocal).length > 0) {
      void pushCloudSyncBlob(userId, 'goal-metrics', latestLocal);
    }
    return latestLocal;
  }
  const merged = { ...remote.data, ...latestLocal };
  writeRecord(`${GOAL_METRICS_PREFIX}${userId}`, merged);
  return merged;
}

export function computeGoalMetricPct(metric: GoalMetricConfig): number {
  const target = Math.max(1, Number(metric.target) || 1);
  const current = Math.max(0, Number(metric.current) || 0);
  return Math.min(100, Math.round((current / target) * 100));
}
