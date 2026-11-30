# Deployment

All three apps use the same Supabase project, so a trade, screenshot or weekly goal saved
on one platform appears on the others after a refresh.

## 1. Supabase (once)

See [DATABASE_SETUP.md](../DATABASE_SETUP.md):
1. Apply migrations 1–5.
2. Under Authentication → URL Configuration, set Site URL to the production web address and add `<that address>/**` to Redirect URLs.
3. Optional: turn on leaked-password protection.

## 2. Web

```powershell
npm ci
```

```powershell
npm run build
```

`dist/` is a static single-page app. Host it on any static host (Netlify, Vercel, Cloudflare Pages, Azure Static Web Apps, nginx):

- **Single-page fallback:** every unknown path must serve `index.html`. For example, on Netlify add `/* /index.html 200` to `public/_redirects`. On nginx use `try_files $uri /index.html;`.
- **Build environment variables:**
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY` (the publishable key, **never** the service-role key)
  - `VITE_PUBLIC_SITE_URL` (the production address, used in auth emails from the native apps)
- **HTTPS only.** Supabase sessions are stored in the browser's local storage.

To preview the production build locally:

```powershell
npm run preview -- --port 4173
```

## 3. Windows and Android

See [NATIVE_BUILDS.md](NATIVE_BUILDS.md). Both builds bundle the same `dist/` and read the same
`VITE_*` variables at build time.

## Release checklist

1. Run each check and confirm it passes:

```powershell
npm run typecheck
```

```powershell
npm test
```

```powershell
npm run build
```

```powershell
npm run lint
```

2. In the Supabase dashboard (Advisors → Security), check that no "RLS disabled" findings appear.
3. Sign in on each platform and check that the same journal shows.
4. Create a backup (Reports → Backup and Archive) before upgrading the database.
