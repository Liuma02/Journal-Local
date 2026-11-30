-- Row Level Security: every user-owned table is private to its owner.
-- `(select auth.uid())` is evaluated once per statement (Supabase performance guidance).

alter table public.profiles enable row level security;

create policy "profiles: owner can read" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profiles: owner can update" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
-- Inserts are performed by the handle_new_user trigger; deletes cascade from auth.users.

do $$
declare t text;
begin
  foreach t in array array[
    'strategies', 'trades', 'trade_images', 'trade_notes', 'strategy_images', 'weekly_plans',
    'daily_reviews', 'trading_calendar', 'psychology_entries', 'mistakes', 'imported_files',
    'imported_slides', 'report_preferences'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "%1$s: owner can read" on public.%1$I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "%1$s: owner can insert" on public.%1$I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "%1$s: owner can update" on public.%1$I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "%1$s: owner can delete" on public.%1$I for delete to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;


-- Anonymous visitors get nothing.
revoke all on all tables in schema public from anon;
revoke execute on function public.handle_new_user() from anon, authenticated, public;
