import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { BookOpen, ChevronLeft, ChevronRight, FileStack, Radio, FilterX, Plus, Search, SlidersHorizontal } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Button, cx, EmptyState, ErrorNotice, GlassCard, Input, Select, Skeleton } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useAsync } from '@/hooks/useAsync'
import { DEFAULT_FILTERS, listStrategies, listTradedPairs, listTrades, type TradeFilters, type TradeSort } from '@/services/trades'
import { ADHERENCE_LABELS, OUTCOME_LABELS, RULE_ADHERENCE, SESSION_LABELS, TRADE_OUTCOMES, TRADING_SESSIONS, type Trade } from '@/types/domain'
import { formatDateShort } from '@/utils/dates'
import { formatMoney, formatR, toneOf } from '@/utils/format'
import { DirectionBadge, OutcomeBadge } from './badges'

const PAGE_SIZE = 25
const SORTS: { id: TradeSort; label: string }[] = [
  { id: 'date_desc', label: 'Newest first' },
  { id: 'date_asc', label: 'Oldest first' },
  { id: 'pnl_desc', label: 'Highest P/L' },
  { id: 'pnl_asc', label: 'Lowest P/L' },
  { id: 'r_desc', label: 'Highest R' },
  { id: 'r_asc', label: 'Lowest R' },
  { id: 'pair_asc', label: 'Pair A–Z' },
]
const FILTER_KEYS = Object.keys(DEFAULT_FILTERS) as (keyof TradeFilters)[]

function readFilters(sp: URLSearchParams): TradeFilters {
  const f = { ...DEFAULT_FILTERS } as Record<string, string>
  for (const k of FILTER_KEYS) {
    const v = sp.get(k)
    if (v != null) f[k] = v
  }
  if (!SORTS.some((s) => s.id === f.sort)) f.sort = DEFAULT_FILTERS.sort
  return f as unknown as TradeFilters
}

export function JournalPage() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const currency = profile?.base_currency ?? 'USD'
  const [sp, setSp] = useSearchParams()
  const filters = readFilters(sp)
  const page = Math.max(0, Number(sp.get('page') ?? 0) || 0)
  const [search, setSearch] = useState(filters.search)
  const [showFilters, setShowFilters] = useState(() => FILTER_KEYS.some((k) => k !== 'search' && k !== 'sort' && sp.get(k)))

  const key = sp.toString()
  const trades = useAsync(() => listTrades(filters, page, PAGE_SIZE), [key])
  const strategies = useAsync(listStrategies, [])
  const pairs = useAsync(listTradedPairs, [])

  const update = (patch: Partial<TradeFilters>, keepPage = false) => {
    const next = new URLSearchParams(sp)
    for (const [k, v] of Object.entries(patch)) {
      if (v && v !== DEFAULT_FILTERS[k as keyof TradeFilters]) next.set(k, v)
      else next.delete(k)
    }
    if (!keepPage) next.delete('page')
    setSp(next, { replace: true })
  }

  // Debounce free-text search into the URL.
  useEffect(() => {
    if (search === filters.search) return
    const t = window.setTimeout(() => update({ search }), 300)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  const activeFilters = FILTER_KEYS.filter((k) => k !== 'sort' && filters[k]).length
  const total = trades.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const strategyName = (id: string | null) => strategies.data?.find((s) => s.id === id)?.name

  return (
    <>
      <PageHeader
        title="Journal"
        description="Every trade you've recorded. Search, filter and open any trade."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={Radio} onClick={() => navigate('/journal/mt5')}>
              MetaTrader 5
            </Button>
            <Button variant="secondary" icon={FileStack} onClick={() => navigate('/journal/import')}>
              Import PowerPoint
            </Button>
            <Button icon={Plus} onClick={() => navigate('/journal/new')}>
              New trade
            </Button>
          </div>
        }
      />

      <GlassCard className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-60">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" />
            <Input aria-label="Search trades" placeholder="Search pair, analysis, lessons, emotions or tag" className="pl-10" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select aria-label="Sort" className="w-auto min-w-40 flex-none" value={filters.sort} onChange={(e) => update({ sort: e.target.value as TradeSort })}>
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
          <Button variant={showFilters || activeFilters ? 'secondary' : 'ghost'} icon={SlidersHorizontal} onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}>
            Filters{activeFilters ? ` (${activeFilters})` : ''}
          </Button>
          {activeFilters > 0 && (
            <Button
              variant="ghost"
              icon={FilterX}
              onClick={() => {
                setSearch('')
                setSp(filters.sort !== DEFAULT_FILTERS.sort ? { sort: filters.sort } : {}, { replace: true })
              }}
            >
              Clear
            </Button>
          )}
        </div>
        {showFilters && (
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 md:grid-cols-4 xl:grid-cols-8">
            <Input type="date" aria-label="From date" title="From" value={filters.from} onChange={(e) => update({ from: e.target.value })} />
            <Input type="date" aria-label="To date" title="To" value={filters.to} onChange={(e) => update({ to: e.target.value })} />
            <Select aria-label="Pair" value={filters.pair} onChange={(e) => update({ pair: e.target.value })}>
              <option value="">All pairs</option>
              {(pairs.data ?? []).map((p) => (
                <option key={p}>{p}</option>
              ))}
            </Select>
            <Select aria-label="Direction" value={filters.direction} onChange={(e) => update({ direction: e.target.value as TradeFilters['direction'] })}>
              <option value="">Buy & sell</option>
              <option value="buy">Buy</option>
              <option value="sell">Sell</option>
            </Select>
            <Select aria-label="Outcome" value={filters.outcome} onChange={(e) => update({ outcome: e.target.value as TradeFilters['outcome'] })}>
              <option value="">All outcomes</option>
              {TRADE_OUTCOMES.map((o) => (
                <option key={o} value={o}>
                  {OUTCOME_LABELS[o]}
                </option>
              ))}
            </Select>
            <Select aria-label="Session" value={filters.session} onChange={(e) => update({ session: e.target.value as TradeFilters['session'] })}>
              <option value="">All sessions</option>
              {TRADING_SESSIONS.map((s) => (
                <option key={s} value={s}>
                  {SESSION_LABELS[s]}
                </option>
              ))}
            </Select>
            <Select aria-label="Strategy" value={filters.strategyId} onChange={(e) => update({ strategyId: e.target.value })}>
              <option value="">All strategies</option>
              <option value="none">No strategy</option>
              {(strategies.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <Select aria-label="Rule adherence" value={filters.adherence} onChange={(e) => update({ adherence: e.target.value as TradeFilters['adherence'] })}>
              <option value="">Any adherence</option>
              {RULE_ADHERENCE.map((r) => (
                <option key={r} value={r}>
                  {ADHERENCE_LABELS[r]}
                </option>
              ))}
            </Select>
          </div>
        )}
      </GlassCard>

      {trades.error ? (
        <ErrorNotice error={trades.error} onRetry={trades.reload} />
      ) : trades.loading && !trades.data ? (
        <GlassCard className="space-y-2 p-4">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </GlassCard>
      ) : total === 0 ? (
        <GlassCard>
          {activeFilters ? (
            <EmptyState icon={FilterX} title="No trades match these filters">
              Try widening the date range or clearing filters.
            </EmptyState>
          ) : (
            <EmptyState
              icon={BookOpen}
              title="No trades yet"
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button icon={Plus} onClick={() => navigate('/journal/new')}>
                    Record a trade
                  </Button>
                  <Button variant="secondary" icon={FileStack} onClick={() => navigate('/journal/import')}>
                    Import from PowerPoint
                  </Button>
                </div>
              }
            >
              Record your first trade, or bring in your existing PowerPoint journal.
            </EmptyState>
          )}
        </GlassCard>
      ) : (
        <GlassCard className={cx('overflow-hidden transition-opacity', trades.loading && 'opacity-60')}>
          {/* Desktop table */}
          <table className="hidden w-full text-sm md:table">
            <thead className="border-b border-line text-left text-xs text-muted">
              <tr>
                <th className="px-5 py-3 font-medium">Date</th>
                <th className="px-3 py-3 font-medium">Pair</th>
                <th className="px-3 py-3 font-medium">Side</th>
                <th className="px-3 py-3 font-medium">Session</th>
                <th className="px-3 py-3 font-medium">Strategy</th>
                <th className="px-3 py-3 font-medium">Outcome</th>
                <th className="px-3 py-3 text-right font-medium">P/L</th>
                <th className="px-5 py-3 text-right font-medium">R</th>
              </tr>
            </thead>
            <tbody>
              {trades.data!.rows.map((t) => (
                <tr key={t.id} onClick={() => navigate(`/journal/${t.id}`)} className="cursor-pointer border-b border-line/60 last:border-0 hover:bg-surface">
                  <td className="px-5 py-3 tabular text-muted">
                    <Link to={`/journal/${t.id}`} className="text-fg hover:text-accent" onClick={(e) => e.stopPropagation()}>
                      {formatDateShort(t.trade_date)}
                    </Link>
                    {t.entry_time && <span className="ml-2 text-xs">{t.entry_time.slice(0, 5)}</span>}
                  </td>
                  <td className="px-3 py-3 font-medium text-fg">{t.pair}</td>
                  <td className="px-3 py-3">
                    <DirectionBadge direction={t.direction} />
                  </td>
                  <td className="px-3 py-3 text-muted">{t.session ? SESSION_LABELS[t.session] : '—'}</td>
                  <td className="max-w-40 truncate px-3 py-3 text-muted">{strategyName(t.strategy_id) ?? '—'}</td>
                  <td className="px-3 py-3">
                    <OutcomeBadge outcome={t.outcome} />
                  </td>
                  <td className={cx('px-3 py-3 text-right tabular', toneClass(t.pnl))}>{formatMoney(t.pnl, currency, { sign: true })}</td>
                  <td className={cx('px-5 py-3 text-right tabular', toneClass(t.result_r))}>{formatR(t.result_r)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Phone cards */}
          <ul className="divide-y divide-line md:hidden">
            {trades.data!.rows.map((t) => (
              <TradeCard key={t.id} trade={t} currency={currency} strategy={strategyName(t.strategy_id)} />
            ))}
          </ul>

          <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-xs text-muted">
            <span className="tabular">
              {page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} of {total} trade{total === 1 ? '' : 's'}
            </span>
            <div className="flex items-center gap-1">
              <Button size="sm" variant="ghost" icon={ChevronLeft} aria-label="Previous page" disabled={page === 0} onClick={() => setSp(withPage(sp, page - 1), { replace: true })} />
              <span className="tabular">
                {page + 1} / {pages}
              </span>
              <Button size="sm" variant="ghost" icon={ChevronRight} aria-label="Next page" disabled={page + 1 >= pages} onClick={() => setSp(withPage(sp, page + 1), { replace: true })} />
            </div>
          </div>
        </GlassCard>
      )}
    </>
  )
}

function withPage(sp: URLSearchParams, page: number) {
  const next = new URLSearchParams(sp)
  if (page > 0) next.set('page', String(page))
  else next.delete('page')
  return next
}

const toneClass = (v: number | null) => ({ positive: 'text-positive', negative: 'text-negative', neutral: 'text-muted' })[toneOf(v)]

function TradeCard({ trade: t, currency, strategy }: { trade: Trade; currency: string; strategy?: string }) {
  return (
    <li>
      <Link to={`/journal/${t.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-medium text-fg">{t.pair}</span>
            <DirectionBadge direction={t.direction} />
            <OutcomeBadge outcome={t.outcome} />
          </div>
          <p className="mt-0.5 truncate text-xs text-muted">
            {formatDateShort(t.trade_date)}
            {t.session && ` · ${SESSION_LABELS[t.session]}`}
            {strategy && ` · ${strategy}`}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className={cx('text-sm tabular', toneClass(t.pnl))}>{formatMoney(t.pnl, currency, { sign: true })}</p>
          <p className={cx('text-xs tabular', toneClass(t.result_r))}>{formatR(t.result_r)}</p>
        </div>
      </Link>
    </li>
  )
}
