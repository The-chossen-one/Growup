-- Personal System V1 - Initial PostgreSQL Schema for Supabase
-- Single-user private discipline, auto-schedule, finance, notes, AI & monthly growth system.
-- Default timezone: Asia/Ho_Chi_Minh (UTC+7)

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. Helper Functions
-- ============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 2. Core Tables
-- ============================================================================

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null default 'Asia/Ho_Chi_Minh',
  currency text not null default 'VND',
  work_start_time time not null default '08:00',
  work_end_time time not null default '22:00',
  default_focus_minutes int not null default 25 check (default_focus_minutes between 5 and 180),
  default_ai_model text not null default 'gemini-3.1-pro',
  daily_discipline_target_pct numeric(5,2) not null default 70.00 check (daily_discipline_target_pct between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  description text not null default '',
  target_date date,
  status text not null default 'active' check (status in ('active', 'completed', 'paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  content text not null default '',
  note_type text not null default 'note' check (note_type in ('journal', 'note', 'idea')),
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid references public.goals(id) on delete set null,
  source_note_id uuid references public.notes(id) on delete set null,
  title text not null check (char_length(trim(title)) > 0),
  description text not null default '',
  category text not null default 'personal' check (category in ('work', 'health', 'study', 'finance', 'personal')),
  priority smallint not null default 2 check (priority between 1 and 4),
  estimated_minutes int not null default 30 check (estimated_minutes > 0),
  actual_focus_minutes int not null default 0 check (actual_focus_minutes >= 0),
  scheduled_date date,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  status text not null default 'backlog' check (status in ('backlog', 'scheduled', 'in_progress', 'done', 'missed', 'carried_over')),
  missed_count int not null default 0 check (missed_count >= 0),
  ai_generated boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_valid_schedule_range check (
    scheduled_start is null or scheduled_end is null or scheduled_end > scheduled_start
  )
);

create table if not exists public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  mode text not null default 'pomodoro' check (mode in ('pomodoro', 'custom', 'stopwatch')),
  planned_minutes int not null default 25 check (planned_minutes > 0),
  actual_minutes int not null default 0 check (actual_minutes >= 0),
  started_at timestamptz not null default now(),
  paused_at timestamptz,
  ended_at timestamptz,
  status text not null default 'running' check (status in ('running', 'paused', 'completed', 'aborted')),
  abort_reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  schedule_days smallint[] not null default '{1,2,3,4,5,6,7}',
  current_streak int not null default 0 check (current_streak >= 0),
  best_streak int not null default 0 check (best_streak >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  log_date date not null,
  completed boolean not null default true,
  note text not null default '',
  created_at timestamptz not null default now(),
  constraint habit_logs_unique_day unique (habit_id, log_date)
);

create table if not exists public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  wallet_type text not null default 'cash' check (wallet_type in ('cash', 'bank', 'ewallet')),
  balance numeric(14,2) not null default 0,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  kind text not null check (kind in ('income', 'expense')),
  color_token text not null default 'slate',
  created_at timestamptz not null default now(),
  constraint expense_categories_unique_name unique (user_id, name, kind)
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  wallet_id uuid not null references public.wallets(id) on delete restrict,
  category_id uuid references public.expense_categories(id) on delete set null,
  kind text not null check (kind in ('income', 'expense')),
  amount numeric(14,2) not null check (amount > 0),
  note text not null default '',
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.expense_categories(id) on delete cascade,
  month_key text not null check (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  limit_amount numeric(14,2) not null check (limit_amount > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint budgets_unique_month unique (user_id, category_id, month_key)
);

create table if not exists public.daily_quotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  quote_date date not null,
  quote_text text not null check (char_length(trim(quote_text)) > 0),
  author text not null check (char_length(trim(author)) > 0),
  book_or_source text not null check (char_length(trim(book_or_source)) > 0),
  source_url text,
  practical_takeaway text not null default '',
  created_at timestamptz not null default now(),
  constraint daily_quotes_unique_day unique (user_id, quote_date)
);

create table if not exists public.daily_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  review_date date not null,
  tasks_planned int not null default 0 check (tasks_planned >= 0),
  tasks_completed int not null default 0 check (tasks_completed >= 0),
  tasks_missed int not null default 0 check (tasks_missed >= 0),
  focus_minutes_total int not null default 0 check (focus_minutes_total >= 0),
  habits_completed int not null default 0 check (habits_completed >= 0),
  habits_total int not null default 0 check (habits_total >= 0),
  day_expense_total numeric(14,2) not null default 0 check (day_expense_total >= 0),
  discipline_pct numeric(5,2) not null default 0 check (discipline_pct between 0 and 100),
  streak_preserved boolean not null default false,
  reflection_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daily_reviews_unique_day unique (user_id, review_date)
);

create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Phien tro ly moi',
  model_id text not null default 'gemini-3.1-pro',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  used_web_search boolean not null default false,
  citations jsonb not null default '[]'::jsonb,
  proposed_tasks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 3. Indexes
-- ============================================================================

create index if not exists idx_tasks_user_date on public.tasks (user_id, scheduled_date, status);
create index if not exists idx_tasks_goal on public.tasks (goal_id) where goal_id is not null;
create index if not exists idx_focus_user_status on public.focus_sessions (user_id, status, started_at desc);
create index if not exists idx_focus_task on public.focus_sessions (task_id);
create index if not exists idx_habit_logs_user_date on public.habit_logs (user_id, log_date desc);
create index if not exists idx_transactions_user_date on public.transactions (user_id, occurred_at desc);
create index if not exists idx_transactions_wallet on public.transactions (wallet_id);
create index if not exists idx_notes_user_updated on public.notes (user_id, updated_at desc);
create index if not exists idx_daily_reviews_user_date on public.daily_reviews (user_id, review_date desc);
create index if not exists idx_ai_messages_conv on public.ai_messages (conversation_id, created_at asc);

-- ============================================================================
-- 4. Updated-at & Integrity Triggers
-- ============================================================================

drop trigger if exists trg_user_settings_updated_at on public.user_settings;
create trigger trg_user_settings_updated_at before update on public.user_settings
  for each row execute function public.set_updated_at();

drop trigger if exists trg_goals_updated_at on public.goals;
create trigger trg_goals_updated_at before update on public.goals
  for each row execute function public.set_updated_at();

drop trigger if exists trg_notes_updated_at on public.notes;
create trigger trg_notes_updated_at before update on public.notes
  for each row execute function public.set_updated_at();

drop trigger if exists trg_tasks_updated_at on public.tasks;
create trigger trg_tasks_updated_at before update on public.tasks
  for each row execute function public.set_updated_at();

drop trigger if exists trg_habits_updated_at on public.habits;
create trigger trg_habits_updated_at before update on public.habits
  for each row execute function public.set_updated_at();

drop trigger if exists trg_wallets_updated_at on public.wallets;
create trigger trg_wallets_updated_at before update on public.wallets
  for each row execute function public.set_updated_at();

drop trigger if exists trg_transactions_updated_at on public.transactions;
create trigger trg_transactions_updated_at before update on public.transactions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_budgets_updated_at on public.budgets;
create trigger trg_budgets_updated_at before update on public.budgets
  for each row execute function public.set_updated_at();

drop trigger if exists trg_daily_reviews_updated_at on public.daily_reviews;
create trigger trg_daily_reviews_updated_at before update on public.daily_reviews
  for each row execute function public.set_updated_at();

drop trigger if exists trg_ai_conversations_updated_at on public.ai_conversations;
create trigger trg_ai_conversations_updated_at before update on public.ai_conversations
  for each row execute function public.set_updated_at();

-- Atomic wallet balance synchronization
create or replace function public.sync_wallet_balance()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' or tg_op = 'UPDATE' then
    update public.wallets
    set balance = balance + case when old.kind = 'income' then -old.amount else old.amount end
    where id = old.wallet_id;
  end if;

  if tg_op = 'INSERT' or tg_op = 'UPDATE' then
    update public.wallets
    set balance = balance + case when new.kind = 'income' then new.amount else -new.amount end
    where id = new.wallet_id;
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_transactions_sync_wallet on public.transactions;
create trigger trg_transactions_sync_wallet
  after insert or update or delete on public.transactions
  for each row execute function public.sync_wallet_balance();

-- Idempotent task actual focus minutes synchronization
create or replace function public.sync_task_focus_minutes()
returns trigger
language plpgsql
as $$
declare
  v_task_id uuid;
begin
  if tg_op = 'DELETE' then
    v_task_id := old.task_id;
  else
    v_task_id := new.task_id;
  end if;

  update public.tasks
  set actual_focus_minutes = coalesce((
    select sum(actual_minutes)
    from public.focus_sessions
    where task_id = v_task_id
      and status in ('completed', 'aborted')
  ), 0)
  where id = v_task_id;

  if tg_op = 'UPDATE' and old.task_id is distinct from new.task_id then
    update public.tasks
    set actual_focus_minutes = coalesce((
      select sum(actual_minutes)
      from public.focus_sessions
      where task_id = old.task_id
        and status in ('completed', 'aborted')
    ), 0)
    where id = old.task_id;
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_focus_sessions_sync_task on public.focus_sessions;
create trigger trg_focus_sessions_sync_task
  after insert or update or delete on public.focus_sessions
  for each row execute function public.sync_task_focus_minutes();

-- ============================================================================
-- 5. Row Level Security (Strict Single-Owner Policies)
-- ============================================================================

do $$
declare
  tbl text;
  tables text[] := array[
    'user_settings', 'goals', 'notes', 'tasks', 'focus_sessions',
    'habits', 'habit_logs', 'wallets', 'expense_categories',
    'transactions', 'budgets', 'daily_quotes', 'daily_reviews',
    'ai_conversations', 'ai_messages'
  ];
begin
  foreach tbl in array tables loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('drop policy if exists owner_all on public.%I', tbl);
    execute format(
      'create policy owner_all on public.%I for all using (auth.uid() = user_id) with check (auth.uid() = user_id)',
      tbl
    );
  end loop;
end $$;

-- ============================================================================
-- 6. Supabase Realtime Publication
-- ============================================================================

do $$
declare
  tbl text;
  rt_tables text[] := array['tasks', 'focus_sessions', 'habit_logs', 'transactions', 'daily_reviews'];
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array rt_tables loop
      begin
        execute format('alter publication supabase_realtime add table public.%I', tbl);
      exception when duplicate_object then
        null;
      end;
    end loop;
  end if;
end $$;

-- ============================================================================
-- 7. Monthly Growth Analytics RPC (Current Month vs Previous Month)
-- ============================================================================

create or replace function public.get_monthly_growth(p_month_key text)
returns table (
  month_key text,
  prev_month_key text,
  tasks_planned int,
  tasks_completed int,
  task_completion_pct numeric(6,2),
  prev_task_completion_pct numeric(6,2),
  delta_task_completion_pct numeric(6,2),
  focus_minutes_total int,
  prev_focus_minutes_total int,
  delta_focus_minutes int,
  habits_completed_count int,
  prev_habits_completed_count int,
  delta_habits_completed int,
  streak_days_preserved int,
  prev_streak_days_preserved int,
  delta_streak_days int,
  total_income numeric(14,2),
  total_expense numeric(14,2),
  prev_total_expense numeric(14,2),
  delta_expense numeric(14,2),
  net_savings numeric(14,2),
  prev_net_savings numeric(14,2),
  delta_net_savings numeric(14,2)
)
language plpgsql
security invoker
as $$
declare
  v_user_id uuid := auth.uid();
  v_tz text := 'Asia/Ho_Chi_Minh';
  v_curr_start date;
  v_curr_end date;
  v_prev_start date;
  v_prev_end date;
  v_prev_key text;

  v_c_planned int := 0;
  v_c_completed int := 0;
  v_p_planned int := 0;
  v_p_completed int := 0;
  v_c_pct numeric(6,2) := 0;
  v_p_pct numeric(6,2) := 0;

  v_c_focus int := 0;
  v_p_focus int := 0;
  v_c_habits int := 0;
  v_p_habits int := 0;
  v_c_streak int := 0;
  v_p_streak int := 0;

  v_c_income numeric(14,2) := 0;
  v_c_expense numeric(14,2) := 0;
  v_p_income numeric(14,2) := 0;
  v_p_expense numeric(14,2) := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_month_key !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Invalid month_key format. Expected YYYY-MM.';
  end if;

  select coalesce(us.timezone, 'Asia/Ho_Chi_Minh')
    into v_tz
  from public.user_settings us
  where us.user_id = v_user_id;

  v_curr_start := to_date(p_month_key || '-01', 'YYYY-MM-DD');
  v_curr_end := (v_curr_start + interval '1 month')::date;
  v_prev_start := (v_curr_start - interval '1 month')::date;
  v_prev_end := v_curr_start;
  v_prev_key := to_char(v_prev_start, 'YYYY-MM');

  -- Tasks planned & completed (scheduled in target month)
  select
    count(*) filter (where scheduled_date >= v_curr_start and scheduled_date < v_curr_end),
    count(*) filter (where scheduled_date >= v_curr_start and scheduled_date < v_curr_end and status = 'done'),
    count(*) filter (where scheduled_date >= v_prev_start and scheduled_date < v_prev_end),
    count(*) filter (where scheduled_date >= v_prev_start and scheduled_date < v_prev_end and status = 'done')
  into v_c_planned, v_c_completed, v_p_planned, v_p_completed
  from public.tasks
  where user_id = v_user_id
    and scheduled_date >= v_prev_start
    and scheduled_date < v_curr_end;

  v_c_pct := case when v_c_planned = 0 then 0 else round((v_c_completed::numeric / v_c_planned) * 100, 2) end;
  v_p_pct := case when v_p_planned = 0 then 0 else round((v_p_completed::numeric / v_p_planned) * 100, 2) end;

  -- Focus minutes
  select
    coalesce(sum(actual_minutes) filter (where (started_at at time zone v_tz)::date >= v_curr_start and (started_at at time zone v_tz)::date < v_curr_end), 0),
    coalesce(sum(actual_minutes) filter (where (started_at at time zone v_tz)::date >= v_prev_start and (started_at at time zone v_tz)::date < v_prev_end), 0)
  into v_c_focus, v_p_focus
  from public.focus_sessions
  where user_id = v_user_id
    and status in ('completed', 'aborted');

  -- Habit logs
  select
    count(*) filter (where log_date >= v_curr_start and log_date < v_curr_end and completed),
    count(*) filter (where log_date >= v_prev_start and log_date < v_prev_end and completed)
  into v_c_habits, v_p_habits
  from public.habit_logs
  where user_id = v_user_id
    and log_date >= v_prev_start
    and log_date < v_curr_end;

  -- Preserved streak days from daily reviews
  select
    count(*) filter (where review_date >= v_curr_start and review_date < v_curr_end and streak_preserved),
    count(*) filter (where review_date >= v_prev_start and review_date < v_prev_end and streak_preserved)
  into v_c_streak, v_p_streak
  from public.daily_reviews
  where user_id = v_user_id
    and review_date >= v_prev_start
    and review_date < v_curr_end;

  -- Income & Expense
  select
    coalesce(sum(amount) filter (where kind = 'income' and (occurred_at at time zone v_tz)::date >= v_curr_start and (occurred_at at time zone v_tz)::date < v_curr_end), 0),
    coalesce(sum(amount) filter (where kind = 'expense' and (occurred_at at time zone v_tz)::date >= v_curr_start and (occurred_at at time zone v_tz)::date < v_curr_end), 0),
    coalesce(sum(amount) filter (where kind = 'income' and (occurred_at at time zone v_tz)::date >= v_prev_start and (occurred_at at time zone v_tz)::date < v_prev_end), 0),
    coalesce(sum(amount) filter (where kind = 'expense' and (occurred_at at time zone v_tz)::date >= v_prev_start and (occurred_at at time zone v_tz)::date < v_prev_end), 0)
  into v_c_income, v_c_expense, v_p_income, v_p_expense
  from public.transactions
  where user_id = v_user_id;

  return query select
    p_month_key,
    v_prev_key,
    v_c_planned,
    v_c_completed,
    v_c_pct,
    v_p_pct,
    round(v_c_pct - v_p_pct, 2),
    v_c_focus,
    v_p_focus,
    v_c_focus - v_p_focus,
    v_c_habits,
    v_p_habits,
    v_c_habits - v_p_habits,
    v_c_streak,
    v_p_streak,
    v_c_streak - v_p_streak,
    v_c_income,
    v_c_expense,
    v_p_expense,
    round(v_c_expense - v_p_expense, 2),
    round(v_c_income - v_c_expense, 2),
    round(v_p_income - v_p_expense, 2),
    round((v_c_income - v_c_expense) - (v_p_income - v_p_expense), 2);
end;
$$;
