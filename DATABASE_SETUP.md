# Database setup (Supabase)

TradeJournal uses **one** Supabase project for web, Windows and Android. All three apps
talk to the same Postgres database, Auth and Storage, so data syncs between them.

## 1. Create the project

1. Sign in at <https://supabase.com/dashboard> and create a new project.
2. Choose a region close to you and save the database password somewhere safe.

## 2. Apply the migrations

The schema lives in `supabase/migrations/` and must be applied **in filename order**:

| File | Purpose |
|---|---|
| `20261126000001_core_schema.sql` | Tables, constraints, indexes, `updated_at` triggers, profile-creation trigger, `daily_trade_summary` view |
| `20261126000002_row_level_security.sql` | RLS on every table: each user can only read and write their own rows |
| `20261126000003_storage.sql` | Four **private** buckets and owner-only storage policies |
| `20261126000004_foreign_key_indexes.sql` | Covering indexes for the composite owner foreign keys (performance advisor) |
| `20261126000005_import_slide_aspect.sql` | `imported_files.slide_aspect`, used to lay out the slide preview |

**Option A: Supabase CLI (recommended)**

```powershell
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

**Option B: SQL Editor**

Open Dashboard → SQL Editor, paste each file's contents in order, and run them.

## 3. Configure Auth

Dashboard → Authentication:

- **Providers → Email**: enabled. Keep "Confirm email" on for production.
- **URL Configuration**:
  - *Site URL*: where the web app is hosted (`http://localhost:1420` during development).
  - *Redirect URLs*: add `http://localhost:1420/**` plus your production URL `/**`.
    Native deep-link URLs for Windows/Android are added in Phases 7–8.
- Password minimum length: 8 (the app also enforces this).

## 4. Connect the app

```powershell
Copy-Item .env.example .env.local
```

Then edit `.env.local`:

- `VITE_SUPABASE_URL`: Project Settings → API → Project URL
- `VITE_SUPABASE_ANON_KEY`: Project Settings → API Keys → anon / publishable key

> ⚠️ Never use the `service_role` / secret key in the app. It bypasses RLS. The client
> throws an error at start-up if it detects one.

Restart `npm run dev` after changing env variables.

## Schema overview

| Table | Notes |
|---|---|
| `profiles` | 1:1 with `auth.users`; created by trigger on sign-up. Currency, timezone, starting balance, theme, accent. |
| `strategies` | Strategy library; checklist stored as a JSON array. |
| `trades` | Core journal. Planned values (entry/SL/TP/size/risk/planned R:R) are separate from actual results (outcome/exit/P&L/R). `client_ref` is an idempotency key against duplicate inserts on retry. |
| `trade_images` | Screenshot metadata; files live in `trade-screenshots`. Stage, caption, order. |
| `trade_notes` | Timestamped comments on a trade. |
| `strategy_images` | Example screenshots for strategies (`strategy-images` bucket). |
| `weekly_plans` | One row per ISO week (Monday start). Targets plus the weekly review. Past weeks are separate rows, so they stay unchanged when future plans are edited. |
| `daily_reviews` | Daily objectives, checklist, preparation, session plan, reflection. |
| `trading_calendar` | Per-day annotations. Trade figures come from `trades` through the `daily_trade_summary` view. |
| `psychology_entries` | 0–10 emotion scales, behaviour flags, observations; optional link to a trade. |
| `mistakes` | Category, cause, money and R impact, corrective action, repeat flag. |
| `imported_files` | Original `.pptx` uploads (never modified). `sha256` detects duplicate uploads. |
| `imported_slides` | Per-slide extracted text, images and trade linkage. |
| `report_preferences` | Saved options per report category. |

### Integrity rules

- UUID primary keys. Every table has `created_at` / `updated_at` (trigger-maintained).
- Child rows use **composite foreign keys** `(parent_id, user_id)`, so a row can never reference
  another user's record, even if RLS were misconfigured.
- Check constraints enforce valid pairs (`EURUSD`, `XAUUSD`), directions, outcomes, sessions,
  percentage ranges, positive prices, outcome/P&L sign agreement, Monday week starts, and
  storage paths inside the owner's folder.

### Storage

| Bucket | Max file | Allowed types |
|---|---|---|
| `trade-screenshots` | 15 MB | PNG, JPEG, WEBP |
| `strategy-images` | 15 MB | PNG, JPEG, WEBP |
| `imports` | 200 MB | `.pptx` plus images extracted from it |
| `backups` | 1 GB | ZIP, JSON |

All buckets are private. Object paths must start with the owner's user id
(`<user_id>/...`). Files are displayed through short-lived signed URLs only.

> Supabase's free plan caps uploads at 50 MB per file regardless of bucket limits.
> Large `.pptx` files need a paid plan or a raised global limit (Storage → Settings).

## Verifying the setup

Automated (no Supabase needed). This applies the migrations to an in-process Postgres and checks RLS:

```powershell
npm test
```

Against your real project, after connecting the app:

1. Register two accounts in two browser profiles.
2. In Table Editor → `profiles`, confirm a row exists for each.
3. Signed in as user A, the dashboard shows only A's data. User B sees none of A's trades.
4. Dashboard → Advisors → Security: there should be no "RLS disabled" warnings.

## Generating TypeScript types (optional)

```powershell
npx supabase gen types typescript --linked > src/lib/supabase/database.types.ts
```
