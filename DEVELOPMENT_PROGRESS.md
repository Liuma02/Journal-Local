# 20 Point (formerly TradeJournal): development progress

_Last updated: 2026-11-26_

## Current phase

**Phases 1–6 and 9 (web) are complete and tested on the live project. Phases 7–8 (Windows and Android) are
configured and documented but not built:** this machine has no Rust toolchain or Android SDK and only ~0.8 GB
of free disk space. See [docs/NATIVE_BUILDS.md](docs/NATIVE_BUILDS.md).

## Platform status

| Platform | Status |
|---|---|
| Web | Production build passes. Every module was tested in a browser against the live database at desktop (1280 px) and phone (375 px) widths. |
| Windows (Tauri 2) | **Configured:** NSIS/MSI installer targets, CSP, icons, dialog and fs plugins for saving reports and backups, least-privilege capabilities. **Not built or run:** needs Rust and the MSVC Build Tools (~6–8 GB). |
| Android (Tauri 2) | **Configured:** app id, minimum SDK 26, icons, no extra permissions, camera through "Take photo". **Not initialised, built or run:** needs Android Studio, SDK/NDK, JDK 17 and the Rust Android targets (~10–15 GB). No APK or AAB exists. |
| Supabase | Project **TradeJournal** (bitsepgswsahhmfxosqr). Migrations 1–5 applied. Security advisor: only "leaked password protection" (an Auth setting). Performance advisor: only "unused index" notices on an empty database. |

## Phases 3–9 (2026-11-26)

### Phase 3: calendar and planning
- **Calendar** (/calendar): month, week and day views (kept in the URL), previous/next, Today and go-to-date.
  - Each day shows P/L (a compact R value on phones), trades, wins/losses and rule adherence, with a green or red tint. All of it comes from real trade dates.
  - The day view lists every trade with its screenshots (full-screen viewer) and notes, the daily plan, and an editable day note with a "not a trading day" flag.
  - Period totals sit above the grid.
- **Goals** (/goals): one record per week (weeks start Monday), so editing a week never changes earlier weeks.
  - Weekly targets: R, money, max weekly and daily loss, max trades per day, risk per trade, win rate, sessions, focus pairs, objective and behavioural goals.
  - "Copy last week's targets", and progress against each target worked out from the week's trades.
  - Daily plans: objectives, a checklist with suggested items, preparation, session plan and reflection.
  - Weekly review: all 9 questions, with the best and worst trade picked from the week's trades.
  - History of past weeks.
- The notifications panel in the top bar now shows this week's breached limits and met targets.

### Phase 4: analytics
- /analytics: date range or all time, filters for pair, session, strategy, direction and rule adherence, and a money/R toggle.
- 12 headline statistics, including average win and loss, expectancy and the longest win and loss streaks.
- Charts: equity curve, monthly results, win/loss distribution by R size, and results by pair, session and strategy.
- Comparison table by pair, session, strategy, ISO week, month, year, buy vs sell, weekday or rule adherence, with win rate, net P/L, net R, average R and profit factor.
- Formulas: [docs/METRICS.md](docs/METRICS.md).

### Phase 5: psychology, strategies, mistakes
- **Mindset** (/mindset): an entry is either a daily journal, before a trade, or after a trade (linked to it).
  - Six 0–10 scales (confidence, fear, greed, patience, frustration, discipline), overtrading, revenge-trading and FOMO flags, and observations.
  - A discipline score (self-rated) is shown next to the rule-adherence score from trades.
  - An emotions vs results table (low, medium, high) and behaviour patterns (results when a flag was recorded vs not).
- **Strategy Library** (/strategies): every field in the spec.
  - Example screenshots in a private bucket, with captions and a viewer.
  - Per-strategy statistics and an R equity curve.
  - Archive and restore. Deleting a strategy keeps its trades and removes its images.
- **Mistake Tracker** (/mistakes): every field in the spec.
  - Category suggestions. "Happened before" is ticked automatically when the same category was logged earlier (case-insensitive).
  - Frequency by category (click to filter), cost in money and R, repeat rate, recurring mistakes, and a per-month chart.
- The trade page has "Log emotions" and "Log a mistake" shortcuts that pre-fill the trade and date.

### Phase 6: reporting centre and backup
- **15 independent report categories** (/reports/:category), each with its own page:
  - Date range, section checkboxes, a screenshots option and a trade notes option.
  - "Save as default" (stored in report_preferences).
  - Live A4 preview.
  - Print, PDF, PowerPoint, Excel, and Share where the browser supports it.
- **PDF** (jsPDF):
  - Cover block, running header, "Page x of y" footer.
  - Stat grids, and tables that break across pages with repeated headers and totals.
  - Vector charts, and screenshots that are never split across pages.
- **PowerPoint** (pptxgenjs): title slide, editable text, tables split across slides, native editable charts, one screenshot per slide.
- **Excel** (own writer, no dependency):
  - A Summary sheet plus one sheet per table, with real numbers, dates and number formats.
  - SUM formulas in a totals row, a frozen header and an auto-filter.
- **Print:** A4, white background, navigation and controls hidden, rows and figures kept whole.
- **Complete Journal:** combines the categories you choose into one document, separate from the individual reports.
- **Backup and Archive** (/reports/backup):
  - **Archive contents:** manifest.json (counts, and a SHA-256 checksum for every data file and stored file), every table as JSON, and every screenshot, strategy image, original .pptx and slide image.
  - **Validation before restore:** format and version, checksums, record counts, ids, relationships between records, and file integrity.
  - **Restore never deletes or overwrites.** Existing records are kept. Records that match by their natural key (strategy name, trade client_ref, week, import sha256, slide number…) are linked instead of duplicated. It asks for confirmation first and reports what was added, kept and linked.
  - **Cloud copies:** an optional private copy in the backups bucket, which you can download, check and restore, or delete.
  - **Archive report:** what a backup contains, printable and exportable like the other reports.

### Phases 7–8: native (configured, not built)
- tauri-plugin-dialog and tauri-plugin-fs are registered. Capabilities: core:default, dialog:allow-save and fs:allow-write-file only.
- In the apps, reports and backups are saved through the native Save dialog, with a browser download as the fallback.
- "Take photo" (camera) on touch screens for trade and strategy screenshots.
- npm scripts: tauri:dev, tauri:build, android:dev, android:build:apk, android:build:aab.
- Setup, signing, Play Store and device test checklists: [docs/NATIVE_BUILDS.md](docs/NATIVE_BUILDS.md).

### Phase 9: cross-platform, performance, QA
- **Sync status:** a cloud icon in the top bar shows synced, syncing, offline or problem.
  - Every Supabase request is tracked.
  - Reads are retried up to 3 times with back-off. Writes are never retried automatically, so a retry can't create duplicates.
- **Code splitting:** each module loads on its first visit, and the PDF, PowerPoint and Excel exporters load only when used. The start-up bundle is 592 kB (174 kB gzipped), down from about 1 MB.
- **Dev-server fix:** a stale pre-bundled JSZip broke PowerPoint export; fixed with optimizeDeps.include.
- **Phone layout pass:** no horizontal scrolling at 375 px on any page.
- **Deployment guide:** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

### Hands-on verification (live project, owner account)
The checks used 12 TEST trades, 2 TEST strategies, plans, entries, mistakes and a screenshot. All of it was deleted afterwards, and the account was left with no records and 0 stored files.
- **Calendar:** month totals matched a hand calculation: 12 trades, +$300, +5R, 64% rule adherence, 5 green and 4 red days.
- **Goals:** all 8 progress figures matched. Copying targets to the next week left the previous week unchanged.
- **Analytics:** all 12 statistics (profit factor 1.40, expectancy +0.45R, drawdown $400 / 2R, streaks 2/2) and the filtered breakdowns matched.
- **Mindset and mistakes:** daily and trade-linked entries, linking emotions to results, and automatic repeat detection all worked.
- **Strategies:** created a strategy, uploaded an example and deleted it; the stored image was removed.
- **Reports:** all 15 categories rendered. PDF, PowerPoint and Excel were generated in both the dev and production builds. The PDF was checked visually, including the embedded screenshot.
- **Backup:** backed up 23 records and 1 file, deleted a mistake and the screenshot, then restored. Exactly 2 records came back, the file was re-uploaded and opened (HTTP 200, valid PNG), and the other 21 records were kept unchanged.

Bugs found and fixed while testing:
- The PowerPoint button had no icon.
- A separate "Screenshots" section checkbox duplicated the screenshots option.
- Prices in report tables lost their precision.
- Goal units appeared twice ("(R) (R)"), and statuses read "on track" or "within".
- A print rule would have hidden the report itself.
- The date filter made three pages 14 px too wide on phones.
- Phone calendar cells cut off amounts.
- The mistake category list showed the latest spelling of a category instead of the first.

## Phase 2: completed (2026-11-26)

- **Journal list** (`/journal`): search (pair, analysis, lessons, emotional state, tag), filters (date range,
  pair, direction, outcome, session, strategy, rule adherence), 7 sort orders, 25 per page. Filters live in the
  URL, so back/forward and links keep them. Desktop table, phone cards. Honest empty states.
- **Trade form** (`/journal/new`, `/journal/:id/edit`): all 20 spec fields in Trade / Plan / Result / Review
  sections, with planned values and actual results kept separate. Validation mirrors the SQL constraints
  (stop/target on the correct side for the direction, P/L and R signs agree with the outcome, schema decimal
  precision: prices 6 dp, lots 4 dp, money 2 dp). Planned R:R and duration are derived from levels and times
  when left blank; "Use xR" fills R from P/L ÷ risk. Inline "new strategy". Screenshots can be queued before
  the first save. Each form session has an idempotency key, so a retried save never creates a duplicate.
- **Trade detail** (`/journal/:id`): plan vs result, review, tags, link back to the source import, delete with
  confirmation (also removes the screenshot files), timestamped notes (add/edit/delete).
- **Screenshots**: multi-file upload and drag-and-drop; PNG/JPG/WEBP verified by file signature, not just the
  extension; 15 MB limit; five stages; captions; reorder by drag or arrows; delete with confirmation; full-screen
  viewer with zoom (buttons, wheel, double-click, keyboard), pan and prev/next. Private bucket, signed URLs (1 h).
- **PowerPoint import** (`/journal/import`, `/journal/import/:id`):
  - Upload: `.pptx` check, 200 MB limit, ZIP signature, SHA-256 duplicate detection; `.ppt`, password-protected
    and damaged files get a clear message. The original is stored byte-for-byte and can be downloaded at any time.
  - Extraction (in the browser, `src/features/imports/pptx.ts`): slides in true presentation order (`sldIdLst`),
    title, body text, tables and speaker notes; embedded images with their position on the slide (including
    scaled groups); hidden slides; linked, unsupported or missing media are listed as warnings, not failures.
    Failed or interrupted extractions can be retried from the stored original.
  - Review: slide strip and preview with images placed as on the slide; extracted text; pick which screenshots
    to keep, with stage and caption; then **create a new trade**, **add to an existing trade**, or **skip**.
    Slides with several screenshots can stay together as one trade or be separated into one trade per screenshot.
    Detected values (pair or instrument nickname, direction, date, time, R, R:R, outcome, session) pre-fill a full,
    editable trade form. Dates without a year use the year from earlier slides, and dateless timeframe slides
    inherit the last date. A slide right after one that became a trade defaults to "add to that trade". Text-only
    slides can be skipped in bulk. Any slide can be reviewed again later.
  - Trades keep `source_import_id`; screenshots keep `source_slide_id`. EMF/WMF/TIFF images stay in the import
    (browsers can't convert them); GIF/BMP are converted to PNG.
- Overview: recent trades link to their trade pages; empty state links to "Record a trade".
- New migration `20261126000005_import_slide_aspect.sql` (applied to the live project).

### Phase 2 checks against the owner's real decks (read locally, nothing uploaded)

| Deck | Slides | Screenshots | Parse time | Warnings |
|---|---|---|---|---|
| Trading Journal.pptx | 200 | 193 (all positioned) | ~1.2 s | 0 |
| Trading Journal Temp .pptx | 229 | 221 (all positioned) | ~1.0 s | 0 |

Both are 16:9; 28 slides hold two screenshots; about 35 are text-only section slides. Date detection was
tuned to their style ("June 01,2023", "Wednesday 27th September") and to instruments named "Nas" and "Spooz".

### Phase 2 hands-on walkthrough (2026-11-26, live project, owner signed in)

Run in the browser pane on the owner account at phone width. Everything created was labelled TEST and
deleted through the app afterwards; the database and both storage buckets were empty again.

- Journal: created a sell EURUSD trade (planned R:R and duration filled in automatically), edited it,
  uploaded a screenshot, opened the full-screen viewer, added a note, and checked filters and search (URL kept).
- Import: a 3-slide test deck (title slide, a GBP/USD slide with two screenshots, a 4H follow-up slide).
  Upload, parsing, stored original and slide images worked. Bulk skip, detection pre-fill (pair, direction,
  time, -1R, loss, London, date carried from the title slide) and saving a trade from a slide worked.
- Delete: trades (with notes and screenshots) and the import were removed, and so were their files in storage.

Bugs found and fixed:
- The follow-up slide right after a saved slide did not suggest "Add to existing trade". The next slide opened
  before the refreshed list arrived and kept its first choice. It now picks up the suggestion when the list refreshes.
- Reopening a slide and adding it to the same trade again attached its screenshots a second time. Screenshots
  from one slide are now attached to a trade only once; a notice explains when they were already there.
- Prices dropped trailing zeros (1.0850 shown as 1.085). They now keep instrument precision: 4 decimals for FX,
  3 for JPY pairs, 2 for metals and indices.
- After saving an edit, the trade page opened scrolled to the bottom. New pages now open at the top.
- After "Skip N without screenshots" the review now moves to the first slide that still needs a decision;
  "Skip 1 slides" is now "Skip 1 slide".

## Phase 1: completed

- Vite + React 19 + TypeScript project, `@/` path alias, Tailwind CSS 4.
- Design system (`src/styles/index.css`, `src/components/ui`): dark glassmorphism tokens,
  light mode, runtime accent colour, glass utilities, reduced-motion support, A4 print styles.
- Floating sticky glass top navigation: logo left; 7 primary modules; "More" menu
  (Strategy Library, Mistake Tracker, Settings); notifications, settings and profile menu right.
- Mobile/Android navigation: floating bottom bar (4 pinned) plus a "More" sheet with all 10 modules.
- Auth (Supabase, PKCE, persisted session, auto refresh): register (display name), login,
  logout, forgot password, reset-password landing, route protection, setup screen when the
  backend is not configured.
- Settings: profile (display name, currency, starting balance, timezone), theme (dark/light/system),
  accent colour (presets and custom), password change, account/device info. Preferences are saved
  locally and to the profile, so they follow the user across devices.
- Overview dashboard with live Supabase queries: 8 KPI cards, equity curve (money/R toggle),
  daily performance, performance by session, this week vs weekly plan, recent activity, recent
  reflections; Day/Week/Month/Quarter/Year/Custom filter. Loading, empty and error states.
  No hard-coded statistics.
- Pure metrics engine (`src/features/analytics/metrics.ts`), formulas in `docs/METRICS.md`.
- Database migrations (`supabase/migrations/`): 14 tables, `daily_trade_summary` view
  (security_invoker), composite owner foreign keys, check constraints, indexes, `updated_at`
  triggers, profile-on-signup trigger, `client_ref` idempotency key for duplicate-safe sync.
- RLS on all tables (owner-only CRUD; anon has no access).
- 4 private storage buckets with size/MIME limits and owner-folder policies.
- Platform detection (`src/lib/platform.ts`), network status banner.
- Docs: `README.md`, `DATABASE_SETUP.md`, `.env.example`, `docs/METRICS.md`.

## Test results (2026-11-26, final)

| Check | Result |
|---|---|
| npm run typecheck | ✅ pass |
| npm test | ✅ 103/103 in 14 files. Phase 1: 32; journal and import: 33; calendar: 6; goals: 4; analytics breakdowns: 4; psychology and mistakes: 6; reports and renderers: 8; backup and restore: 7; sync retry: 3. |
| npm run build | ✅ pass, no warnings. Start-up chunk 592 kB (174 kB gzipped). |
| npm run lint | ⚠️ 0 errors. React style warnings only: set-state-in-effect in older hooks, fast-refresh exports. |
| Live browser tests | ✅ every module, desktop and 375 px phone, dev and production builds (see "Hands-on verification") |
| Supabase advisors | ✅ security: only "leaked password protection" (an Auth setting). Performance: "unused index" notices only. |
| Windows / Android builds | ❌ not run (no toolchain on this machine) |

The DB tests run the real migration files on PGlite with a minimal stand-in for Supabase's
`auth` and `storage` schemas. They prove the SQL and policies behave correctly; the same checks were then
re-confirmed on the live project (below).

## Supabase verification (2026-11-26, live project)

Run on the real database inside a rolled-back transaction, so no test data remains:
a new auth user gets a profile automatically (display name carried over); a user sees only their
own trades and profile; a second user sees 0 of the first user's trades and summary rows, updates 0 of
them, and can't insert rows owned by the first user (42501); anon can't read tables (42501).
14/14 tables have RLS; 4 private buckets with 4 owner-folder storage policies.
Migration `20261126000004_foreign_key_indexes.sql` was added after the performance advisor flagged
12 unindexed composite foreign keys.

## Outstanding / next

1. **Owner action:** in the Supabase dashboard (Authentication, then URL Configuration), set Site URL to
   http://localhost:1420 (later your production address) and add <that address>/** as a redirect URL.
2. **Owner action (optional):** turn on leaked-password protection (Authentication, then Passwords).
3. **Windows build:** free some disk space, install Rust and the MSVC Build Tools, run npm run tauri:build and test on Windows ([docs/NATIVE_BUILDS.md](docs/NATIVE_BUILDS.md)).
4. **Android build:**
   1. Install Android Studio, SDK/NDK and JDK 17.
   2. Run npm run tauri -- android init.
   3. Build a debug APK and test it on a phone.
   4. Build the release APK and AAB with your signing key.
5. **Cross-platform sync test** across web, Windows and Android once the native builds exist.
6. Optional: import your real journal deck.

## Known issues / limitations

- **Native apps:** untested. The Rust plugin wiring and capabilities haven't been compiled.
- **No offline editing.** The apps warn when offline and retry reads, but changes need a connection.
- **Native auth emails** link to the web address (VITE_PUBLIC_SITE_URL); deep links aren't set up.
- **Sharing on Android:** the Android WebView has no Web Share API, so a report is saved first and shared from the Files app. Browsers that support sharing get a "Share PDF" button.
- **PDF text** uses the built-in Helvetica font:
  - The symbols − ≥ ✓ are replaced with plain-text equivalents.
  - Non-Latin scripts in notes (for example Chinese) won't render in the PDF. The preview, PowerPoint and Excel are unaffected.
- **Excel:** contains tables and formulas but no charts; the chart data is included as tables.
- **Backups:** size is limited by browser memory. Cloud copies are capped at 50 MB on the free Supabase plan.
- **Restore:** adds and links records, and never overwrites records that already exist.
- **PowerPoint import preview:**
  - Screenshots are placed where they sat, but shapes and styling aren't drawn.
  - A single pasted image containing several charts can't be split.
  - EMF, WMF and TIFF slide images can't be shown.
- **Lint:** older hooks still call setState inside effects (style warnings only).

## Branding (2026-11-26)

The 20 Point Fund Managers logo (supplied PNG) is used throughout. Files are in `public/brand/`, made from the
original with a transparent background:
- `logo-full.png`: the full logo (mark and wordmark).
- `logo-on-white.png`: the full logo on white, used on report covers.
- `logo-mark.png`: the stripes only.
- `favicon-64.png`: the browser tab icon.
- `icon-source.png`: a 1024 px mark on white, the source for the native icons.

Where it appears:
- **Top bar:** the mark on a light tile, because the logo's greys need a light background in the dark theme.
- **Sign-in pages:** the full logo.
- **Browser tab:** the favicon.
- **Reports:** the preview header, the PDF cover and the PowerPoint title slide.
- **Native apps:** the Windows and Android icons were regenerated from the mark with `tauri icon` (white adaptive-icon background on Android).

The app name is still "TradeJournal".

## Renamed to "20 Point" (2026-11-26)

The visible app name changed from TradeJournal to **20 Point** in:
- the top bar, page title and sign-in text;
- report headers, footers, file names and file properties;
- backup file names, the backup manifest and backup messages;
- the Windows/Android window title, product name and publisher ("20 Point Fund Managers").

These internal identifiers were kept on purpose:
- the backup format id `tradejournal-backup`, so existing backups still restore;
- the folder and package names (the app id was later changed to `com.twentypoint.app`, see below).
- the folder and package names.

## App id changed (2026-11-26)

The Windows/Android app id is now `com.twentypoint.app` (in `src-tauri/tauri.conf.json`). No native build had been made, so nothing installed is affected.
The Android debug build uses `com.twentypoint.app.debug`. Once the app is published on Google Play, this id can't change.

## Error screen (2026-11-26)

- React Router's default "Unexpected Application Error" page is replaced by `src/components/layout/RouteError.tsx`.
- A page that crashes now shows "Something went wrong" inside the app, so the sidebar and top bar keep working. It has Reload, Go to Overview and collapsible technical details.
- If a page's code fails to download (after an update or a dev-server restart), the app reloads once by itself, then shows "This page couldn't load" with a Reload button. A 30-second guard stops reload loops.
- Sign-in pages and the app shell use a full-screen version with the logo.
- Tests: `RouteError.test.tsx` (3). Total 106 tests in 15 files.

## MetaTrader 5 import and live sync (2026-11-26)

- New page: Journal → MetaTrader 5 (`/journal/mt5`). Details are in `docs/MT5.md`.
- **Report import:** reads MT5 HTML (UTF-16) and Open XML reports, shows a preview, and saves the Positions table.
- **Live sync:** the `public/mt5/TwentyPointSync.mq5` EA sends deals to the `mt5-sync` Edge Function.
  - The function is deployed with verify_jwt off and authenticates with a per-account sync key. Only the key's hash is stored.
- **Migration 6 (`mt5_sync`), applied:**
  - `trades.external_source`, `external_account` and `external_id`, unique per user.
  - `mt5_connections` table. Owners can only update `label` and `revoked_at`.
- **Shared code:** `src/features/mt5/mt5Model.ts` is copied to `supabase/functions/mt5-sync/`, and a test keeps the two identical.
- **Backup restore** matches MT5 trades by account and position id.
- **Tests:** 9 model and report tests and 3 DB tests. Total 118 in 16 files.
- **Live checks** (all test data deleted afterwards):
  - Simulated EA requests: an open position, then a partial close and a full close, update one trade with the correct net P/L, fees and R.
  - A wrong account, a bad key and a missing key are refused.
  - In the UI: a report is imported, and importing it again creates no duplicates.
  - A key created in the app is accepted by the function, and the connection shows Online.
- **Not verified:** the EA hasn't been compiled or run in a real MT5 terminal.
