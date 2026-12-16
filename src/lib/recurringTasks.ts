import { pullCloudSyncBlob, pushCloudSyncBlob } from './cloudSyncStore';
import type { TaskCategory } from './types';

export type RecurringFrequency = 'daily' | 'weekdays' | 'monthly';

export interface RecurringTaskRule {
  id: string;
  title: string;
  category: TaskCategory;
  priority: 1 | 2 | 3 | 4;
  estimatedMinutes: number;
  startTimeHm?: string;
  frequency: RecurringFrequency;
  daysOfWeek: number[]; // ISO: 1 = Mon .. 7 = Sun
  dayOfMonth: number; // 1..31
  enabled: boolean;
  lastGeneratedDate?: string;
  createdAt: string;
}

const STORAGE_PREFIX = 'novalife-recurring-tasks:v1:';
const VALID_CATS = new Set<TaskCategory>(['work', 'health', 'study', 'finance', 'personal']);

export function getIsoWeekdayFromDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  const jsDay = dt.getUTCDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 7 : jsDay;
}

export function getDaysInMonthForDateKey(dateKey: string): number {
  const [y, m] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, m || 1, 0)).getUTCDate();
}

export function shouldGenerateRuleForDate(rule: RecurringTaskRule, dateKey: string): boolean {
  if (!rule.enabled) return false;
  if (rule.lastGeneratedDate === dateKey) return false;
  if (rule.frequency === 'daily') return true;
  if (rule.frequency === 'weekdays') {
    const weekday = getIsoWeekdayFromDateKey(dateKey);
    return rule.daysOfWeek.includes(weekday);
  }
  const day = Number(dateKey.split('-')[2] || 0);
  const maxDay = getDaysInMonthForDateKey(dateKey);
  const effectiveTarget = Math.min(Math.max(1, rule.dayOfMonth), maxDay);
  return day === effectiveTarget;
}

export function findDueRecurringRules(
  rules: RecurringTaskRule[],
  dateKey: string,
  existingTaskTitlesForDate: string[],
): RecurringTaskRule[] {
  const existingSet = new Set(existingTaskTitlesForDate.map((t) => t.trim().toLowerCase()));
  return rules.filter(
    (rule) =>
      shouldGenerateRuleForDate(rule, dateKey) &&
      !existingSet.has(rule.title.trim().toLowerCase()),
  );
}

export function sanitizeRecurringRules(raw: unknown): RecurringTaskRule[] {
  if (!Array.isArray(raw)) return [];
  const out: RecurringTaskRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const title = typeof o.title === 'string' ? o.title.trim() : '';
    const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : '';
    if (!title || !id) continue;
    const category: TaskCategory =
      typeof o.category === 'string' && VALID_CATS.has(o.category as TaskCategory)
        ? (o.category as TaskCategory)
        : 'personal';
    const rawPrio = Number(o.priority);
    const priority = (rawPrio >= 1 && rawPrio <= 4 ? Math.round(rawPrio) : 2) as 1 | 2 | 3 | 4;
    const est = Number(o.estimatedMinutes);
    const estimatedMinutes = Number.isFinite(est) ? Math.min(360, Math.max(5, Math.round(est))) : 30;
    const frequency: RecurringFrequency =
      o.frequency === 'daily' || o.frequency === 'weekdays' || o.frequency === 'monthly'
        ? o.frequency
        : 'daily';
    const daysOfWeek = Array.isArray(o.daysOfWeek)
      ? Array.from(
          new Set(
            o.daysOfWeek.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7),
          ),
        ).sort((a, b) => a - b)
      : [1, 3, 5];
    const dom = Number(o.dayOfMonth);
    const dayOfMonth = Number.isFinite(dom) ? Math.min(31, Math.max(1, Math.round(dom))) : 1;

    out.push({
      id,
      title,
      category,
      priority,
      estimatedMinutes,
      startTimeHm:
        typeof o.startTimeHm === 'string' && /^\d{2}:\d{2}$/.test(o.startTimeHm)
          ? o.startTimeHm
          : undefined,
      frequency,
      daysOfWeek: daysOfWeek.length ? daysOfWeek : [1, 3, 5],
      dayOfMonth,
      enabled: o.enabled !== false,
      lastGeneratedDate:
        typeof o.lastGeneratedDate === 'string' ? o.lastGeneratedDate : undefined,
      createdAt: typeof o.createdAt === 'string' ? o.createdAt : new Date().toISOString(),
    });
  }
  return out;
}

export function loadRecurringRules(userId: string): RecurringTaskRule[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    return raw ? sanitizeRecurringRules(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveRecurringRules(userId: string, rules: RecurringTaskRule[]): void {
  if (typeof window !== 'undefined' && userId) {
    try {
      window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(rules));
    } catch {
      // Ignore storage quota errors
    }
  }
  void pushCloudSyncBlob(userId, 'recurring-tasks', rules);
}

export async function syncRecurringRulesFromCloud(userId: string): Promise<RecurringTaskRule[]> {
  const local = loadRecurringRules(userId);
  const remote = await pullCloudSyncBlob<unknown>(userId, 'recurring-tasks');
  if (!remote) return local;
  const sanitized = sanitizeRecurringRules(remote.data);
  if (sanitized.length === 0 && local.length > 0) {
    void pushCloudSyncBlob(userId, 'recurring-tasks', local);
    return local;
  }
  if (typeof window !== 'undefined' && userId) {
    try {
      window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(sanitized));
    } catch {
      // Ignore storage error
    }
  }
  return sanitized;
}

export function describeRecurringRule(rule: RecurringTaskRule): string {
  if (rule.frequency === 'daily') return 'Hằng ngày';
  if (rule.frequency === 'monthly') return `Ngày ${rule.dayOfMonth} hằng tháng`;
  const labels = rule.daysOfWeek.map((d) => (d === 7 ? 'CN' : `T${d + 1}`));
  return `Thứ ${labels.join(', ')}`;
}
