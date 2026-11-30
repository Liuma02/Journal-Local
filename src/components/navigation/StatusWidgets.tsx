import { useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { CloudCheck, CloudOff, Loader2, TriangleAlert } from 'lucide-react'
import { cx } from '@/components/ui'
import { useAsync } from '@/hooks/useAsync'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { getSyncState, subscribeSync } from '@/lib/syncStatus'
import { weeklyProgress } from '@/features/goals/goalsModel'
import { getWeeklyPlan } from '@/services/planning'
import { DEFAULT_FILTERS, listTrades } from '@/services/trades'
import { addDays, startOfWeek, toISODate } from '@/utils/dates'

/** Small cloud icon: synced / syncing / offline / problem, with a text label for screen readers. */
export function SyncIndicator() {
  const online = useNetworkStatus()
  const s = useSyncExternalStore(subscribeSync, getSyncState, getSyncState)
  const status = !online ? 'offline' : s.inFlight > 0 ? 'syncing' : s.lastError ? 'error' : 'synced'
  const label = {
    offline: 'Offline: changes cannot be saved until the connection returns',
    syncing: 'Syncing with the server…',
    error: `Sync problem: ${s.lastError}. Your last action may not have been saved.`,
    synced: 'All changes saved to the server',
  }[status]
  const Icon = { offline: CloudOff, syncing: Loader2, error: TriangleAlert, synced: CloudCheck }[status]
  return (
    <span role="status" aria-label={label} title={label} className={cx('grid size-9 place-items-center rounded-full', status === 'offline' || status === 'error' ? 'text-warning' : 'text-subtle')}>
      <Icon className={cx('size-4', status === 'syncing' && 'animate-spin')} />
    </span>
  )
}

/** This week's goal alerts (breached limits and met targets), from the trades and the week's plan. */
export function NotificationsPanel() {
  const [range] = useState(() => {
    const s = startOfWeek(new Date())
    return { from: toISODate(s), to: toISODate(addDays(s, 6)) }
  })
  const data = useAsync(async () => {
    const plan = await getWeeklyPlan(range.from)
    if (!plan) return null
    const { rows } = await listTrades({ ...DEFAULT_FILTERS, from: range.from, to: range.to }, 0, 500)
    return weeklyProgress(plan, rows).filter((g) => g.status === 'breached' || g.status === 'met')
  }, [range.from])
  return (
    <div className="glass-strong absolute top-11 right-0 w-72 rounded-2xl p-4">
      <p className="text-sm font-medium text-fg">This week</p>
      {data.loading ? (
        <p className="mt-1 text-xs text-muted">Checking your goals…</p>
      ) : data.data == null ? (
        <p className="mt-1 text-xs leading-relaxed text-muted">
          No plan for this week yet. <Link to="/goals" className="text-accent hover:underline">Set your targets</Link> to get alerts for loss limits and goals.
        </p>
      ) : !data.data.length ? (
        <p className="mt-1 text-xs text-muted">No limits breached and no targets met yet this week.</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {data.data.map((g) => (
            <li key={g.id} className={cx('text-xs', g.status === 'breached' ? 'text-negative' : 'text-positive')}>
              {g.status === 'breached' ? 'Limit breached' : 'Target met'}: {g.label}
              {g.detail && <span className="text-muted"> · {g.detail}</span>}
            </li>
          ))}
        </ul>
      )}
      <Link to="/goals" className="mt-3 inline-block text-xs text-accent hover:underline">
        Open Goals
      </Link>
    </div>
  )
}
