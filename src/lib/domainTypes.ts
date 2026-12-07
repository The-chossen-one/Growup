import type { TaskCategory } from './types';

export type WalletType = 'cash' | 'bank' | 'ewallet';
export type TransactionKind = 'income' | 'expense';

export interface WalletRecord {
  id: string;
  user_id: string;
  name: string;
  wallet_type: WalletType;
  balance: number;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface ExpenseCategoryRecord {
  id: string;
  user_id: string;
  name: string;
  kind: TransactionKind;
  color_token: string;
  created_at: string;
}

export interface TransactionRecord {
  id: string;
  user_id: string;
  wallet_id: string;
  category_id: string | null;
  kind: TransactionKind;
  amount: number;
  note: string;
  occurred_at: string;
  created_at: string;
  updated_at: string;
}

export interface BudgetRecord {
  id: string;
  user_id: string;
  category_id: string;
  month_key: string;
  limit_amount: number;
  created_at: string;
  updated_at: string;
}

export interface HabitRecord {
  id: string;
  user_id: string;
  title: string;
  schedule_days: number[];
  current_streak: number;
  best_streak: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface HabitLogRecord {
  id: string;
  user_id: string;
  habit_id: string;
  log_date: string;
  completed: boolean;
  note: string;
  created_at: string;
}

export type GoalStatus = 'active' | 'completed' | 'paused';

export interface GoalRecord {
  id: string;
  user_id: string;
  title: string;
  description: string;
  target_date: string | null;
  status: GoalStatus;
  created_at: string;
  updated_at: string;
}

export type NoteType = 'journal' | 'note' | 'idea';

export interface NoteRecord {
  id: string;
  user_id: string;
  title: string;
  content: string;
  note_type: NoteType;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface DailyQuoteRecord {
  id: string;
  user_id: string;
  quote_date: string;
  quote_text: string;
  author: string;
  book_or_source: string;
  source_url: string | null;
  practical_takeaway: string;
  created_at: string;
}

export interface DailyReviewRecord {
  id: string;
  user_id: string;
  review_date: string;
  tasks_planned: number;
  tasks_completed: number;
  tasks_missed: number;
  focus_minutes_total: number;
  habits_completed: number;
  habits_total: number;
  day_expense_total: number;
  discipline_pct: number;
  streak_preserved: boolean;
  reflection_note: string;
  created_at: string;
  updated_at: string;
}

export interface MonthlyGrowthRecord {
  month_key: string;
  prev_month_key: string;
  tasks_planned: number;
  tasks_completed: number;
  task_completion_pct: number;
  prev_task_completion_pct: number;
  delta_task_completion_pct: number;
  focus_minutes_total: number;
  prev_focus_minutes_total: number;
  delta_focus_minutes: number;
  habits_completed_count: number;
  prev_habits_completed_count: number;
  delta_habits_completed: number;
  streak_days_preserved: number;
  prev_streak_days_preserved: number;
  delta_streak_days: number;
  total_income: number;
  total_expense: number;
  prev_total_expense: number;
  delta_expense: number;
  net_savings: number;
  prev_net_savings: number;
  delta_net_savings: number;
}

export interface AiCitation {
  title: string;
  url: string;
}

export interface ProposedTaskItem {
  title: string;
  category: TaskCategory;
  priority: 1 | 2 | 3 | 4;
  estimated_minutes: number;
  notes?: string;
}

export interface AiConversationRecord {
  id: string;
  user_id: string;
  title: string;
  model_id: string;
  created_at: string;
  updated_at: string;
}

export interface AiMessageRecord {
  id: string;
  user_id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  used_web_search: boolean;
  citations: AiCitation[];
  proposed_tasks: ProposedTaskItem[];
  created_at: string;
}
