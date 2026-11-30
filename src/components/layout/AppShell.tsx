import { useEffect } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { WifiOff } from 'lucide-react'
import { TopNav } from '@/components/navigation/TopNav'
import { MobileNav } from '@/components/navigation/MobileNav'
import { Spinner } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'

/** Authenticated layout: floating top bar, content, and the phone bottom bar. */
export function AppShell() {
  const { loading, session, recovering } = useAuth()
  const online = useNetworkStatus()
  const location = useLocation()

  if (loading) return <FullScreenSpinner />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (recovering) return <Navigate to="/reset-password" replace />

  return (
    <div className="min-h-dvh">
      <ScrollToTop />
      <TopNav />
      {!online && (
        <div role="status" className="no-print mx-auto mt-3 flex max-w-7xl items-center gap-2 px-4 text-xs text-warning md:px-6">
          <WifiOff className="size-3.5" /> You're offline. Data shown may be out of date and changes cannot be saved until the connection returns.
        </div>
      )}
      <main className="mx-auto max-w-7xl px-3 pt-5 pb-28 md:px-5 md:pb-12">
        <Outlet />
      </main>
      <MobileNav />
    </div>
  )
}

/** Opens each new page at the top. Only the path counts, so changing filters keeps the scroll position. */
function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export function FullScreenSpinner() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <Spinner />
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex min-w-0 flex-wrap items-end justify-between gap-4 px-1">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg md:text-[28px]">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions}
    </div>
  )
}
