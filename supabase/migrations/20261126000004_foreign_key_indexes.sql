-- Covering indexes for the composite (parent_id, user_id) foreign keys, so cascades,
-- "set null" actions and parent lookups don't scan the child table.
-- Flagged by the Supabase performance advisor (lint 0001_unindexed_foreign_keys).

-- These single-column / wrongly-ordered indexes are superseded by the ones below.
drop index if exists public.trades_user_strategy_idx;
drop index if exists public.mistakes_trade_idx;
drop index if exists public.psychology_trade_idx;
drop index if exists public.imported_slides_trade_idx;

create index trades_strategy_fk_idx on public.trades (strategy_id, user_id);
create index trades_source_import_fk_idx on public.trades (source_import_id, user_id);
create index trade_images_trade_fk_idx on public.trade_images (trade_id, user_id);
create index trade_images_source_slide_fk_idx on public.trade_images (source_slide_id, user_id);
create index trade_notes_trade_fk_idx on public.trade_notes (trade_id, user_id);
create index strategy_images_strategy_fk_idx on public.strategy_images (strategy_id, user_id);
create index weekly_plans_best_trade_fk_idx on public.weekly_plans (review_best_trade_id, user_id);
create index weekly_plans_worst_trade_fk_idx on public.weekly_plans (review_worst_trade_id, user_id);
create index psychology_trade_fk_idx on public.psychology_entries (trade_id, user_id);
create index mistakes_trade_fk_idx on public.mistakes (trade_id, user_id);
create index imported_slides_import_fk_idx on public.imported_slides (import_id, user_id);
create index imported_slides_trade_fk_idx on public.imported_slides (trade_id, user_id);
