export interface UserSettings {
  user_id: string;
  timezone: string;
  currency: string;
  work_start_time: string;
  work_end_time: string;
  default_focus_minutes: number;
  default_ai_model: string;
  daily_discipline_target_pct: number;
  updated_at?: string;
}

export type ModuleKey =
  | 'today'
  | 'schedule'
  | 'focus'
  | 'finance'
  | 'habits'
  | 'notes'
  | 'ai'
  | 'review'
  | 'settings';

export interface ModuleGuide {
  purpose: string;
  steps: string[];
  tip: string;
}

export interface ModuleDefinition {
  key: ModuleKey;
  path: string;
  label: string;
  shortLabel: string;
  phase: string;
  summary: string;
  guide: ModuleGuide;
  primaryMobile?: boolean;
}

export type TaskCategory = 'work' | 'health' | 'study' | 'finance' | 'personal';

export type TaskStatus =
  | 'backlog'
  | 'scheduled'
  | 'in_progress'
  | 'done'
  | 'missed'
  | 'carried_over';

export interface TaskRecord {
  id: string;
  user_id: string;
  goal_id: string | null;
  source_note_id: string | null;
  title: string;
  description: string;
  category: TaskCategory;
  priority: 1 | 2 | 3 | 4;
  estimated_minutes: number;
  actual_focus_minutes: number;
  scheduled_date: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  status: TaskStatus;
  missed_count: number;
  ai_generated: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type FocusMode = 'pomodoro' | 'custom' | 'stopwatch';

export type FocusStatus = 'running' | 'paused' | 'completed' | 'aborted';

export interface FocusSessionRecord {
  id: string;
  user_id: string;
  task_id: string;
  mode: FocusMode;
  planned_minutes: number;
  actual_minutes: number;
  started_at: string;
  paused_at: string | null;
  ended_at: string | null;
  status: FocusStatus;
  abort_reason: string | null;
  created_at: string;
}

export interface ScheduledPlacement {
  taskId: string;
  scheduledDate: string;
  scheduledStart: string;
  scheduledEnd: string;
  startMinutes: number;
  endMinutes: number;
}
