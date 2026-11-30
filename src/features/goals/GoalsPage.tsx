import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckSquare, ChevronLeft, ChevronRight, ClipboardCheck, Copy, Flag, History, ListChecks, Plus, Save, Target, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Badge, Button, CardHeader, cx, EmptyState, ErrorNotice, Field, friendlyError, GlassCard, Input, Select, Skeleton, Textarea } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { getDailyPlan, getWeeklyPlan, listWeeklyPlans, saveDailyPlan, saveWeeklyPlan } from '@/services/planning'
import { DEFAULT_FILTERS, listTrades } from '@/services/trades'
import { SESSION_LABELS, TRADING_SESSIONS, type ChecklistItem, type DailyPlan, type Trade, type TradingSession, type WeeklyPlanRecord } from '@/types/domain'
import { addDays, formatDateLong, formatDateShort, parseISODate, startOfWeek, toISODate } from '@/utils/dates'
import { formatMoney, formatR } from '@/utils/format'
import { linesToList, weeklyProgress, type GoalProgress } from './goalsModel'

const NO_TRADES: Trade[] = []

export function GoalsPage() {
  const [params, setParams] = useSearchParams()
  const [today] = useState(() => toISODate(new Date()))
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(params.get('week') ?? '') ? params.get('week')! : today
  const weekStart = toISODate(startOfWeek(parseISODate(anchor)))
  const weekEnd = toISODate(addDays(parseISODate(weekStart), 6))
  const dayParam = params.get('day')
  const day = dayParam && dayParam >= weekStart && dayParam <= weekEnd ? dayParam : today >= weekStart && today <= weekEnd ? today : weekStart

  const plan = useAsync(() => getWeeklyPlan(weekStart), [weekStart])
  const trades = useAsync(() => listTrades({ ...DEFAULT_FILTERS, from: weekStart, to: weekEnd, sort: 'date_asc' }, 0, 500), [weekStart])
  const history = useAsync(() => listWeeklyPlans(60), [])
  const weekTrades = trades.data?.rows ?? NO_TRADES

  const setWeek = (ws: string, d?: string) => setParams(d ? { week: ws, day: d } : { week: ws })
  const isPast = weekEnd < today

  return (
    <>
      <PageHeader title="Goals & planning" description="Set this week's targets, plan each day, and review the week when it's done." />

      <GlassCard className="mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" aria-label="Previous week" onClick={() => setWeek(toISODate(addDays(parseISODate(weekStart), -7)))}>
            <ChevronLeft className="size-4" />
          </Button>
          <h2 className="px-1 text-sm font-semibold text-fg md:text-base">
            {formatDateShort(weekStart)} – {formatDateLong(weekEnd)}
          </h2>
          <Button size="sm" variant="ghost" aria-label="Next week" onClick={() => setWeek(toISODate(addDays(parseISODate(weekStart), 7)))}>
            <ChevronRight className="size-4" />
          </Button>
          {isPast && <Badge>Past week</Badge>}
          {plan.data?.reviewed_at && <Badge tone="positive">Reviewed</Badge>}
        </div>
        <Button size="sm" variant="secondary" onClick={() => setWeek(toISODate(startOfWeek(new Date())))}>
          This week
        </Button>
      </GlassCard>

      {(plan.error || trades.error) && (
        <div className="mb-4">
          <ErrorNotice error={(plan.error ?? trades.error)!} onRetry={() => (plan.reload(), trades.reload())} />
        </div>
      )}

      {plan.loading ? (
        <Skeleton className="h-96 rounded-3xl" />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-3">
            <TargetsCard
              key={`targets-${weekStart}-${plan.data?.updated_at ?? 'new'}`}
              weekStart={weekStart}
              plan={plan.data ?? null}
              previous={(history.data ?? []).find((p) => p.week_start < weekStart) ?? null}
              onSaved={() => (plan.reload(), history.reload())}
            />
            <DailyPlanCard key={`day-${day}`} weekStart={weekStart} day={day} onDay={(d) => setWeek(weekStart, d)} />
            <ReviewCard key={`review-${weekStart}-${plan.data?.updated_at ?? 'new'}`} weekStart={weekStart} plan={plan.data ?? null} trades={weekTrades} onSaved={() => (plan.reload(), history.reload())} />
          </div>
          <div className="space-y-4 lg:col-span-2">
            <ProgressCard plan={plan.data ?? null} trades={weekTrades} loading={trades.loading} />
            <HistoryCard plans={history.data ?? []} loading={history.loading} current={weekStart} onPick={(ws) => setWeek(ws)} />
          </div>
        </div>
      )}
    </>
  )
}

/* ---------- Weekly targets ---------- */

interface TargetForm {
  target_r: string
  target_amount: string
  max_weekly_loss: string
  max_daily_loss: string
  max_trades_per_day: string
  risk_per_trade: string
  target_win_rate: string
  sessions: TradingSession[]
  focus_pairs: string
  objective: string
  behavioural_goals: string
}

const str = (n: number | null | undefined) => (n == null ? '' : String(n))

function formFromPlan(p: WeeklyPlanRecord | null): TargetForm {
  return {
    target_r: str(p?.target_r),
    target_amount: str(p?.target_amount),
    max_weekly_loss: str(p?.max_weekly_loss),
    max_daily_loss: str(p?.max_daily_loss),
    max_trades_per_day: str(p?.max_trades_per_day),
    risk_per_trade: str(p?.risk_per_trade),
    target_win_rate: str(p?.target_win_rate),
    sessions: p?.sessions ?? [],
    focus_pairs: (p?.focus_pairs ?? []).join(', '),
    objective: p?.objective ?? '',
    behavioural_goals: p?.behavioural_goals ?? '',
  }
}

/** Parses the numeric targets; returns field errors for anything outside the database's limits. */
function validateTargets(f: TargetForm) {
  const errors: Partial<Record<keyof TargetForm, string>> = {}
  const parse = (k: keyof TargetForm, opts: { min?: number; max?: number; int?: boolean; label: string }) => {
    const raw = String(f[k]).trim().replace(',', '.')
    if (!raw) return null
    const n = Number(raw)
    if (!Number.isFinite(n)) errors[k] = `Enter a number for ${opts.label}.`
    else if (opts.int && !Number.isInteger(n)) errors[k] = 'Enter a whole number.'
    else if (opts.min != null && n < opts.min) errors[k] = opts.min === 0 ? 'Cannot be negative.' : `Must be at least ${opts.min}.`
    else if (opts.max != null && n > opts.max) errors[k] = `Must be at most ${opts.max}.`
    else return n
    return null
  }
  const values = {
    target_r: parse('target_r', { label: 'the R target', min: -999999, max: 999999 }),
    target_amount: parse('target_amount', { label: 'the money target', min: -1e13, max: 1e13 }),
    max_weekly_loss: parse('max_weekly_loss', { label: 'the weekly loss limit', min: 0, max: 1e13 }),
    max_daily_loss: parse('max_daily_loss', { label: 'the daily loss limit', min: 0, max: 1e13 }),
    max_trades_per_day: parse('max_trades_per_day', { label: 'trades per day', min: 1, max: 1000, int: true }),
    risk_per_trade: parse('risk_per_trade', { label: 'risk per trade', min: 0, max: 100 }),
    target_win_rate: parse('target_win_rate', { label: 'the win rate', min: 0, max: 100 }),
  }
  return { values, errors }
}

function TargetsCard({ weekStart, plan, previous, onSaved }: { weekStart: string; plan: WeeklyPlanRecord | null; previous: WeeklyPlanRecord | null; onSaved(): void }) {
  const toast = useToast()
  const { profile } = useAuth()
  const currency = profile?.base_currency ?? 'USD'
  const [f, setF] = useState<TargetForm>(() => formFromPlan(plan))
  const [errors, setErrors] = useState<Partial<Record<keyof TargetForm, string>>>({})
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof TargetForm>(k: K, v: TargetForm[K]) => setF((x) => ({ ...x, [k]: v }))

  async function save() {
    const { values, errors: errs } = validateTargets(f)
    setErrors(errs)
    if (Object.keys(errs).length) return toast.error('Please fix the highlighted targets.')
    setSaving(true)
    try {
      await saveWeeklyPlan({
        week_start: weekStart,
        ...values,
        sessions: f.sessions,
        focus_pairs: linesToList(f.focus_pairs.toUpperCase()).map((p) => p.replace(/[^A-Z0-9]/g, '')).filter(Boolean),
        objective: f.objective.trim() || null,
        behavioural_goals: f.behavioural_goals.trim() || null,
      })
      toast.success('Weekly targets saved.')
      onSaved()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setSaving(false)
    }
  }

  const num = (k: keyof TargetForm, label: string, hint?: string) => (
    <Field label={label} htmlFor={`g-${k}`} error={errors[k]} hint={hint}>
      <Input id={`g-${k}`} inputMode="decimal" value={f[k] as string} onChange={(e) => set(k, e.target.value as never)} />
    </Field>
  )

  return (
    <GlassCard>
      <CardHeader
        icon={Target}
        title="Weekly targets"
        subtitle={plan ? 'Saved for this week only' : 'No plan for this week yet'}
        action={
          !plan && previous ? (
            <Button size="sm" variant="ghost" icon={Copy} onClick={() => setF({ ...formFromPlan(previous), objective: '', behavioural_goals: previous.behavioural_goals ?? '' })}>
              Copy week of {formatDateShort(previous.week_start)}
            </Button>
          ) : null
        }
      />
      <div className="grid grid-cols-2 gap-3 px-5 md:grid-cols-3">
        {num('target_r', 'Profit target (R)')}
        {num('target_amount', `Profit target (${currency})`)}
        {num('max_weekly_loss', `Max weekly loss (${currency})`)}
        {num('max_daily_loss', `Max daily loss (${currency})`)}
        {num('max_trades_per_day', 'Max trades per day')}
        {num('risk_per_trade', 'Risk per trade (%)')}
        {num('target_win_rate', 'Target win rate (%)')}
        <div className="col-span-2">
          <Field label="Pairs to focus on" htmlFor="g-pairs" hint="Comma-separated, e.g. EURUSD, GBPUSD">
            <Input id="g-pairs" value={f.focus_pairs} onChange={(e) => set('focus_pairs', e.target.value)} />
          </Field>
        </div>
      </div>
      <fieldset className="px-5 pt-3">
        <legend className="mb-1.5 text-xs font-medium text-muted">Trading sessions</legend>
        <div className="flex flex-wrap gap-1.5">
          {TRADING_SESSIONS.map((s) => {
            const on = f.sessions.includes(s)
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => set('sessions', on ? f.sessions.filter((x) => x !== s) : [...f.sessions, s])}
                className={cx('rounded-full border px-3 py-1 text-xs transition-colors', on ? 'border-accent/40 bg-accent/14 text-accent' : 'border-line text-muted hover:text-fg')}
              >
                {SESSION_LABELS[s]}
              </button>
            )
          })}
        </div>
      </fieldset>
      <div className="grid grid-cols-1 gap-3 px-5 pt-3 md:grid-cols-2">
        <Field label="Weekly objective" htmlFor="g-objective">
          <Textarea id="g-objective" value={f.objective} onChange={(e) => set('objective', e.target.value)} placeholder="What does a good week look like?" />
        </Field>
        <Field label="Behavioural goals" htmlFor="g-behaviour">
          <Textarea id="g-behaviour" value={f.behavioural_goals} onChange={(e) => set('behavioural_goals', e.target.value)} placeholder="e.g. No trades in the first 15 minutes; stop after 2 losses" />
        </Field>
      </div>
      <div className="flex justify-end px-5 py-4">
        <Button icon={Save} onClick={save} loading={saving}>
          Save targets
        </Button>
      </div>
    </GlassCard>
  )
}

/* ---------- Progress ---------- */

function formatGoal(g: GoalProgress, v: number | null, currency: string) {
  if (v == null) return '—'
  if (g.unit === 'r') return formatR(v)
  if (g.unit === 'money') return formatMoney(v, currency)
  if (g.unit === 'percent') return `${Math.round(v * 10) / 10}%`
  return String(v)
}

const STATUS: Record<GoalProgress['status'], { label: string; tone: 'positive' | 'negative' | 'neutral' | 'accent' }> = {
  met: { label: 'Met', tone: 'positive' },
  on_track: { label: 'In progress', tone: 'accent' },
  behind: { label: 'Behind', tone: 'neutral' },
  breached: { label: 'Breached', tone: 'negative' },
  within: { label: 'Within limit', tone: 'positive' },
  no_data: { label: 'No trades yet', tone: 'neutral' },
}

function ProgressCard({ plan, trades, loading }: { plan: WeeklyPlanRecord | null; trades: Trade[]; loading: boolean }) {
  const { profile } = useAuth()
  const currency = profile?.base_currency ?? 'USD'
  const goals = useMemo(() => (plan ? weeklyProgress(plan, trades) : []), [plan, trades])
  return (
    <GlassCard>
      <CardHeader icon={Flag} title="Progress against targets" subtitle={`${trades.length} trade${trades.length === 1 ? '' : 's'} this week`} />
      <div className="space-y-4 px-5 pb-5">
        {loading ? (
          <Skeleton className="h-32" />
        ) : !goals.length ? (
          <EmptyState icon={Target} title={plan ? 'No measurable targets set' : 'No targets yet'}>
            Save targets for this week and your progress is worked out from the trades you record.
          </EmptyState>
        ) : (
          goals.map((g) => (
            <div key={g.id}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="text-fg">{g.label}</span>
                <Badge tone={STATUS[g.status].tone}>{STATUS[g.status].label}</Badge>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-strong" role="progressbar" aria-label={g.label} aria-valuenow={Math.round(g.ratio * 100)} aria-valuemin={0} aria-valuemax={100}>
                <div
                  className={cx('h-full rounded-full', g.status === 'breached' ? 'bg-negative' : g.kind === 'limit' ? (g.ratio > 0.8 ? 'bg-warning' : 'bg-positive') : 'bg-accent')}
                  style={{ width: `${Math.round(g.ratio * 100)}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-muted">
                {formatGoal(g, g.actual, currency)} {g.kind === 'limit' ? 'of' : 'toward'} {formatGoal(g, g.target, currency)}
                {g.detail && ` · ${g.detail}`}
              </p>
            </div>
          ))
        )}
      </div>
    </GlassCard>
  )
}

/* ---------- Daily planning ---------- */

function DailyPlanCard({ weekStart, day, onDay }: { weekStart: string; day: string; onDay(d: string): void }) {
  const data = useAsync(() => getDailyPlan(day), [day])
  const days = Array.from({ length: 7 }, (_, i) => toISODate(addDays(parseISODate(weekStart), i)))
  return (
    <GlassCard>
      <CardHeader icon={ClipboardCheck} title="Daily plan" subtitle={formatDateLong(day)} action={<Link to={`/calendar?view=day&date=${day}`} className="text-xs text-accent hover:underline">Day in calendar</Link>} />
      <div role="tablist" aria-label="Day of week" className="flex gap-1 overflow-x-auto px-5 pb-3">
        {days.map((d) => (
          <button
            key={d}
            role="tab"
            aria-selected={d === day}
            onClick={() => onDay(d)}
            className={cx('h-8 shrink-0 rounded-full px-3 text-xs font-medium', d === day ? 'bg-accent/16 text-accent' : 'text-muted hover:text-fg')}
          >
            {parseISODate(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}
          </button>
        ))}
      </div>
      {data.error ? (
        <div className="px-5 pb-5">
          <ErrorNotice error={data.error} onRetry={data.reload} />
        </div>
      ) : data.loading ? (
        <Skeleton className="mx-5 mb-5 h-40" />
      ) : (
        <DailyPlanForm key={data.data?.updated_at ?? 'new'} day={day} plan={data.data ?? null} onSaved={data.reload} />
      )}
    </GlassCard>
  )
}

const DEFAULT_CHECKLIST = ['Checked the economic calendar', 'Marked key levels on the higher timeframes', 'Defined risk for the day', 'Only A+ setups from my strategy']

function DailyPlanForm({ day, plan, onSaved }: { day: string; plan: DailyPlan | null; onSaved(): void }) {
  const toast = useToast()
  const [objectives, setObjectives] = useState(plan?.objectives ?? '')
  const [checklist, setChecklist] = useState<ChecklistItem[]>(plan?.checklist ?? [])
  const [newItem, setNewItem] = useState('')
  const [preparation, setPreparation] = useState(plan?.preparation ?? '')
  const [sessionPlan, setSessionPlan] = useState(plan?.session_plan ?? '')
  const [reflection, setReflection] = useState(plan?.reflection ?? '')
  const [saving, setSaving] = useState(false)

  async function save(nextChecklist = checklist) {
    setSaving(true)
    try {
      await saveDailyPlan({
        review_date: day,
        objectives: objectives.trim() || null,
        checklist: nextChecklist,
        preparation: preparation.trim() || null,
        session_plan: sessionPlan.trim() || null,
        reflection: reflection.trim() || null,
      })
      toast.success('Daily plan saved.')
      onSaved()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setSaving(false)
    }
  }

  function addItem() {
    const t = newItem.trim()
    if (!t) return
    setChecklist((c) => [...c, { text: t.slice(0, 200), done: false }])
    setNewItem('')
  }

  return (
    <div className="space-y-3 px-5 pb-5">
      <Field label="Objectives for the day" htmlFor="d-objectives">
        <Textarea id="d-objectives" value={objectives} onChange={(e) => setObjectives(e.target.value)} />
      </Field>
      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted">
          <ListChecks className="size-3.5" /> Checklist {checklist.length > 0 && `(${checklist.filter((c) => c.done).length}/${checklist.length})`}
        </p>
        {checklist.length === 0 && (
          <Button size="sm" variant="ghost" icon={CheckSquare} onClick={() => setChecklist(DEFAULT_CHECKLIST.map((text) => ({ text, done: false })))}>
            Start from a suggested checklist
          </Button>
        )}
        <ul className="space-y-1">
          {checklist.map((c, i) => (
            <li key={i} className="flex items-center gap-2 rounded-xl px-2 py-1 hover:bg-surface">
              <input
                type="checkbox"
                aria-label={c.text}
                className="size-4 accent-[var(--tj-accent)]"
                checked={c.done}
                onChange={(e) => setChecklist((list) => list.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))}
              />
              <span className={cx('flex-1 text-sm', c.done ? 'text-muted line-through' : 'text-fg')}>{c.text}</span>
              <button aria-label={`Remove ${c.text}`} className="text-subtle hover:text-negative" onClick={() => setChecklist((list) => list.filter((_, j) => j !== i))}>
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <Input aria-label="New checklist item" className="h-9" value={newItem} onChange={(e) => setNewItem(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addItem())} placeholder="Add an item" />
          <Button size="sm" variant="secondary" icon={Plus} onClick={addItem} disabled={!newItem.trim()}>
            Add
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Trading preparation" htmlFor="d-prep">
          <Textarea id="d-prep" value={preparation} onChange={(e) => setPreparation(e.target.value)} placeholder="Bias, key levels, news" />
        </Field>
        <Field label="Session plan" htmlFor="d-session">
          <Textarea id="d-session" value={sessionPlan} onChange={(e) => setSessionPlan(e.target.value)} placeholder="Which sessions, which setups, when to stop" />
        </Field>
      </div>
      <Field label="End-of-day reflection" htmlFor="d-reflection">
        <Textarea id="d-reflection" value={reflection} onChange={(e) => setReflection(e.target.value)} />
      </Field>
      <div className="flex justify-end">
        <Button icon={Save} onClick={() => save()} loading={saving}>
          Save day
        </Button>
      </div>
    </div>
  )
}

/* ---------- Weekly review ---------- */

const REVIEW_FIELDS = [
  ['review_went_well', 'What went well?'],
  ['review_went_wrong', 'What went wrong?'],
  ['review_rules_followed', 'Which rules were followed?'],
  ['review_rules_broken', 'Which rules were broken?'],
  ['review_biggest_mistake', 'Biggest mistake'],
  ['review_main_lesson', 'Main lesson'],
  ['review_improvements', 'Improvements for next week'],
] as const
type ReviewKey = (typeof REVIEW_FIELDS)[number][0]

function tradeLabel(t: Trade) {
  return `${formatDateShort(t.trade_date)} · ${t.pair} ${t.direction} · ${t.result_r != null ? formatR(t.result_r) : t.outcome}`
}

function ReviewCard({ weekStart, plan, trades, onSaved }: { weekStart: string; plan: WeeklyPlanRecord | null; trades: Trade[]; onSaved(): void }) {
  const toast = useToast()
  const [values, setValues] = useState<Record<ReviewKey, string>>(() => Object.fromEntries(REVIEW_FIELDS.map(([k]) => [k, plan?.[k] ?? ''])) as Record<ReviewKey, string>)
  const [best, setBest] = useState(plan?.review_best_trade_id ?? '')
  const [worst, setWorst] = useState(plan?.review_worst_trade_id ?? '')
  const [saving, setSaving] = useState(false)
  const ranked = [...trades].filter((t) => t.result_r != null || t.pnl != null).sort((a, b) => (b.result_r ?? b.pnl ?? 0) - (a.result_r ?? a.pnl ?? 0))

  async function save() {
    setSaving(true)
    try {
      await saveWeeklyPlan({
        week_start: weekStart,
        ...(Object.fromEntries(REVIEW_FIELDS.map(([k]) => [k, values[k].trim() || null])) as Record<ReviewKey, string | null>),
        review_best_trade_id: best || null,
        review_worst_trade_id: worst || null,
        reviewed_at: new Date().toISOString(),
      })
      toast.success('Weekly review saved.')
      onSaved()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <GlassCard>
      <CardHeader icon={History} title="Weekly review" subtitle={plan?.reviewed_at ? `Last saved ${new Date(plan.reviewed_at).toLocaleString()}` : 'Write it at the end of the week'} />
      <div className="grid grid-cols-1 gap-3 px-5 md:grid-cols-2">
        {REVIEW_FIELDS.map(([k, label]) => (
          <Field key={k} label={label} htmlFor={`r-${k}`}>
            <Textarea id={`r-${k}`} className="min-h-20" value={values[k]} onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))} />
          </Field>
        ))}
        <Field label="Best trade" htmlFor="r-best" hint={trades.length ? undefined : 'No trades recorded this week'}>
          <Select id="r-best" value={best} onChange={(e) => setBest(e.target.value)} disabled={!trades.length}>
            <option value="">Not chosen</option>
            {ranked.map((t) => (
              <option key={t.id} value={t.id}>
                {tradeLabel(t)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Worst trade" htmlFor="r-worst">
          <Select id="r-worst" value={worst} onChange={(e) => setWorst(e.target.value)} disabled={!trades.length}>
            <option value="">Not chosen</option>
            {[...ranked].reverse().map((t) => (
              <option key={t.id} value={t.id}>
                {tradeLabel(t)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex justify-end px-5 py-4">
        <Button icon={Save} onClick={save} loading={saving}>
          Save review
        </Button>
      </div>
    </GlassCard>
  )
}

/* ---------- History ---------- */

function HistoryCard({ plans, loading, current, onPick }: { plans: WeeklyPlanRecord[]; loading: boolean; current: string; onPick(ws: string): void }) {
  const { profile } = useAuth()
  const currency = profile?.base_currency ?? 'USD'
  return (
    <GlassCard>
      <CardHeader icon={History} title="Past plans and reviews" subtitle="Each week is saved separately" />
      <div className="px-3 pb-4">
        {loading ? (
          <Skeleton className="mx-2 h-24" />
        ) : !plans.length ? (
          <p className="px-2 pb-2 text-xs text-muted">No weekly plans saved yet.</p>
        ) : (
          <ul className="space-y-0.5">
            {plans.map((p) => (
              <li key={p.id}>
                <button onClick={() => onPick(p.week_start)} className={cx('flex w-full items-center justify-between gap-2 rounded-xl px-2 py-2 text-left text-sm hover:bg-surface', p.week_start === current && 'bg-accent/10')}>
                  <span className="text-fg">Week of {formatDateShort(p.week_start)}</span>
                  <span className="flex items-center gap-1.5 text-xs text-muted">
                    {p.target_r != null && formatR(p.target_r)}
                    {p.target_amount != null && ` · ${formatMoney(p.target_amount, currency)}`}
                    {p.reviewed_at ? <Badge tone="positive">Reviewed</Badge> : <Badge>Plan</Badge>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </GlassCard>
  )
}
