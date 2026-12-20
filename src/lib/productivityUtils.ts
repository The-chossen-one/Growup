import { parseTimeToMinutes } from './schedule';
import type { TaskCategory, TaskRecord } from './types';

export interface DayCapacityReport {
  plannedMinutes: number;
  availableMinutes: number;
  usagePct: number;
  isOverloaded: boolean;
  excessMinutes: number;
  deferrableTasks: TaskRecord[];
}

export interface MilestoneItem {
  id: string;
  title: string;
  targetDate: string;
  note: string;
}

export interface ScheduleTemplateTask {
  title: string;
  category: TaskCategory;
  priority: 1 | 2 | 3 | 4;
  estimatedMinutes: number;
  startTimeHm?: string;
}

export interface ScheduleTemplate {
  id: string;
  name: string;
  tasks: ScheduleTemplateTask[];
}

export interface FixedExpenseTemplate {
  id: string;
  name: string;
  kind: 'expense' | 'income';
  amount: number;
  note: string;
  /** Optional day of month (1..31) when this bill is due */
  dueDay?: number;
  /** YYYY-MM when this template was last applied/paid */
  lastPaidMonth?: string;
}

const MILESTONE_PREFIX = 'novalife-milestones:v1:';
const SCHED_TPL_PREFIX = 'novalife-sched-templates:v1:';
const FIXED_EXP_PREFIX = 'novalife-fixed-expenses:v1:';

const DEFAULT_SCHEDULE_TEMPLATES: ScheduleTemplate[] = [
  {
    id: 'tpl-deep-study',
    name: 'Ngày học sâu (2 phiên)',
    tasks: [
      { title: 'Học sâu phiên 1 (không điện thoại)', category: 'study', priority: 1, estimatedMinutes: 60, startTimeHm: '08:30' },
      { title: 'Ôn tập & ghi chú trọng tâm', category: 'study', priority: 2, estimatedMinutes: 45, startTimeHm: '14:30' },
    ],
  },
  {
    id: 'tpl-calisthenics',
    name: 'Buổi tập thể lực chuẩn',
    tasks: [
      { title: 'Khởi động & tập chính Calisthenics', category: 'health', priority: 1, estimatedMinutes: 45, startTimeHm: '17:30' },
      { title: 'Giãn cơ & bổ sung nước/đạm', category: 'health', priority: 3, estimatedMinutes: 15, startTimeHm: '18:20' },
    ],
  },
];

const DEFAULT_FIXED_EXPENSES: FixedExpenseTemplate[] = [
  { id: 'fix-rent', name: 'Tiền phòng / Nhà ở', kind: 'expense', amount: 2_500_000, note: 'Chi cố định đầu tháng', dueDay: 5 },
  { id: 'fix-net', name: 'Cước 4G / Internet', kind: 'expense', amount: 150_000, note: 'Cước tháng', dueDay: 10 },
];

export function computeDayCapacity(
  tasks: TaskRecord[],
  workStartHm: string = '08:00',
  workEndHm: string = '22:00',
): DayCapacityReport {
  const startMin = parseTimeToMinutes(workStartHm, 8 * 60);
  const endMin = parseTimeToMinutes(workEndHm, 22 * 60);
  const availableMinutes = Math.max(60, endMin - startMin);
  // Real sustainable focus capacity is ~75% of raw awake work window
  const sustainableMinutes = Math.max(60, Math.round(availableMinutes * 0.75));

  const undone = tasks.filter((t) => t.status !== 'done');
  const plannedMinutes = undone.reduce((sum, t) => sum + Math.max(5, t.estimated_minutes), 0);
  const usagePct = Math.round((plannedMinutes / sustainableMinutes) * 100);
  const isOverloaded = usagePct >= 85;
  const excessMinutes = Math.max(0, plannedMinutes - sustainableMinutes);
  const deferrableTasks = undone
    .filter((t) => t.priority >= 3)
    .sort((a, b) => b.priority - a.priority || b.estimated_minutes - a.estimated_minutes);

  return {
    plannedMinutes,
    availableMinutes: sustainableMinutes,
    usagePct,
    isOverloaded,
    excessMinutes,
    deferrableTasks,
  };
}

export function findLightestFutureDateInWeek(
  weekTasks: Pick<TaskRecord, 'scheduled_date' | 'estimated_minutes' | 'status'>[],
  selectedDate: string,
  weekDates: string[],
): string | null {
  const candidates = weekDates.filter((d) => d > selectedDate);
  if (!candidates.length) return null;

  const loadByDate = new Map<string, number>();
  for (const d of candidates) loadByDate.set(d, 0);
  for (const t of weekTasks) {
    if (!t.scheduled_date || t.status === 'done' || !loadByDate.has(t.scheduled_date)) continue;
    loadByDate.set(t.scheduled_date, (loadByDate.get(t.scheduled_date) ?? 0) + t.estimated_minutes);
  }

  let bestDate = candidates[0];
  let bestLoad = loadByDate.get(bestDate) ?? 0;
  for (const d of candidates) {
    const load = loadByDate.get(d) ?? 0;
    if (load < bestLoad) {
      bestLoad = load;
      bestDate = d;
    }
  }
  return bestDate;
}

export function computeDaysRemaining(targetDateKey: string, todayKey: string): number {
  const parseUtc = (key: string): number | null => {
    const parts = key.split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
    return Date.UTC(parts[0], parts[1] - 1, parts[2]);
  };
  const targetMs = parseUtc(targetDateKey);
  const todayMs = parseUtc(todayKey);
  if (targetMs === null || todayMs === null) return 0;
  return Math.round((targetMs - todayMs) / 86_400_000);
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadMilestones(userId: string): MilestoneItem[] {
  return readJson<MilestoneItem[]>(`${MILESTONE_PREFIX}${userId}`, []);
}

export function saveMilestones(userId: string, items: MilestoneItem[]): void {
  writeJson(`${MILESTONE_PREFIX}${userId}`, items);
}

export function loadScheduleTemplates(userId: string): ScheduleTemplate[] {
  return readJson<ScheduleTemplate[]>(`${SCHED_TPL_PREFIX}${userId}`, DEFAULT_SCHEDULE_TEMPLATES);
}

export function saveScheduleTemplates(userId: string, items: ScheduleTemplate[]): void {
  writeJson(`${SCHED_TPL_PREFIX}${userId}`, items);
}

export function loadFixedExpenseTemplates(userId: string): FixedExpenseTemplate[] {
  return readJson<FixedExpenseTemplate[]>(`${FIXED_EXP_PREFIX}${userId}`, DEFAULT_FIXED_EXPENSES);
}

export function saveFixedExpenseTemplates(userId: string, items: FixedExpenseTemplate[]): void {
  writeJson(`${FIXED_EXP_PREFIX}${userId}`, items);
}
