import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, ImageIcon, NotebookPen, Plus, Save, StickyNote } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Badge, Button, CardHeader, cx, EmptyState, ErrorNotice, friendlyError, GlassCard, Input, Skeleton, Textarea } from '@/components/ui'
import { Lightbox, type LightboxItem } from '@/components/media/Lightbox'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { fetchTradesInRange } from '@/services/dashboard'
import { getDayDetail } from '@/services/calendar'
import { getDailyPlan, listCalendarNotes, saveCalendarNote } from '@/services/planning'
import { DirectionBadge, OutcomeBadge } from '@/features/journal/badges'
import { ADHERENCE_LABELS, SESSION_LABELS, type CalendarDayNote, type TradeSummaryRow } from '@/types/domain'
import { formatDateLong, parseISODate, toISODate } from '@/utils/dates'
import { formatMoney, formatR, toneOf } from '@/utils/format'
import { aggregateDays, monthGrid, shiftDate, totalsFor, viewRange, weekDates, type CalendarView, type DayStats } from './calendarModel'

const VIEWS: { id: CalendarView; label: string }[] = [
  { id: 'month', label: 'Month' },
  { id: 'week', label: 'Week' },
  { id: 'day', label: 'Day' },
]
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const NO_ROWS: TradeSummaryRow[] = []

export function CalendarPage() {
  const { profile } = useAuth()
  const currency = profile?.base_currency ?? 'USD'
  const [params, setParams] = useSearchParams()
  const [today] = useState(() => toISODate(new Date()))
  const view = (VIEWS.some((v) => v.id === params.get('view')) ? params.get('view') : 'month') as CalendarView
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : today
  const go = (next: { view?: CalendarView; date?: string }) => setParams({ view: next.view ?? view, date: next.date ?? date })

  const range = viewRange(view, date)
  const trades = useAsync(() => fetchTradesInRange(range), [range.from, range.to])
  const notes = useAsync(() => listCalendarNotes(range), [range.from, range.to])
  const rows = trades.data ?? NO_ROWS
  const days = useMemo(() => aggregateDays(rows), [rows])
  const noteByDate = useMemo(() => new Map((notes.data ?? []).map((n) => [n.calendar_date, n])), [notes.data])

  const d = parseISODate(date)
  const title =
    view === 'month'
      ? d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      : view === 'week'
        ? `Week of ${formatDateLong(weekDates(date)[0])}`
        : formatDateLong(date)

  // Totals for the period itself (a month view also shows days from neighbouring months).
  const inPeriod = rows.filter((t) => (view === 'month' ? t.trade_date.slice(0, 7) === date.slice(0, 7) : true))
  const totals = totalsFor([...aggregateDays(inPeriod).values()], inPeriod.map((t) => t.rule_adherence))

  return (
    <>
      <PageHeader
        title="Calendar"
        description="Your trading days at a glance. Pick a date to see its trades, screenshots and notes."
        actions={
          <div role="tablist" aria-label="Calendar view" className="glass flex rounded-full p-1">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                role="tab"
                aria-selected={view === v.id}
                onClick={() => go({ view: v.id })}
                className={cx('h-8 rounded-full px-4 text-xs font-medium transition-colors', view === v.id ? 'bg-accent/16 text-accent' : 'text-muted hover:text-fg')}
              >
                {v.label}
              </button>
            ))}
          </div>
        }
      />

      <GlassCard className="mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" aria-label={`Previous ${view}`} onClick={() => go({ date: shiftDate(view, date, -1) })}>
            <ChevronLeft className="size-4" />
          </Button>
          <h2 className="min-w-0 px-1 text-sm font-semibold text-fg md:text-base">{title}</h2>
          <Button size="sm" variant="ghost" aria-label={`Next ${view}`} onClick={() => go({ date: shiftDate(view, date, 1) })}>
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => go({ date: today })}>
            Today
          </Button>
          <Input type="date" aria-label="Go to date" className="h-8 w-40 text-xs" value={date} onChange={(e) => e.target.value && go({ date: e.target.value })} />
        </div>
      </GlassCard>

      {trades.error && (
        <div className="mb-4">
          <ErrorNotice error={trades.error} onRetry={trades.reload} />
        </div>
      )}

      <PeriodSummary totals={totals} currency={currency} loading={trades.loading} />

      {view === 'month' && (
        <MonthView date={date} today={today} days={days} notes={noteByDate} currency={currency} loading={trades.loading} onPick={(x) => go({ view: 'day', date: x })} />
      )}
      {view === 'week' && <WeekView date={date} today={today} days={days} rows={rows} currency={currency} loading={trades.loading} onPick={(x) => go({ view: 'day', date: x })} />}
      {view === 'day' && <DayView key={date} date={date} note={noteByDate.get(date) ?? null} onNoteSaved={notes.reload} currency={currency} />}
    </>
  )
}

function PeriodSummary({ totals, currency, loading }: { totals: ReturnType<typeof totalsFor>; currency: string; loading: boolean }) {
  const items = [
    { label: 'Trades', value: String(totals.trades) },
    { label: 'Trading days', value: `${totals.tradingDays} (${totals.greenDays} green · ${totals.redDays} red)` },
    { label: 'Net P/L', value: formatMoney(totals.pnl, currency, { sign: true }), tone: toneOf(totals.pnl) },
    { label: 'Net R', value: formatR(totals.r), tone: toneOf(totals.r) },
    { label: 'Rule adherence', value: totals.adherence == null ? '—' : `${totals.adherence}%` },
  ]
  return (
    <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-5">
      {items.map((i) => (
        <GlassCard key={i.label} className="px-4 py-3">
          <p className="text-[11px] text-muted">{i.label}</p>
          {loading ? (
            <Skeleton className="mt-1.5 h-5 w-16" />
          ) : (
            <p className={cx('mt-0.5 text-sm font-semibold', i.tone === 'positive' ? 'text-positive' : i.tone === 'negative' ? 'text-negative' : 'text-fg')}>{i.value}</p>
          )}
        </GlassCard>
      ))}
    </div>
  )
}

function dayTone(s?: DayStats) {
  if (!s || s.result == null) return ''
  return s.result === 'win' ? 'bg-positive/10 border-positive/30' : s.result === 'loss' ? 'bg-negative/10 border-negative/30' : 'bg-surface-strong border-line-strong'
}

function MonthView({
  date,
  today,
  days,
  notes,
  currency,
  loading,
  onPick,
}: {
  date: string
  today: string
  days: Map<string, DayStats>
  notes: Map<string, CalendarDayNote>
  currency: string
  loading: boolean
  onPick(d: string): void
}) {
  const d = parseISODate(date)
  const grid = monthGrid(d.getFullYear(), d.getMonth())
  return (
    <GlassCard className="p-2 md:p-3">
      <div className="grid grid-cols-7 gap-1 px-1 pb-1.5 text-center text-[11px] font-medium text-subtle">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {grid.flat().map((cell) => {
          const s = days.get(cell.date)
          const note = notes.get(cell.date)
          const label = `${formatDateLong(cell.date)}${s ? `: ${s.trades} trade${s.trades === 1 ? '' : 's'}, ${formatMoney(s.pnl, currency, { sign: true })}` : ''}`
          return (
            <button
              key={cell.date}
              onClick={() => onPick(cell.date)}
              aria-label={label}
              className={cx(
                'flex min-h-16 flex-col items-stretch rounded-xl border border-transparent p-1.5 text-left transition-colors hover:border-accent/40 md:min-h-24 md:p-2',
                !cell.inMonth && 'opacity-40',
                dayTone(s),
                note && !note.is_trading_day && 'bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,var(--tj-surface)_6px,var(--tj-surface)_12px)]',
              )}
            >
              <span className={cx('flex items-center justify-between text-[11px]', cell.date === today ? 'font-semibold text-accent' : 'text-muted')}>
                {Number(cell.date.slice(8))}
                {note?.note && <StickyNote className="size-3 text-subtle" aria-label="Has a note" />}
              </span>
              {loading ? null : s ? (
                <span className="mt-auto space-y-0.5">
                  <span className={cx('block truncate text-[11px] font-semibold md:text-xs', s.result === 'win' ? 'text-positive' : s.result === 'loss' ? 'text-negative' : 'text-fg')}>
                    {s.result == null ? (
                      <>
                        <span className="md:hidden">open</span>
                        <span className="hidden md:inline">{s.open} open</span>
                      </>
                    ) : (
                      <>
                        <span className="md:hidden">{`${s.r > 0 ? "+" : ""}${Number(s.r.toFixed(1))}R`}</span>
                        <span className="hidden md:inline">{formatMoney(s.pnl, currency, { sign: true })}</span>
                      </>
                    )}
                  </span>
                  <span className="hidden text-[10px] text-muted md:block">
                    {s.trades} trade{s.trades === 1 ? '' : 's'} · {s.wins}W {s.losses}L
                  </span>
                  {s.adherence != null && <span className="hidden text-[10px] text-subtle md:block">Rules {s.adherence}%</span>}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
    </GlassCard>
  )
}

function WeekView({
  date,
  today,
  days,
  rows,
  currency,
  loading,
  onPick,
}: {
  date: string
  today: string
  days: Map<string, DayStats>
  rows: TradeSummaryRow[]
  currency: string
  loading: boolean
  onPick(d: string): void
}) {
  return (
    <div className="grid grid-cols-1 gap-2 md:grid-cols-7">
      {weekDates(date).map((day) => {
        const s = days.get(day)
        const list = rows.filter((t) => t.trade_date === day)
        return (
          <GlassCard key={day} className={cx('flex flex-col border p-3', dayTone(s))}>
            <button onClick={() => onPick(day)} className="text-left">
              <p className={cx('text-xs', day === today ? 'font-semibold text-accent' : 'text-muted')}>
                {parseISODate(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
              </p>
              {loading ? (
                <Skeleton className="mt-2 h-5 w-20" />
              ) : s ? (
                <>
                  <p className={cx('mt-1 text-sm font-semibold', s.result === 'win' ? 'text-positive' : s.result === 'loss' ? 'text-negative' : 'text-fg')}>
                    {formatMoney(s.pnl, currency, { sign: true })}
                  </p>
                  <p className="text-[11px] text-muted">
                    {formatR(s.r)} · {s.trades} trade{s.trades === 1 ? '' : 's'}
                    {s.adherence != null && ` · rules ${s.adherence}%`}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-subtle">No trades</p>
              )}
            </button>
            <ul className="mt-2 space-y-1">
              {list.map((t) => (
                <li key={t.id}>
                  <Link to={`/journal/${t.id}`} className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-xs hover:bg-surface">
                    <span className="truncate font-medium text-fg">
                      {t.pair} <span className="text-muted">{t.direction}</span>
                    </span>
                    <span className={cx('shrink-0', t.result_r == null ? 'text-subtle' : t.result_r >= 0 ? 'text-positive' : 'text-negative')}>{t.result_r == null ? t.outcome : formatR(t.result_r)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </GlassCard>
        )
      })}
    </div>
  )
}

function DayView({ date, note, onNoteSaved, currency }: { date: string; note: CalendarDayNote | null; onNoteSaved(): void; currency: string }) {
  const detail = useAsync(() => getDayDetail(date), [date])
  const plan = useAsync(() => getDailyPlan(date), [date])
  const [lightbox, setLightbox] = useState<{ items: LightboxItem[]; index: number } | null>(null)
  const trades = detail.data?.trades ?? []

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        {detail.error && <ErrorNotice error={detail.error} onRetry={detail.reload} />}
        {detail.loading ? (
          <Skeleton className="h-48 rounded-3xl" />
        ) : trades.length === 0 ? (
          <GlassCard>
            <EmptyState icon={CalendarDays} title="No trades on this day" action={<Link to="/journal/new" className="text-sm text-accent hover:underline">Record a trade</Link>} />
          </GlassCard>
        ) : (
          trades.map((t) => {
            const imgs = detail.data?.images[t.id] ?? []
            const nts = detail.data?.notes[t.id] ?? []
            return (
              <GlassCard key={t.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link to={`/journal/${t.id}`} className="flex items-center gap-2 text-sm font-semibold text-fg hover:text-accent">
                    {t.pair} <DirectionBadge direction={t.direction} /> <OutcomeBadge outcome={t.outcome} />
                  </Link>
                  <span className="text-xs text-muted">
                    {t.entry_time?.slice(0, 5) ?? 'No time'}
                    {t.session && ` · ${SESSION_LABELS[t.session]}`}
                    {t.rule_adherence && ` · ${ADHERENCE_LABELS[t.rule_adherence]}`}
                  </span>
                </div>
                <div className="mt-2 flex gap-4 text-sm">
                  <span className={cx('font-semibold', toneOf(t.pnl) === 'positive' ? 'text-positive' : toneOf(t.pnl) === 'negative' ? 'text-negative' : 'text-fg')}>{formatMoney(t.pnl, currency, { sign: true })}</span>
                  <span className="text-muted">{formatR(t.result_r)}</span>
                </div>
                {t.analysis && <p className="mt-2 line-clamp-3 text-sm whitespace-pre-line text-muted">{t.analysis}</p>}
                {imgs.length > 0 && (
                  <div className="mt-3 flex gap-2 overflow-x-auto">
                    {imgs.map((img, i) => (
                      <button
                        key={img.id}
                        aria-label={`Open screenshot ${i + 1} of ${t.pair}`}
                        className="h-20 w-32 shrink-0 overflow-hidden rounded-xl border border-line bg-surface"
                        onClick={() => setLightbox({ items: imgs.map((x) => ({ url: x.url, caption: x.caption, label: x.stage })), index: i })}
                      >
                        {img.url ? <img src={img.url} alt={img.caption ?? ''} loading="lazy" className="size-full object-cover" /> : <ImageIcon className="m-auto size-5 text-subtle" />}
                      </button>
                    ))}
                  </div>
                )}
                {nts.length > 0 && (
                  <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
                    {nts.map((n) => (
                      <li key={n.id} className="text-xs text-muted">
                        <span className="text-subtle">{new Date(n.created_at).toLocaleString()} · </span>
                        {n.body}
                      </li>
                    ))}
                  </ul>
                )}
              </GlassCard>
            )
          })
        )}
      </div>

      <div className="space-y-4">
        <GlassCard>
          <CardHeader icon={NotebookPen} title="Daily plan" subtitle="Objectives and reflection" action={<Link to={`/goals?week=${date}&day=${date}`} className="text-xs text-accent hover:underline">Open in Goals</Link>} />
          <div className="space-y-3 px-5 pb-5 text-sm">
            {plan.loading ? (
              <Skeleton className="h-16" />
            ) : plan.data ? (
              <>
                <PlanLine label="Objectives" text={plan.data.objectives} />
                {plan.data.checklist.length > 0 && (
                  <p className="text-xs text-muted">
                    Checklist: {plan.data.checklist.filter((c) => c.done).length}/{plan.data.checklist.length} done
                  </p>
                )}
                <PlanLine label="Reflection" text={plan.data.reflection} />
              </>
            ) : (
              <Link to={`/goals?week=${date}&day=${date}`} className="inline-flex items-center gap-1.5 text-xs text-accent hover:underline">
                <Plus className="size-3.5" /> Plan this day
              </Link>
            )}
          </div>
        </GlassCard>
        <DayNoteCard key={note?.id ?? 'new'} date={date} note={note} onSaved={onNoteSaved} />
      </div>

      {lightbox && <Lightbox items={lightbox.items} index={lightbox.index} onIndex={(i) => setLightbox({ ...lightbox, index: i })} onClose={() => setLightbox(null)} />}
    </div>
  )
}

function PlanLine({ label, text }: { label: string; text: string | null }) {
  return (
    <div>
      <p className="text-[11px] font-medium text-subtle">{label}</p>
      <p className="whitespace-pre-line text-muted">{text || '—'}</p>
    </div>
  )
}

function DayNoteCard({ date, note, onSaved }: { date: string; note: CalendarDayNote | null; onSaved(): void }) {
  const toast = useToast()
  const [text, setText] = useState(note?.note ?? '')
  const [tradingDay, setTradingDay] = useState(note?.is_trading_day ?? true)
  const [saving, setSaving] = useState(false)
  const dirty = text !== (note?.note ?? '') || tradingDay !== (note?.is_trading_day ?? true)

  async function save() {
    setSaving(true)
    try {
      await saveCalendarNote({ calendar_date: date, note: text.trim() || null, is_trading_day: tradingDay, rule_adherence_score: note?.rule_adherence_score ?? null })
      toast.success('Day note saved.')
      onSaved()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <GlassCard>
      <CardHeader icon={StickyNote} title="Day note" subtitle="News, holidays, market conditions" />
      <div className="space-y-3 px-5 pb-5">
        <Textarea aria-label="Day note" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. NFP day, stayed out until after the release" />
        <label className="flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" className="accent-[var(--tj-accent)]" checked={!tradingDay} onChange={(e) => setTradingDay(!e.target.checked)} />
          Not a trading day (holiday, rest day)
        </label>
        <div className="flex items-center justify-between">
          {!tradingDay ? <Badge>Rest day</Badge> : <span />}
          <Button size="sm" icon={Save} onClick={save} loading={saving} disabled={!dirty}>
            Save note
          </Button>
        </div>
      </div>
    </GlassCard>
  )
}
