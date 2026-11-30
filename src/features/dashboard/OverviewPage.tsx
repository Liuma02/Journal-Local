import { Link } from 'react-router-dom'
import { useMemo, useState } from 'react'
import { Activity, BookOpen, CalendarRange, Clock3, Flag, Images, NotebookPen, Target } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Badge, CardHeader, cx, EmptyState, ErrorNotice, GlassCard, Skeleton } from '@/components/ui'
import { DailyBarChart, type Unit } from '@/components/charts/Charts'
import { useAuth } from '@/contexts/AuthContext'
import { useAsync } from '@/hooks/useAsync'
import { dailyPerformance, sessionPerformance, summarise } from '@/features/analytics/metrics'
import { GalleryGrid } from '@/features/gallery/GalleryGrid'
import { fetchGallery } from '@/services/gallery'
import { fetchRecentReflections, fetchRecentTrades, fetchTradesInRange, fetchWeeklyPlan } from '@/services/dashboard'
import { SESSION_LABELS, type TradeSummaryRow, type WeeklyPlan } from '@/types/domain'
import { addDays, formatDateLong, formatDateShort, rangeForPreset, startOfWeek, toISODate } from '@/utils/dates'
import { formatMoney, formatPercent, formatR, toneOf } from '@/utils/format'
import { DateRangeFilter, type RangeSelection } from './DateRangeFilter'
import { StatGrid, UnitToggle } from '@/features/analytics/StatGrid'

const NO_TRADES: TradeSummaryRow[] = []

export function OverviewPage() {
  const { profile } = useAuth()
  const currency = profile?.base_currency ?? 'USD'
  const [selection, setSelection] = useState<RangeSelection>({ preset: 'month', range: rangeForPreset('month') })
  const [unit, setUnit] = useState<Unit>('money')

  const trades = useAsync(() => fetchTradesInRange(selection.range), [selection.range.from, selection.range.to])
  const recent = useAsync(() => fetchRecentTrades(6), [])
  const gallery = useAsync(() => fetchGallery({ limit: 6 }), [])
  const reflections = useAsync(() => fetchRecentReflections(4), [])

  const [{ weekStart, weekEnd }] = useState(() => {
    const start = startOfWeek(new Date())
    return { weekStart: toISODate(start), weekEnd: toISODate(addDays(start, 6)) }
  })
  const plan = useAsync(() => fetchWeeklyPlan(weekStart), [weekStart])
  const weekTrades = useAsync(() => fetchTradesInRange({ from: weekStart, to: weekEnd }), [weekStart])

  const rows = trades.data ?? NO_TRADES
  const summary = useMemo(() => summarise(rows, profile?.starting_balance), [rows, profile?.starting_balance])
  const daily = useMemo(() => dailyPerformance(rows), [rows])
  const sessions = useMemo(() => sessionPerformance(rows), [rows])

  const greeting = profile?.display_name ? `Welcome back, ${profile.display_name}` : 'Overview'

  return (
    <>
      <PageHeader
        title={greeting}
        description={`${formatDateShort(selection.range.from)} – ${formatDateLong(selection.range.to)}`}
        actions={<DateRangeFilter value={selection} onChange={setSelection} />}
      />

      {trades.error && (
        <div className="mb-4">
          <ErrorNotice error={trades.error} onRetry={trades.reload} />
        </div>
      )}

      <StatGrid summary={summary} currency={currency} loading={trades.loading} unavailable={!!trades.error} />

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <GlassCard className="lg:col-span-2">
          <CardHeader
            icon={Images}
            title="Trade gallery"
            subtitle="Your most recent trade and PowerPoint pictures"
            action={<Link to="/screenshots" className="text-xs text-accent hover:underline">View all</Link>}
          />
          <div className="px-5 pb-5">
            {gallery.error ? (
              <ErrorNotice error={gallery.error} onRetry={gallery.reload} />
            ) : gallery.loading ? (
              <Skeleton className="h-56" />
            ) : gallery.data?.length ? (
              <GalleryGrid images={gallery.data} className="grid-cols-2 md:grid-cols-3" />
            ) : (
              <EmptyState icon={Images} title="No pictures yet">
                Open a trade in the Journal and add pictures in its Screenshots section.
              </EmptyState>
            )}
          </div>
        </GlassCard>

        <WeeklyProgress plan={plan.data ?? null} trades={weekTrades.data ?? []} loading={plan.loading || weekTrades.loading} error={plan.error ?? weekTrades.error} currency={currency} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <GlassCard className="lg:col-span-2">
          <CardHeader icon={CalendarRange} title="Daily performance" subtitle={unit === 'r' ? 'Net R per day' : `Net P/L per day (${currency})`} action={<UnitToggle unit={unit} onChange={setUnit} />} />
          <div className="h-56 px-2 pb-4">
            {trades.loading ? (
              <Skeleton className="mx-3 h-full" />
            ) : daily.length ? (
              <DailyBarChart data={daily} unit={unit} currency={currency} />
            ) : (
              <EmptyState icon={CalendarRange} title="No trading days in this range" />
            )}
          </div>
        </GlassCard>

        <GlassCard>
          <CardHeader icon={Clock3} title="By session" subtitle="Closed trades in range" />
          <div className="px-5 pb-5">
            {trades.loading ? (
              <Skeleton className="h-32" />
            ) : sessions.length ? (
              <ul className="divide-y divide-line">
                {sessions.map((s) => (
                  <li key={s.key} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate text-fg">{s.key === 'unassigned' ? 'Unassigned' : SESSION_LABELS[s.key]}</p>
                      <p className="text-xs text-muted">
                        {s.trades} trades · {formatPercent(s.winRate, 0)} win
                      </p>
                    </div>
                    <Amount value={unit === 'r' ? s.r : s.pnl} unit={unit} currency={currency} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={Clock3} title="No session data yet" />
            )}
          </div>
        </GlassCard>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GlassCard>
          <CardHeader icon={Activity} title="Recent activity" subtitle="Latest trades across all dates" />
          <div className="px-5 pb-5">
            {recent.error ? (
              <ErrorNotice error={recent.error} onRetry={recent.reload} />
            ) : recent.loading ? (
              <Skeleton className="h-40" />
            ) : recent.data?.length ? (
              <RecentTrades rows={recent.data} currency={currency} />
            ) : (
              <EmptyState
                icon={BookOpen}
                title="No trades logged yet"
                action={
                  <Link to="/journal/new" className="text-sm text-accent hover:underline">
                    Record a trade
                  </Link>
                }
              >
                Add trades in the Journal, or import your existing PowerPoint journal.
              </EmptyState>
            )}
          </div>
        </GlassCard>

        <GlassCard>
          <CardHeader icon={NotebookPen} title="Recent journal entries" subtitle="Your latest daily reflections" />
          <div className="px-5 pb-5">
            {reflections.error ? (
              <ErrorNotice error={reflections.error} onRetry={reflections.reload} />
            ) : reflections.loading ? (
              <Skeleton className="h-40" />
            ) : reflections.data?.length ? (
              <ul className="space-y-3">
                {reflections.data.map((r) => (
                  <li key={r.id} className="rounded-2xl border border-line bg-surface p-3">
                    <p className="text-xs text-muted">{formatDateLong(r.review_date)}</p>
                    <p className="mt-1 line-clamp-3 text-sm text-fg">{r.reflection}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={NotebookPen} title="No reflections yet">
                Write your end-of-day reflection in the <Link to="/goals" className="text-accent hover:underline">daily plan</Link>.
              </EmptyState>
            )}
          </div>
        </GlassCard>
      </div>
    </>
  )
}


function WeeklyProgress({ plan, trades, loading, error, currency }: { plan: WeeklyPlan | null; trades: TradeSummaryRow[]; loading: boolean; error: Error | null; currency: string }) {
  const week = summarise(trades)
  return (
    <GlassCard>
      <CardHeader icon={Flag} title="This week" subtitle="Progress against your weekly plan" />
      <div className="space-y-4 px-5 pb-5">
        {error ? (
          <ErrorNotice error={error} />
        ) : loading ? (
          <Skeleton className="h-40" />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <MiniStat label="Net R" value={formatR(week.totalR)} tone={toneOf(week.totalR)} />
              <MiniStat label="Net P/L" value={formatMoney(week.netPnl, currency, { sign: true })} tone={toneOf(week.netPnl)} />
              <MiniStat label="Trades" value={String(week.totalTrades)} />
              <MiniStat label="Win rate" value={formatPercent(week.winRate, 0)} />
            </div>
            {plan ? (
              <div className="space-y-3">
                {plan.target_r != null && <Progress label="R target" current={week.totalR} target={plan.target_r} display={`${formatR(week.totalR)} / ${formatR(plan.target_r, { sign: false })}`} />}
                {plan.target_amount != null && (
                  <Progress label="Profit target" current={week.netPnl} target={plan.target_amount} display={`${formatMoney(week.netPnl, currency)} / ${formatMoney(plan.target_amount, currency)}`} />
                )}
                {plan.max_weekly_loss != null && week.netPnl < 0 && (
                  <Progress label="Weekly loss limit used" current={-week.netPnl} target={plan.max_weekly_loss} danger display={`${formatMoney(-week.netPnl, currency)} / ${formatMoney(plan.max_weekly_loss, currency)}`} />
                )}
                {plan.objective && <p className="rounded-2xl border border-line bg-surface p-3 text-xs text-muted">{plan.objective}</p>}
              </div>
            ) : (
              <EmptyState icon={Target} title="No plan for this week">
                <Link to="/goals" className="text-accent hover:underline">Set this week's targets</Link> to track progress here.
              </EmptyState>
            )}
          </>
        )}
      </div>
    </GlassCard>
  )
}

function Progress({ label, current, target, display, danger }: { label: string; current: number; target: number; display: string; danger?: boolean }) {
  const pct = target > 0 ? Math.max(0, Math.min(1, current / target)) : 0
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-xs">
        <span className="text-muted">{label}</span>
        <span className="tabular text-fg">{display}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-strong" role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className={cx('h-full rounded-full transition-all', danger ? 'bg-negative' : 'bg-accent')} style={{ width: `${pct * 100}%` }} />
      </div>
    </div>
  )
}

function MiniStat({ label, value, tone = 'neutral' }: { label: string; value: string; tone?: 'positive' | 'negative' | 'neutral' }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-3 py-2.5">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={cx('tabular text-base font-semibold', tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-negative' : 'text-fg')}>{value}</p>
    </div>
  )
}


function Amount({ value, unit, currency }: { value: number; unit: Unit; currency: string }) {
  const tone = toneOf(value)
  return (
    <span className={cx('tabular shrink-0 text-sm font-medium', tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-negative' : 'text-muted')}>
      {unit === 'r' ? formatR(value) : formatMoney(value, currency, { sign: true })}
    </span>
  )
}

function RecentTrades({ rows, currency }: { rows: TradeSummaryRow[]; currency: string }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((t) => (
        <li key={t.id}>
          <Link to={`/journal/${t.id}`} className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 hover:bg-surface">
          <div className="flex min-w-0 items-center gap-3">
            <Badge tone={t.direction === 'buy' ? 'positive' : 'negative'}>{t.direction.toUpperCase()}</Badge>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-fg">{t.pair}</p>
              <p className="text-xs text-muted">
                {formatDateShort(t.trade_date)}
                {t.session ? ` · ${SESSION_LABELS[t.session]}` : ''}
              </p>
            </div>
          </div>
          <div className="text-right">
            {t.outcome === 'open' || t.outcome === 'cancelled' ? (
              <Badge>{t.outcome}</Badge>
            ) : (
              <>
                <p className={cx('tabular text-sm font-medium', toneOf(t.pnl) === 'positive' ? 'text-positive' : toneOf(t.pnl) === 'negative' ? 'text-negative' : 'text-muted')}>
                  {formatMoney(t.pnl, currency, { sign: true })}
                </p>
                <p className="tabular text-xs text-subtle">{formatR(t.result_r)}</p>
              </>
            )}
          </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}
