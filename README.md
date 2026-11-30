# 20 Point

A personal Forex trading journal for **web, Windows and Android**, built on one shared
React + TypeScript codebase and one Supabase backend.

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, Lucide, Recharts
- **Backend:** Supabase (Postgres + RLS, Auth, private Storage)
- **Native shells:** Tauri 2 (Windows desktop, Android)

## Quick start (web)

Requires Node.js 20+.

```powershell
npm install
Copy-Item .env.example .env.local   # then fill in your Supabase URL and anon key
npm run dev                          # http://localhost:1420
```

Without `.env.local` the app shows a setup screen. It never displays fake data.
Database setup is covered in [DATABASE_SETUP.md](DATABASE_SETUP.md).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on port 1420 (the port Tauri expects) |
| `npm run build` | Type-check and production build to `dist/` |
| `npm run typecheck` | TypeScript only |
| `npm test` | Unit tests plus migration/RLS tests on an in-process Postgres |
| `npm run lint` | oxlint |
| `npm run tauri dev` | Windows desktop app in dev mode (needs Rust) |
| `npm run tauri build` | Windows installer (needs Rust) |

## Project layout

```
src/
  components/   ui/ (design-system primitives), navigation/, layout/, charts/
  contexts/     Auth, Theme (dark/light/system + accent), Toast
  features/     auth, dashboard, analytics (pure metrics), settings; later phases add journal, imports, ...
  hooks/        useAsync, useNetworkStatus, useDismiss
  lib/          supabase/client.ts (single shared client), platform.ts (web/windows/android detection)
  services/     Supabase queries, kept out of components
  styles/       design tokens, glass utilities, print styles
  types/        domain types mirroring the database
  utils/        dates, formatting
supabase/migrations/   schema, RLS, storage (applied in order)
src-tauri/             Tauri 2 shell for Windows and Android
tests/db/              migration + RLS tests (PGlite)
docs/METRICS.md        performance formulas
```

## Native builds

Windows and Android builds use Tauri 2 (`src-tauri/`, identifier `com.twentypoint.app`). Prerequisites,
build commands, signing and test checklists are in [docs/NATIVE_BUILDS.md](docs/NATIVE_BUILDS.md).
Web deployment: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

Progress and status: [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md).
