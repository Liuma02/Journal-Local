import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BarChart3, Pencil, Plus, Repeat, ShieldAlert, Trash2 } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { PageHeader } from '@/components/layout/AppShell'
import { Badge, Button, CardHeader, ConfirmDialog, cx, EmptyState, ErrorNotice, Field, friendlyError, GlassCard, Input, Modal, Select, Skeleton, Textarea } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { DateRangeFilter, type RangeSelection } from '@/features/dashboard/DateRangeFilter'
import { fetchTradesInRange } from '@/services/dashboard'
import { deleteMistake, listMistakeHistory, listMistakes, saveMistake } from '@/services/journalExtras'
import { MISTAKE_CATEGORIES, type Mistake, type MistakeInput } from '@/types/domain'
import { formatDateLong, formatDateShort, parseISODate, rangeForPreset, toISODate } from '@/utils/dates'
import { formatMoney, formatPercent, formatR } from '@/utils/format'
import { byCategory, mistakeTotals, monthlyCounts, recurring, seenBefore } from './mistakesModel'

const NO_MISTAKES: Mistake[] = []

export function MistakesPage() {
  const toast = useToast()
  const { profile } = useAuth()
  const currency = profile?.base_currency ?? 'USD'
  const [params, setParams] = useSearchParams()
  const [selection, setSelection] = useState<RangeSelection>({ preset: 'year', range: rangeForPreset('year') })
  const [category, setCategory] = useState('')
  const range = selection.range
  const data = useAsync(() => listMistakes(range), [range.from, range.to])
  const history = useAsync(listMistakeHistory, [])
  const [editing, setEditing] = useState<Mistake | null>(null)
  const [deleting, setDeleting] = useState<Mistake | null>(null)
  const [busy, setBusy] = useState(false)

  const all = data.data ?? NO_MISTAKES
  const rows = useMemo(() => (category ? all.filter((m) => m.category.trim().toLowerCase() === category.toLowerCase()) : all), [all, category])
  const cats = useMemo(() => byCategory(all), [all])
  const repeats = useMemo(() => recurring(all), [all])
  const monthly = useMemo(() => monthlyCounts(rows), [rows])
  const totals = useMemo(() => mistakeTotals(rows), [rows])
  const creating = params.get('new') === '1'
  const formOpen = creating || !!editing

  function closeForm() {
    setEditing(null)
    if (creating) setParams({}, { replace: true })
  }
  function reload() {
    data.reload()
    history.reload()
  }

  async function remove() {
    if (!deleting) return
    setBusy(true)
    try {
      await deleteMistake(deleting.id)
      toast.success('Mistake deleted.')
      setDeleting(null)
      reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Mistake Tracker"
        description={`${formatDateShort(range.from)} – ${formatDateLong(range.to)}`}
        actions={
          <div className="flex w-full min-w-0 flex-col items-stretch gap-2 sm:w-auto sm:items-end">
            <DateRangeFilter value={selection} onChange={setSelection} />
            <Button icon={Plus} onClick={() => setParams({ new: '1' })}>
              Log a mistake
            </Button>
          </div>
        }
      />
      {data.error && (
        <div className="mb-4">
          <ErrorNotice error={data.error} onRetry={data.reload} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Mistakes" value={String(totals.count)} loading={data.loading} />
        <Stat label="Cost (money)" value={formatMoney(totals.money, currency, { sign: true })} tone={totals.money < 0 ? 'negative' : undefined} loading={data.loading} />
        <Stat label="Cost (R)" value={formatR(totals.r)} tone={totals.r < 0 ? 'negative' : undefined} loading={data.loading} />
        <Stat label="Repeat rate" value={formatPercent(totals.repeatRate, 0)} hint="marked as happened before" loading={data.loading} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GlassCard>
          <CardHeader icon={BarChart3} title="Frequency by category" subtitle="Click a category to filter the log" />
          <div className="px-3 pb-4">
            {data.loading ? (
              <Skeleton className="mx-2 h-32" />
            ) : !cats.length ? (
              <p className="px-2 pb-2 text-xs text-muted">Nothing logged in this range.</p>
            ) : (
              <ul className="space-y-1">
                {cats.map((c) => (
                  <li key={c.category}>
                    <button
                      onClick={() => setCategory(category.toLowerCase() === c.category.toLowerCase() ? '' : c.category)}
                      aria-pressed={category.toLowerCase() === c.category.toLowerCase()}
                      className={cx('w-full rounded-xl px-2 py-1.5 text-left hover:bg-surface', category.toLowerCase() === c.category.toLowerCase() && 'bg-accent/10')}
                    >
                      <div className="flex justify-between text-sm">
                        <span className="text-fg">{c.category}</span>
                        <span className="tabular text-xs text-muted">
                          {c.count}× · {formatR(c.r)} · {formatMoney(c.money, currency)}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-strong">
                        <div className="h-full rounded-full bg-negative/80" style={{ width: `${(c.count / cats[0].count) * 100}%` }} />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </GlassCard>
        <div className="space-y-4">
          <GlassCard>
            <CardHeader icon={Repeat} title="Recurring mistakes" subtitle="Logged more than once, or marked as a repeat" />
            <div className="px-5 pb-5">
              {!repeats.length ? (
                <p className="text-xs text-muted">{data.loading ? 'Loading…' : 'No recurring mistakes in this range.'}</p>
              ) : (
                <ul className="space-y-1.5 text-sm">
                  {repeats.map((c) => (
                    <li key={c.category} className="flex justify-between gap-2">
                      <span className="text-fg">{c.category}</span>
                      <span className="text-xs text-muted">
                        {c.count} times · last {formatDateShort(c.lastDate)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </GlassCard>
          <GlassCard>
            <CardHeader icon={BarChart3} title="Mistakes per month" />
            <div className="h-40 px-2 pb-3">
              {monthly.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthly.map((m) => ({ ...m, label: parseISODate(`${m.month}-01`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' }) }))}>
                    <CartesianGrid stroke="var(--tj-border)" vertical={false} />
                    <XAxis dataKey="label" stroke="var(--tj-subtle)" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke="var(--tj-subtle)" fontSize={11} tickLine={false} axisLine={false} width={28} allowDecimals={false} />
                    <Tooltip contentStyle={{ background: 'var(--tj-surface-solid)', border: '1px solid var(--tj-border-strong)', borderRadius: 14, fontSize: 12 }} formatter={(v) => [String(v), 'Mistakes']} />
                    <Bar dataKey="count" fill="var(--tj-negative)" fillOpacity={0.8} radius={[6, 6, 6, 6]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p className="px-3 text-xs text-muted">No data.</p>
              )}
            </div>
          </GlassCard>
        </div>
      </div>

      <GlassCard className="mt-4">
        <CardHeader icon={ShieldAlert} title={category ? `Log · ${category}` : 'Mistake log'} subtitle={`${rows.length} entr${rows.length === 1 ? 'y' : 'ies'}`} action={category ? <Button size="sm" variant="ghost" onClick={() => setCategory('')}>Show all</Button> : null} />
        <div className="px-3 pb-4">
          {data.loading ? (
            <Skeleton className="mx-2 h-24" />
          ) : !rows.length ? (
            <EmptyState icon={ShieldAlert} title="No mistakes logged" action={<Button size="sm" icon={Plus} onClick={() => setParams({ new: '1' })}>Log a mistake</Button>}>
              Logging mistakes honestly is how recurring patterns become visible.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((m) => (
                <li key={m.id} className="flex flex-wrap items-start justify-between gap-3 px-2 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium text-fg">{m.category}</span>
                      <span className="text-xs text-muted">{formatDateLong(m.mistake_date)}</span>
                      {m.is_repeat && <Badge tone="negative">Repeat</Badge>}
                      {m.trade_id && (
                        <Link to={`/journal/${m.trade_id}`} className="text-xs text-accent hover:underline">
                          Linked trade
                        </Link>
                      )}
                    </p>
                    {m.description && <p className="mt-1 text-sm text-muted">{m.description}</p>}
                    <p className="mt-1 text-xs text-subtle">
                      {m.cause && `Cause: ${m.cause} · `}
                      Impact {formatMoney(m.financial_impact, currency, { sign: true })} / {formatR(m.r_impact)}
                      {m.corrective_action && ` · Fix: ${m.corrective_action}`}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" aria-label="Edit mistake" onClick={() => setEditing(m)}>
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" aria-label="Delete mistake" onClick={() => setDeleting(m)}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </GlassCard>

      <Modal open={formOpen} onClose={closeForm} title={editing ? 'Edit mistake' : 'Log a mistake'} className="w-[min(94vw,36rem)]">
        {formOpen && (
          <MistakeForm
            key={editing?.id ?? 'new'}
            mistake={editing}
            history={history.data ?? []}
            defaults={{ trade_id: params.get('trade'), date: params.get('date') }}
            currency={currency}
            onDone={() => {
              closeForm()
              reload()
            }}
            onCancel={closeForm}
          />
        )}
      </Modal>
      <ConfirmDialog open={!!deleting} title="Delete this mistake?" busy={busy} onConfirm={remove} onClose={() => setDeleting(null)}>
        This entry is permanently deleted.
      </ConfirmDialog>
    </>
  )
}

function Stat({ label, value, hint, tone, loading }: { label: string; value: string; hint?: string; tone?: 'negative'; loading: boolean }) {
  return (
    <GlassCard className="p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      {loading ? <Skeleton className="mt-2 h-7 w-20" /> : <p className={cx('tabular mt-1.5 text-xl font-semibold md:text-2xl', tone === 'negative' ? 'text-negative' : 'text-fg')}>{value}</p>}
      {hint && <p className="mt-0.5 text-xs text-subtle">{hint}</p>}
    </GlassCard>
  )
}

function parseOptional(raw: string): number | null | 'invalid' {
  const s = raw.trim().replace(',', '.')
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) && Math.abs(n) < 1e13 ? n : 'invalid'
}

function MistakeForm({
  mistake,
  history,
  defaults,
  currency,
  onDone,
  onCancel,
}: {
  mistake: Mistake | null
  history: { id: string; category: string; mistake_date: string }[]
  defaults: { trade_id: string | null; date: string | null }
  currency: string
  onDone(): void
  onCancel(): void
}) {
  const toast = useToast()
  const [today] = useState(() => toISODate(new Date()))
  const [v, setV] = useState({
    mistake_date: mistake?.mistake_date ?? defaults.date ?? today,
    trade_id: mistake?.trade_id ?? defaults.trade_id ?? '',
    category: mistake?.category ?? '',
    description: mistake?.description ?? '',
    cause: mistake?.cause ?? '',
    financial_impact: mistake?.financial_impact == null ? '' : String(mistake.financial_impact),
    r_impact: mistake?.r_impact == null ? '' : String(mistake.r_impact),
    corrective_action: mistake?.corrective_action ?? '',
    is_repeat: mistake?.is_repeat ?? false,
  })
  const [repeatTouched, setRepeatTouched] = useState(!!mistake)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const dayTrades = useAsync(() => fetchTradesInRange({ from: v.mistake_date, to: v.mistake_date }), [v.mistake_date])
  const suggestions = useMemo(() => [...new Set([...history.map((h) => h.category), ...MISTAKE_CATEGORIES])], [history])
  const previously = seenBefore(history, v.category, v.mistake_date, mistake?.id)
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((x) => ({ ...x, [k]: val }))
  const isRepeat = repeatTouched ? v.is_repeat : previously

  async function save() {
    const errs: Record<string, string> = {}
    const money = parseOptional(v.financial_impact)
    const r = parseOptional(v.r_impact)
    if (!v.category.trim()) errs.category = 'Choose or type a category.'
    else if (v.category.trim().length > 80) errs.category = 'Keep the category under 80 characters.'
    if (money === 'invalid') errs.financial_impact = 'Enter a number, e.g. -120.'
    if (r === 'invalid') errs.r_impact = 'Enter a number, e.g. -1.5.'
    else if (r != null && Math.abs(r) >= 1e6) errs.r_impact = 'That R value is too large.'
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.mistake_date)) errs.mistake_date = 'Choose a date.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setSaving(true)
    const t = (s: string) => s.trim() || null
    const input: MistakeInput = {
      mistake_date: v.mistake_date,
      trade_id: v.trade_id || null,
      category: v.category.trim(),
      description: t(v.description),
      cause: t(v.cause),
      financial_impact: money as number | null,
      r_impact: r as number | null,
      corrective_action: t(v.corrective_action),
      is_repeat: isRepeat,
    }
    try {
      await saveMistake(input, mistake?.id)
      toast.success(mistake ? 'Mistake updated.' : 'Mistake logged.')
      onDone()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      <h2 className="text-base font-semibold">{mistake ? 'Edit mistake' : 'Log a mistake'}</h2>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date *" htmlFor="m-date" error={errors.mistake_date}>
          <Input id="m-date" type="date" value={v.mistake_date} onChange={(e) => set('mistake_date', e.target.value)} />
        </Field>
        <Field label="Associated trade" htmlFor="m-trade">
          <Select id="m-trade" value={v.trade_id} onChange={(e) => set('trade_id', e.target.value)}>
            <option value="">None</option>
            {v.trade_id && !(dayTrades.data ?? []).some((t) => t.id === v.trade_id) && <option value={v.trade_id}>Linked trade</option>}
            {(dayTrades.data ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.entry_time?.slice(0, 5) ?? '--:--'} · {t.pair} {t.direction} · {t.outcome}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Category *" htmlFor="m-category" error={errors.category} hint={previously ? 'You have logged this category before.' : undefined}>
        <Input id="m-category" list="mistake-categories" value={v.category} onChange={(e) => set('category', e.target.value)} placeholder="e.g. Entered too early" />
        <datalist id="mistake-categories">
          {suggestions.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
      <Field label="Description" htmlFor="m-desc">
        <Textarea id="m-desc" className="min-h-16" value={v.description} onChange={(e) => set('description', e.target.value)} />
      </Field>
      <Field label="Cause" htmlFor="m-cause">
        <Input id="m-cause" value={v.cause} onChange={(e) => set('cause', e.target.value)} placeholder="Why did it happen?" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Financial impact (${currency})`} htmlFor="m-money" error={errors.financial_impact} hint="Negative for a cost">
          <Input id="m-money" inputMode="decimal" value={v.financial_impact} onChange={(e) => set('financial_impact', e.target.value)} />
        </Field>
        <Field label="R impact" htmlFor="m-r" error={errors.r_impact}>
          <Input id="m-r" inputMode="decimal" value={v.r_impact} onChange={(e) => set('r_impact', e.target.value)} />
        </Field>
      </div>
      <Field label="Corrective action" htmlFor="m-fix">
        <Input id="m-fix" value={v.corrective_action} onChange={(e) => set('corrective_action', e.target.value)} placeholder="What will you do differently?" />
      </Field>
      <label className="flex items-center gap-2 text-sm text-fg">
        <input
          type="checkbox"
          className="size-4 accent-[var(--tj-accent)]"
          checked={isRepeat}
          onChange={(e) => {
            setRepeatTouched(true)
            set('is_repeat', e.target.checked)
          }}
        />
        This mistake has happened before
      </label>
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={save} loading={saving}>
          {mistake ? 'Save changes' : 'Log mistake'}
        </Button>
      </div>
    </div>
  )
}
