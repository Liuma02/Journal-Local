-- MetaTrader 5: trades imported from an MT5 report or sent live by the 20 Point Sync EA.
--
-- A trade from MT5 is identified by (source, account login, position id). The same
-- position imported twice (report and EA, or the EA re-sending) updates one row and
-- never creates a duplicate. Journal fields the user fills in (strategy, notes, review)
-- are never written by the import.

alter table public.trades
  add column external_source text check (external_source in ('mt5')),
  add column external_account text check (external_account ~ '^[0-9]{1,20}$'),
  add column external_id text check (external_id ~ '^[0-9]{1,24}$'),
  add constraint trades_external_all_or_none check (
    (external_source is null and external_account is null and external_id is null)
    or (external_source is not null and external_account is not null and external_id is not null)
  ),
  add constraint trades_external_unique unique (user_id, external_source, external_account, external_id);

-- ---------------------------------------------------------------------------
-- mt5_connections: one per MT5 account (or terminal) that sends trades live.
-- Only a SHA-256 hash of the sync key is stored; the key itself is shown once.
-- The EA has no user session, so it authenticates to the mt5-sync Edge Function
-- with the key. The function looks the hash up with the service role.
-- ---------------------------------------------------------------------------
create table public.mt5_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 80),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  key_hint text not null check (char_length(key_hint) between 4 and 12),
  -- Bound to the first MT5 account that uses the key; other accounts are refused.
  account_login text check (account_login ~ '^[0-9]{1,20}$'),
  account_server text check (char_length(account_server) <= 120),
  account_company text check (char_length(account_company) <= 120),
  account_currency text check (char_length(account_currency) <= 10),
  last_seen_at timestamptz,
  last_sync_at timestamptz,
  last_sync_count integer not null default 0 check (last_sync_count >= 0),
  total_synced integer not null default 0 check (total_synced >= 0),
  last_error text check (char_length(last_error) <= 500),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index mt5_connections_user_idx on public.mt5_connections (user_id);

create trigger set_updated_at before update on public.mt5_connections
  for each row execute function public.set_updated_at();

alter table public.mt5_connections enable row level security;

create policy "mt5_connections: owner can read" on public.mt5_connections
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "mt5_connections: owner can insert" on public.mt5_connections
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "mt5_connections: owner can delete" on public.mt5_connections
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Owners may only rename or revoke from the app. Status columns are written by the
-- Edge Function (service role), and the key hash never changes.
create policy "mt5_connections: owner can update" on public.mt5_connections
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke update on public.mt5_connections from anon, authenticated;
grant update (label, revoked_at) on public.mt5_connections to authenticated;
