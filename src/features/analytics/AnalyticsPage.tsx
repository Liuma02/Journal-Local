import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarChart3, CalendarRange, Layers, LineChart, PieChart, Table2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Button, CardHeader, cx, EmptyState, ErrorNotice, GlassCard, Select, Skeleton } from '@/components/ui'
import { DistributionChart, EquityCurveChart, GroupBarChart, type Unit } from '@/components/charts/Charts'
import { useAuth } from '@/contexts/AuthContext'
import { useAsync } from '@/hooks/useAsync'
import { DateRangeFilter, type RangeSelection } from '@/features/dashboard/DateRangeFilter'
import { fetchTradesInRange } from '@/services/dashboard'
import { listStrategies } from '@/services/trades'
import { ADHERENCE_LABELS, RULE_ADHERENCE, SESSION_LABELS, TRADING_SESSIONS, type StrategyOption, type TradeSummaryRow } from '@/types/domain'
import { formatDateLong, formatDateShort, rangeForPreset } from '@/utils/dates'
import { formatMoney, formatPercent, formatR, formatRatio } from '@/utils/format'
import { applyFilters, labelFor, NO_FILTERS, type AnalyticsFilters } from './labels'
import { breakdown, DIMENSION_LABELS, equityCurve, rDistribution, summarise, type BreakdownTrade, type Dimension, type GroupPerformance } from './metrics'
import { StatGrid, UnitToggle } from './StatGrid'

const NO_ROWS: TradeSummaryRow[] = []
const ALL_TIME = { from: '1990-01-01', to: '2100-12-31' }

export function AnalyticsPage() {
  const { profile } = useAuth()
  const currency = profile?.base_currency ?? 'USD'
  const [selection, setSelection] = useState<RangeSelection>({ preset: 'year', range: rangeForPreset('year') })
  const [allTime, setAllTime] = useState(false)
  const [filters, setFilters] = useState<AnalyticsFilters>(NO_FILTERS)
  const [unit, setUnit] = useState<Unit>('money')
  const [dim, setDim] = useState<Dimension>('pair')

  const range = allTime ? ALL_TIME : selection.range
  const trades = useAsync(() => fetchTradesInRange(range), [range.from, range.to])
  const strategies = useAsync(listStrategies, [])
  const strategyList = useMemo(() => strategies.data ?? [], [strategies.data])
  const all = trades.data ?? NO_ROWS
  const rows = useMemo(() => applyFilters(all, filters), [all, filters])

  const summary = useMemo(() => summarise(rows, profile?.starting_balance), [rows, profile?.starting_balance])
  const curve = useMemo(() => equityCurve(rows), [rows])
  const monthly = useMemo(() => breakdown(rows as BreakdownTrade[], 'month'), [rows])
  const pairs = useMemo(() => breakdown(rows as BreakdownTrade[], 'pair'), [rows])
  const sessions = useMemo(() => breakdown(rows as BreakdownTrade[], 'session'), [rows])
  const strategiesPerf = useMemo(() => breakdown(rows as BreakdownTrade[], 'strategy'), [rows])
  const distribution = useMemo(() => rDistribution(rows), [rows])
  const table = useMemo(() => breakdown(rows as BreakdownTrade[], dim), [rows, dim])
  const pairOptions = useMemo(() => [...new Set(all.map((t) => t.pair))].sort(), [all])
  const active = Object.values(filters).filter(Boolean).length
  const loading = trades.loading
  const empty = !loading && !rows.some((t) => t.outcome === 'win' || t.outcome === 'loss' || t.outcome === 'breakeven')

  const set = (k: keyof AnalyticsFilters, v: string) => setFilters((f) => ({ ...f, [k]: v }))

  return (
    <>
      <PageHeader
        title="Analytics"
        description={allTime ? 'All recorded trades' : `${formatDateShort(range.from)} – ${formatDateLong(range.to)}`}
        actions={
          <div className="flex w-full min-w-0 flex-col items-stretch gap-2 sm:w-auto sm:items-end">
            <div className={cx(allTime && 'pointer-events-none opacity-50')}>
              <DateRangeFilter value={selection} onChange={setSelection} />
            </div>
            <label className="flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" className="accent-[var(--tj-accent)]" checked={allTime} onChange={(e) => setAllTime(e.target.checked)} /> All time
            </label>
          </div>
        }
      />

      <GlassCard className="mb-4 grid grid-cols-2 gap-2 p-3 md:grid-cols-6">
        <Select aria-label="Pair" value={filters.pair} onChange={(e) => set('pair', e.target.value)} className="h-9 text-xs">
          <option value="">All pairs</option>
          {pairOptions.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </Select>
        <Select aria-label="Session" value={filters.session} onChange={(e) => set('session', e.target.value)} className="h-9 text-xs">
          <option value="">All sessions</option>
          {TRADING_SESSIONS.map((s) => (
            <option key={s} value={s}>
              {SESSION_LABELS[s]}
            </option>
          ))}
          <option value="unassigned">No session</option>
        </Select>
        <Select aria-label="Strategy" value={filters.strategyId} onChange={(e) => set('strategyId', e.target.value)} className="h-9 text-xs">
          <option value="">All strategies</option>
          {strategyList.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          <option value="none">No strategy</option>
        </Select>
        <Select aria-label="Direction" value={filters.direction} onChange={(e) => set('direction', e.target.value)} className="h-9 text-xs">
          <option value="">Buy & sell</option>
          <option value="buy">Buy</option>
          <option value="sell">Sell</option>
        </Select>
        <Select aria-label="Rule adherence" value={filters.adherence} onChange={(e) => set('adherence', e.target.value)} className="h-9 text-xs">
          <option value="">Any adherence</option>
          {RULE_ADHERENCE.map((a) => (
            <option key={a} value={a}>
              {ADHERENCE_LABELS[a]}
            </option>
          ))}
          <option value="unrecorded">Not recorded</option>
        </Select>
        <div className="flex items-center justify-between gap-2">
          <UnitToggle unit={unit} onChange={setUnit} />
          {active > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setFilters(NO_FILTERS)}>
              Clear
            </Button>
          )}
        </div>
      </GlassCard>

      {trades.error && (
        <div className="mb-4">
          <ErrorNotice error={trades.error} onRetry={trades.reload} />
        </div>
      )}

      <StatGrid summary={summary} currency={currency} loading={loading} unavailable={!!trades.error} extended />

      {empty ? (
        <GlassCard className="mt-4">
          <EmptyState icon={BarChart3} title="No closed trades match" action={<Link to="/journal/new" className="text-sm text-accent hover:underline">Record a trade</Link>}>
            Charts and breakdowns are calculated from your closed trades. Widen the date range or clear filters.
          </EmptyState>
        </GlassCard>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartCard icon={LineChart} title="Equity curve" subtitle={unit === 'r' ? 'Cumulative R' : `Cumulative P/L (${currency})`} loading={loading}>
              <EquityCurveChart data={curve} unit={unit} currency={currency} />
            </ChartCard>
            <ChartCard icon={CalendarRange} title="Monthly performance" subtitle="Net result per month" loading={loading}>
              <GroupBarChart data={monthly} unit={unit} currency={currency} labelOf={(k) => labelFor('month', k, strategyList)} />
            </ChartCard>
            <ChartCard icon={PieChart} title="Win/loss distribution" subtitle="Closed trades by realised R" loading={loading}>
              <DistributionChart data={distribution} />
            </ChartCard>
            <ChartCard icon={BarChart3} title="Currency pair performance" subtitle="Net result per pair" loading={loading}>
              <GroupBarChart data={pairs} unit={unit} currency={currency} labelOf={(k) => k} />
            </ChartCard>
            <ChartCard icon={Layers} title="Session performance" loading={loading}>
              <GroupBarChart data={sessions} unit={unit} currency={currency} labelOf={(k) => labelFor('session', k, strategyList)} />
            </ChartCard>
            <ChartCard icon={Layers} title="Strategy performance" loading={loading}>
              <GroupBarChart data={strategiesPerf} unit={unit} currency={currency} labelOf={(k) => labelFor('strategy', k, strategyList)} />
            </ChartCard>
          </div>

          <GlassCard className="mt-4">
            <CardHeader icon={Table2} title="Compare by" subtitle="Closed trades only; open and cancelled trades are excluded" />
            <div role="tablist" aria-label="Breakdown dimension" className="flex gap-1 overflow-x-auto px-5 pb-3">
              {(Object.keys(DIMENSION_LABELS) as Dimension[]).map((d) => (
                <button
                  key={d}
                  role="tab"
                  aria-selected={dim === d}
                  onClick={() => setDim(d)}
                  className={cx('h-8 shrink-0 rounded-full px-3 text-xs font-medium', dim === d ? 'bg-accent/16 text-accent' : 'text-muted hover:text-fg')}
                >
                  {DIMENSION_LABELS[d]}
                </button>
              ))}
            </div>
            <BreakdownTable rows={table} dim={dim} strategies={strategyList} currency={currency} loading={loading} />
          </GlassCard>
        </>
      )}
    </>
  )
}

function ChartCard({ icon, title, subtitle, loading, children }: { icon: typeof LineChart; title: string; subtitle?: string; loading: boolean; children: React.ReactNode }) {
  return (
    <GlassCard>
      <CardHeader icon={icon} title={title} subtitle={subtitle} />
      <div className="h-60 px-2 pb-4 md:h-64">{loading ? <Skeleton className="mx-3 h-full" /> : children}</div>
    </GlassCard>
  )
}

function BreakdownTable({ rows, dim, strategies, currency, loading }: { rows: GroupPerformance[]; dim: Dimension; strategies: StrategyOption[]; currency: string; loading: boolean }) {
  if (loading) return <Skeleton className="mx-5 mb-5 h-32" />
  return (
    <div className="overflow-x-auto px-2 pb-4">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            <th className="px-3 py-2 font-medium">{DIMENSION_LABELS[dim]}</th>
            <th className="px-3 py-2 text-right font-medium">Trades</th>
            <th className="px-3 py-2 text-right font-medium">W / L</th>
            <th className="px-3 py-2 text-right font-medium">Win rate</th>
            <th className="px-3 py-2 text-right font-medium">Net P/L</th>
            <th className="px-3 py-2 text-right font-medium">Net R</th>
            <th className="px-3 py-2 text-right font-medium">Avg R</th>
            <th className="px-3 py-2 text-right font-medium">Profit factor</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.key} className="border-t border-line">
              <td className="px-3 py-2 font-medium text-fg">{labelFor(dim, g.key, strategies)}</td>
              <td className="tabular px-3 py-2 text-right">{g.trades}</td>
              <td className="tabular px-3 py-2 text-right text-muted">
                {g.wins} / {g.losses}
              </td>
              <td className="tabular px-3 py-2 text-right">{formatPercent(g.winRate)}</td>
              <td className={cx('tabular px-3 py-2 text-right', g.pnl > 0 ? 'text-positive' : g.pnl < 0 ? 'text-negative' : '')}>{formatMoney(g.pnl, currency, { sign: true })}</td>
              <td className={cx('tabular px-3 py-2 text-right', g.r > 0 ? 'text-positive' : g.r < 0 ? 'text-negative' : '')}>{formatR(g.r)}</td>
              <td className="tabular px-3 py-2 text-right">{formatR(g.avgR)}</td>
              <td className="tabular px-3 py-2 text-right">{formatRatio(g.profitFactor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
