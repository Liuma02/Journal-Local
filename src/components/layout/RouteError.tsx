import { useEffect } from 'react'
import { isRouteErrorResponse, Link, useRouteError } from 'react-router-dom'
import { AlertTriangle, Compass, RefreshCw } from 'lucide-react'
import { Button, GlassCard } from '@/components/ui'
import { BrandLogo } from '@/components/navigation/Logo'

const RELOAD_KEY = 'tj-chunk-reload-at'

/** A page's code failed to download: usually a new version was deployed or the dev server restarted. */
export function isChunkLoadError(e: unknown): boolean {
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e)
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading (CSS )?chunk|ChunkLoadError|Outdated Optimize Dep/i.test(msg)
}

function describe(error: unknown): { title: string; message: string; detail?: string; notFound?: boolean; chunk?: boolean } {
  if (isRouteErrorResponse(error)) {
    if (error.status === 404) return { title: 'Page not found', message: 'This page doesn’t exist or was moved.', notFound: true }
    return { title: `Error ${error.status}`, message: error.statusText || 'The page couldn’t be loaded.' }
  }
  if (isChunkLoadError(error)) {
    return { title: 'This page couldn’t load', message: 'The app was updated or the connection dropped while the page was opening. Reload to get the latest version.', chunk: true }
  }
  const err = error instanceof Error ? error : new Error(String(error))
  if (/Failed to fetch|NetworkError|Load failed/i.test(err.message)) {
    return { title: 'You appear to be offline', message: 'Could not reach the server. Check your connection, then reload.' }
  }
  return { title: 'Something went wrong', message: 'This page hit an unexpected error. Your saved data is not affected.', detail: err.stack || err.message }
}

/**
 * Error screen for the router. Inside the app it renders in the content area so the
 * navigation stays usable; `fullScreen` is used where there's no shell (sign-in pages,
 * or when the shell itself fails).
 */
export function RouteError({ fullScreen = false }: { fullScreen?: boolean }) {
  const error = useRouteError()
  const info = describe(error)

  useEffect(() => {
    console.error(error)
    // A stale page chunk is fixed by one reload. Guard against a reload loop.
    if (!info.chunk) return
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
    if (Date.now() - last > 30_000) {
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
      window.location.reload()
    }
  }, [error, info.chunk])

  const Icon = info.notFound ? Compass : AlertTriangle
  const card = (
    <GlassCard className={fullScreen ? 'w-full max-w-md' : 'mt-6'}>
      <div role="alert" className="flex flex-col items-center px-6 py-10 text-center">
        <span className={`mb-3 grid size-11 place-items-center rounded-2xl border ${info.notFound ? 'border-line bg-surface text-muted' : 'border-negative/30 bg-negative/10 text-negative'}`}>
          <Icon className="size-5" />
        </span>
        <h1 className="text-base font-semibold text-fg">{info.title}</h1>
        <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted">{info.message}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {!info.notFound && (
            <Button icon={RefreshCw} onClick={() => window.location.reload()}>
              Reload
            </Button>
          )}
          <Link to="/" reloadDocument={!info.notFound} className="inline-flex h-10 items-center rounded-2xl px-4 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-fg">
            Go to Overview
          </Link>
        </div>
        {info.detail && (
          <details className="mt-6 w-full text-left">
            <summary className="cursor-pointer text-xs text-subtle hover:text-muted">Technical details</summary>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-surface p-3 text-[11px] leading-relaxed text-muted">{info.detail}</pre>
          </details>
        )}
      </div>
    </GlassCard>
  )

  if (!fullScreen) return card
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 p-4">
      <BrandLogo className="scale-75" />
      {card}
    </div>
  )
}
