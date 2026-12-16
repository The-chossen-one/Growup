-- NovaLife Read-Only Bank & E-Wallet Balance Sync Schema (Zero Money-Movement Permissions)
-- Stores ONLY SHA-256 hashes of webhook secrets; enforces strict per-user RLS and idempotency.

create table if not exists public.bank_sync_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  wallet_id uuid not null references public.wallets (id) on delete cascade,
  provider text not null check (provider in ('sepay', 'casso', 'custom_hmac')),
  institution_name text not null check (char_length(trim(institution_name)) between 1 and 80),
  account_last4 text not null default '' check (char_length(account_last4) <= 8),
  secret_hash text not null check (char_length(secret_hash) = 64),
  is_active boolean not null default true,
  last_observed_balance numeric(14, 2),
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bank_sync_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  link_id uuid references public.bank_sync_links (id) on delete set null,
  transaction_id uuid references public.transactions (id) on delete set null,
  external_tx_id text not null check (char_length(trim(external_tx_id)) between 1 and 160),
  provider text not null check (provider in ('sepay', 'casso', 'custom_hmac')),
  kind text not null check (kind in ('income', 'expense')),
  amount numeric(14, 2) not null check (amount > 0 and amount <= 50000000000),
  reported_balance numeric(14, 2),
  description text not null default '',
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  unique (user_id, external_tx_id)
);

create index if not exists idx_bank_sync_links_user on public.bank_sync_links (user_id, created_at desc);
create index if not exists idx_bank_sync_links_secret_hash on public.bank_sync_links (secret_hash) where is_active = true;
create index if not exists idx_bank_sync_events_user_recent on public.bank_sync_events (user_id, received_at desc);
create index if not exists idx_bank_sync_events_rate_limit on public.bank_sync_events (link_id, received_at desc);

alter table public.bank_sync_links enable row level security;
alter table public.bank_sync_events enable row level security;

drop policy if exists "bank_sync_links_owner_all" on public.bank_sync_links;
create policy "bank_sync_links_owner_all"
  on public.bank_sync_links
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "bank_sync_events_owner_select" on public.bank_sync_events;
create policy "bank_sync_events_owner_select"
  on public.bank_sync_events
  for select
  using (auth.uid() = user_id);

drop policy if exists "bank_sync_events_owner_delete" on public.bank_sync_events;
create policy "bank_sync_events_owner_delete"
  on public.bank_sync_events
  for delete
  using (auth.uid() = user_id);

drop trigger if exists trg_bank_sync_links_updated_at on public.bank_sync_links;
create trigger trg_bank_sync_links_updated_at
  before update on public.bank_sync_links
  for each row execute function public.set_updated_at();
