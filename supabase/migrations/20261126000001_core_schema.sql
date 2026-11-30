-- TradeJournal core schema
-- Every user-owned table has: uuid PK, user_id -> auth.users (cascade), created_at, updated_at.
-- Child tables carry user_id too and use composite foreign keys (parent_id, user_id) so a row
-- can never be attached to another user's parent record.


-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  base_currency char(3) not null default 'USD' check (base_currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'UTC' check (char_length(timezone) <= 64),
  starting_balance numeric(16, 2) check (starting_balance is null or starting_balance >= 0),
  theme text not null default 'dark' check (theme in ('dark', 'light', 'system')),
  accent_color text not null default '#3fb68b' check (accent_color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Create a profile automatically for every new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), 80))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- strategies
-- ---------------------------------------------------------------------------
create table public.strategies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text,
  sessions text[] not null default '{}',
  pairs text[] not null default '{}',
  entry_conditions text,
  exit_conditions text,
  risk_rules text,
  checklist jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array'),
  notes text,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name)
);

-- ---------------------------------------------------------------------------
-- trades
-- ---------------------------------------------------------------------------
create table public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Client-generated idempotency key: retrying an offline/unstable insert never creates a duplicate.
  client_ref uuid,
  strategy_id uuid,

  trade_date date not null,
  entry_time time,
  exit_date date,
  exit_time time,
  duration_minutes integer check (duration_minutes is null or duration_minutes >= 0),

  pair text not null check (pair ~ '^[A-Z0-9]{3,12}$'),
  session text check (session in ('sydney', 'asian', 'london', 'new_york', 'london_ny_overlap', 'other')),
  direction text not null check (direction in ('buy', 'sell')),

  -- Planned values
  entry_price numeric(18, 6) check (entry_price is null or entry_price > 0),
  stop_loss numeric(18, 6) check (stop_loss is null or stop_loss > 0),
  take_profit numeric(18, 6) check (take_profit is null or take_profit > 0),
  position_size numeric(14, 4) check (position_size is null or position_size > 0),
  risk_percent numeric(6, 3) check (risk_percent is null or (risk_percent >= 0 and risk_percent <= 100)),
  risk_amount numeric(16, 2) check (risk_amount is null or risk_amount >= 0),
  planned_rr numeric(8, 2) check (planned_rr is null or planned_rr >= 0),

  -- Actual results
  outcome text not null default 'open' check (outcome in ('win', 'loss', 'breakeven', 'open', 'cancelled')),
  exit_price numeric(18, 6) check (exit_price is null or exit_price > 0),
  pnl numeric(16, 2),
  fees numeric(16, 2) check (fees is null or fees >= 0),
  result_r numeric(8, 2),

  -- Review
  emotional_state text check (char_length(emotional_state) <= 120),
  rule_adherence text check (rule_adherence in ('followed', 'partial', 'broken')),
  analysis text,
  lessons text,
  tags text[] not null default '{}',

  -- Set when a trade was created from an imported PowerPoint slide.
  source_import_id uuid,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (id, user_id),
  unique (user_id, client_ref),
  foreign key (strategy_id, user_id) references public.strategies (id, user_id) on delete set null (strategy_id),
  check (exit_date is null or exit_date >= trade_date),
  -- A closed trade's sign must agree with its outcome when values are recorded.
  check (outcome <> 'win' or pnl is null or pnl >= 0),
  check (outcome <> 'loss' or pnl is null or pnl <= 0)
);

create index trades_user_date_idx on public.trades (user_id, trade_date desc, entry_time desc);
create index trades_user_strategy_idx on public.trades (user_id, strategy_id);
create index trades_user_pair_idx on public.trades (user_id, pair);

-- ---------------------------------------------------------------------------
-- trade_images (screenshots stored in the private trade-screenshots bucket)
-- ---------------------------------------------------------------------------
create table public.trade_images (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  trade_id uuid not null,
  storage_path text not null unique,
  stage text not null default 'entry' check (stage in ('pre_trade', 'entry', 'management', 'exit', 'post_trade')),
  caption text check (char_length(caption) <= 500),
  position integer not null default 0 check (position >= 0),
  mime_type text not null check (mime_type in ('image/png', 'image/jpeg', 'image/webp')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 15728640),
  width integer,
  height integer,
  -- Image extracted from an imported slide, if any.
  source_slide_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (trade_id, user_id) references public.trades (id, user_id) on delete cascade,
  check (storage_path like user_id::text || '/%')
);
create index trade_images_trade_idx on public.trade_images (trade_id, position);
create index trade_images_user_idx on public.trade_images (user_id);

-- ---------------------------------------------------------------------------
-- trade_notes (timestamped comments on a trade)
-- ---------------------------------------------------------------------------
create table public.trade_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  trade_id uuid not null,
  body text not null check (char_length(body) between 1 and 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (trade_id, user_id) references public.trades (id, user_id) on delete cascade
);
create index trade_notes_trade_idx on public.trade_notes (trade_id, created_at);
create index trade_notes_user_idx on public.trade_notes (user_id);

-- ---------------------------------------------------------------------------
-- strategy_images
-- ---------------------------------------------------------------------------
create table public.strategy_images (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  strategy_id uuid not null,
  storage_path text not null unique,
  caption text check (char_length(caption) <= 500),
  position integer not null default 0 check (position >= 0),
  mime_type text not null check (mime_type in ('image/png', 'image/jpeg', 'image/webp')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 15728640),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (strategy_id, user_id) references public.strategies (id, user_id) on delete cascade,
  check (storage_path like user_id::text || '/%')
);
create index strategy_images_strategy_idx on public.strategy_images (strategy_id, position);
create index strategy_images_user_idx on public.strategy_images (user_id);

-- ---------------------------------------------------------------------------
-- weekly_plans (one per user per week; each week is its own row so editing a
-- future plan never changes history)
-- ---------------------------------------------------------------------------
create table public.weekly_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  target_r numeric(8, 2),
  target_amount numeric(16, 2),
  max_weekly_loss numeric(16, 2) check (max_weekly_loss is null or max_weekly_loss >= 0),
  max_daily_loss numeric(16, 2) check (max_daily_loss is null or max_daily_loss >= 0),
  max_trades_per_day integer check (max_trades_per_day is null or max_trades_per_day > 0),
  risk_per_trade numeric(6, 3) check (risk_per_trade is null or (risk_per_trade >= 0 and risk_per_trade <= 100)),
  target_win_rate numeric(5, 2) check (target_win_rate is null or (target_win_rate >= 0 and target_win_rate <= 100)),
  sessions text[] not null default '{}',
  focus_pairs text[] not null default '{}',
  objective text,
  behavioural_goals text,
  -- Weekly review
  review_went_well text,
  review_went_wrong text,
  review_rules_followed text,
  review_rules_broken text,
  review_biggest_mistake text,
  review_best_trade_id uuid,
  review_worst_trade_id uuid,
  review_main_lesson text,
  review_improvements text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, week_start),
  foreign key (review_best_trade_id, user_id) references public.trades (id, user_id) on delete set null (review_best_trade_id),
  foreign key (review_worst_trade_id, user_id) references public.trades (id, user_id) on delete set null (review_worst_trade_id)
);

-- ---------------------------------------------------------------------------
-- daily_reviews (daily plan, checklist, preparation and reflection)
-- ---------------------------------------------------------------------------
create table public.daily_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  review_date date not null,
  objectives text,
  checklist jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array'),
  preparation text,
  session_plan text,
  reflection text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, review_date)
);

-- ---------------------------------------------------------------------------
-- trading_calendar (per-day annotations; trade figures come from trades)
-- ---------------------------------------------------------------------------
create table public.trading_calendar (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  calendar_date date not null,
  is_trading_day boolean not null default true,
  note text,
  rule_adherence_score smallint check (rule_adherence_score between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, calendar_date)
);

-- ---------------------------------------------------------------------------
-- psychology_entries
-- ---------------------------------------------------------------------------
create table public.psychology_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entry_date date not null,
  trade_id uuid,
  phase text not null default 'daily' check (phase in ('daily', 'pre_trade', 'post_trade')),
  -- 0-10 scales
  confidence smallint check (confidence between 0 and 10),
  fear smallint check (fear between 0 and 10),
  greed smallint check (greed between 0 and 10),
  patience smallint check (patience between 0 and 10),
  frustration smallint check (frustration between 0 and 10),
  discipline smallint check (discipline between 0 and 10),
  overtrading boolean not null default false,
  revenge_trading boolean not null default false,
  fomo boolean not null default false,
  observations text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (trade_id, user_id) references public.trades (id, user_id) on delete set null (trade_id)
);
create index psychology_user_date_idx on public.psychology_entries (user_id, entry_date desc);
create index psychology_trade_idx on public.psychology_entries (trade_id);

-- ---------------------------------------------------------------------------
-- mistakes
-- ---------------------------------------------------------------------------
create table public.mistakes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mistake_date date not null,
  trade_id uuid,
  category text not null check (char_length(category) between 1 and 80),
  description text,
  cause text,
  financial_impact numeric(16, 2),
  r_impact numeric(8, 2),
  corrective_action text,
  is_repeat boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (trade_id, user_id) references public.trades (id, user_id) on delete set null (trade_id)
);
create index mistakes_user_date_idx on public.mistakes (user_id, mistake_date desc);
create index mistakes_user_category_idx on public.mistakes (user_id, category);
create index mistakes_trade_idx on public.mistakes (trade_id);

-- ---------------------------------------------------------------------------
-- imported_files (original .pptx kept untouched in the private imports bucket)
-- ---------------------------------------------------------------------------
create table public.imported_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  original_name text not null check (char_length(original_name) between 1 and 255),
  storage_path text not null unique,
  size_bytes bigint not null check (size_bytes > 0),
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  slide_count integer check (slide_count is null or slide_count >= 0),
  status text not null default 'uploaded' check (status in ('uploaded', 'processing', 'ready', 'imported', 'failed')),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  -- Same file uploaded twice is detected rather than duplicated.
  unique (user_id, sha256),
  check (storage_path like user_id::text || '/%')
);

create table public.imported_slides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  import_id uuid not null,
  slide_number integer not null check (slide_number >= 1),
  title text,
  body_text text,
  notes_text text,
  -- [{ "storage_path": "...", "mime_type": "...", "width": n, "height": n }]
  images jsonb not null default '[]'::jsonb check (jsonb_typeof(images) = 'array'),
  trade_id uuid,
  status text not null default 'pending' check (status in ('pending', 'linked', 'skipped')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (import_id, slide_number),
  unique (id, user_id),
  foreign key (import_id, user_id) references public.imported_files (id, user_id) on delete cascade,
  foreign key (trade_id, user_id) references public.trades (id, user_id) on delete set null (trade_id)
);
create index imported_slides_user_idx on public.imported_slides (user_id);
create index imported_slides_trade_idx on public.imported_slides (trade_id);

alter table public.trades
  add constraint trades_source_import_fk foreign key (source_import_id, user_id)
  references public.imported_files (id, user_id) on delete set null (source_import_id);
alter table public.trade_images
  add constraint trade_images_source_slide_fk foreign key (source_slide_id, user_id)
  references public.imported_slides (id, user_id) on delete set null (source_slide_id);

-- ---------------------------------------------------------------------------
-- report_preferences (per report category)
-- ---------------------------------------------------------------------------
create table public.report_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category text not null check (category in (
    'trade', 'daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'analytics', 'psychology',
    'goals', 'strategy', 'mistake', 'screenshot', 'calendar', 'complete', 'backup'
  )),
  options jsonb not null default '{}'::jsonb check (jsonb_typeof(options) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, category)
);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'strategies', 'trades', 'trade_images', 'trade_notes', 'strategy_images',
    'weekly_plans', 'daily_reviews', 'trading_calendar', 'psychology_entries', 'mistakes',
    'imported_files', 'imported_slides', 'report_preferences'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Daily trade summary view (calendar + dashboard). security_invoker makes the
-- view obey the caller's RLS policies on trades.
-- ---------------------------------------------------------------------------
create view public.daily_trade_summary
with (security_invoker = true) as
select
  user_id,
  trade_date,
  count(*) filter (where outcome in ('win', 'loss', 'breakeven')) as closed_trades,
  count(*) as total_trades,
  count(*) filter (where outcome = 'win') as wins,
  count(*) filter (where outcome = 'loss') as losses,
  coalesce(sum(pnl) filter (where outcome in ('win', 'loss', 'breakeven')), 0) as net_pnl,
  coalesce(sum(result_r) filter (where outcome in ('win', 'loss', 'breakeven')), 0) as net_r,
  count(*) filter (where rule_adherence = 'followed') as rules_followed,
  count(*) filter (where rule_adherence = 'broken') as rules_broken
from public.trades
group by user_id, trade_date;
