import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Activity, Brain, Gauge, Pencil, Plus, Scale, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Badge, Button, CardHeader, ConfirmDialog, cx, EmptyState, ErrorNotice, Field, friendlyError, GlassCard, Input, Modal, Select, Skeleton, Textarea } from '@/components/ui'
import { useToast } from '@/contexts/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { DateRangeFilter, type RangeSelection } from '@/features/dashboard/DateRangeFilter'
import { adherenceScore } from '@/features/calendar/calendarModel'
import { fetchTradesInRange } from '@/services/dashboard'
import { deletePsychology, listPsychology, savePsychology } from '@/services/journalExtras'
import {
  BEHAVIOUR_FLAGS,
  EMOTION_LABELS,
  EMOTIONS,
  FLAG_LABELS,
  PHASE_LABELS,
  POSITIVE_EMOTIONS,
  type Emotion,
  type PsychologyEntry,
  type PsychologyInput,
  type PsychologyPhase,
  type TradeSummaryRow,
} from '@/types/domain'
import { formatDateLong, formatDateShort, rangeForPreset, toISODate } from '@/utils/dates'
import { formatPercent, formatR } from '@/utils/format'
import { disciplineScore, emotionAverages, emotionOutcomes, flagCounts, flagOutcomes, LEVELS, type OutcomeStats } from './psychologyModel'

const NO_TRADES: TradeSummaryRow[] = []
const NO_ENTRIES: PsychologyEntry[] = []

export function MindsetPage() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [selection, setSelection] = useState<RangeSelection>({ preset: 'month', range: rangeForPreset('month') })
  const range = selection.range
  const entries = useAsync(() => listPsychology(range), [range.from, range.to])
  const trades = useAsync(() => fetchTradesInRange(range), [range.from, range.to])
  const [editing, setEditing] = useState<PsychologyEntry | null>(null)
  const [deleting, setDeleting] = useState<PsychologyEntry | null>(null)
  const [busy, setBusy] = useState(false)

  const list = entries.data ?? NO_ENTRIES
  const tradeRows = trades.data ?? NO_TRADES
  const creating = params.get('new') === '1'
  const formOpen = creating || !!editing

  const averages = useMemo(() => emotionAverages(list), [list])
  const discipline = useMemo(() => disciplineScore(list), [list])
  const adherence = useMemo(() => adherenceScore(tradeRows.map((t) => t.rule_adherence)), [tradeRows])
  const flags = useMemo(() => flagCounts(list), [list])
  const outcomes = useMemo(() => emotionOutcomes(list, tradeRows), [list, tradeRows])
  const flagResults = useMemo(() => flagOutcomes(list, tradeRows), [list, tradeRows])

  function closeForm() {
    setEditing(null)
    if (creating) setParams({}, { replace: true })
  }

  async function remove() {
    if (!deleting) return
    setBusy(true)
    try {
      await deletePsychology(deleting.id)
      toast.success('Entry deleted.')
      setDeleting(null)
      entries.reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Mindset"
        description={`Emotions, discipline and behaviour · ${formatDateShort(range.from)} – ${formatDateLong(range.to)}`}
        actions={
          <div className="flex w-full min-w-0 flex-col items-stretch gap-2 sm:w-auto sm:items-end">
            <DateRangeFilter value={selection} onChange={setSelection} />
            <Button icon={Plus} onClick={() => setParams({ new: '1' })}>
              New entry
            </Button>
          </div>
        }
      />

      {(entries.error || trades.error) && (
        <div className="mb-4">
          <ErrorNotice error={(entries.error ?? trades.error)!} onRetry={() => (entries.reload(), trades.reload())} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Entries" value={String(list.length)} hint={`${list.filter((e) => e.phase === 'daily').length} daily · ${list.filter((e) => e.phase !== 'daily').length} trade-linked`} loading={entries.loading} />
        <Kpi label="Discipline score" value={discipline == null ? '—' : `${discipline}/100`} hint="self-rated discipline × 10" loading={entries.loading} />
        <Kpi label="Rule adherence" value={adherence == null ? '—' : `${adherence}%`} hint="from your trades' rule adherence" loading={trades.loading} />
        <Kpi
          label="Behaviour flags"
          value={String(BEHAVIOUR_FLAGS.reduce((a, f) => a + flags[f], 0))}
          hint={BEHAVIOUR_FLAGS.filter((f) => flags[f]).map((f) => `${FLAG_LABELS[f]} ${flags[f]}`).join(' · ') || 'none recorded'}
          loading={entries.loading}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-5">
        <GlassCard className="lg:col-span-2">
          <CardHeader icon={Gauge} title="Average emotional state" subtitle="0–10 over entries in range" />
          <div className="space-y-3 px-5 pb-5">
            {EMOTIONS.map((e) => {
              const a = averages[e]
              const good = POSITIVE_EMOTIONS.includes(e)
              return (
                <div key={e}>
                  <div className="flex justify-between text-xs">
                    <span className="text-fg">{EMOTION_LABELS[e]}</span>
                    <span className="tabular text-muted">{a.avg == null ? '—' : `${a.avg.toFixed(1)} · ${a.n} entr${a.n === 1 ? 'y' : 'ies'}`}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-strong">
                    <div className={cx('h-full rounded-full', good ? 'bg-positive' : 'bg-warning')} style={{ width: `${((a.avg ?? 0) / 10) * 100}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        </GlassCard>

        <GlassCard className="lg:col-span-3">
          <CardHeader icon={Scale} title="Emotions vs trading results" subtitle="Trades linked to an entry, or on the day of a daily entry" />
          <div className="overflow-x-auto px-2 pb-4">
            <table className="w-full min-w-[520px] text-xs">
              <thead>
                <tr className="text-left text-muted">
                  <th className="px-3 py-2 font-medium">Emotion</th>
                  {LEVELS.map((l) => (
                    <th key={l.id} className="px-3 py-2 font-medium">
                      {l.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {EMOTIONS.map((e) => (
                  <tr key={e} className="border-t border-line">
                    <td className="px-3 py-2 font-medium text-fg">{EMOTION_LABELS[e]}</td>
                    {LEVELS.map((l) => (
                      <td key={l.id} className="px-3 py-2">
                        <OutcomeCell s={outcomes[e][l.id]} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      </div>

      <GlassCard className="mt-4">
        <CardHeader icon={Activity} title="Behaviour patterns" subtitle="Results of trades when a behaviour was recorded vs when it wasn't" />
        <div className="grid grid-cols-1 gap-3 px-5 pb-5 md:grid-cols-3">
          {BEHAVIOUR_FLAGS.map((f) => (
            <div key={f} className="rounded-2xl border border-line bg-surface p-3">
              <p className="text-sm font-medium text-fg">
                {FLAG_LABELS[f]} <span className="text-xs text-muted">· {flags[f]} entr{flags[f] === 1 ? 'y' : 'ies'}</span>
              </p>
              <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-subtle">When recorded</dt>
                  <dd>
                    <OutcomeCell s={flagResults[f].flagged} />
                  </dd>
                </div>
                <div>
                  <dt className="text-subtle">Otherwise</dt>
                  <dd>
                    <OutcomeCell s={flagResults[f].clear} />
                  </dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </GlassCard>

      <GlassCard className="mt-4">
        <CardHeader icon={Brain} title="Emotional journal" subtitle={`${list.length} entr${list.length === 1 ? 'y' : 'ies'} in range`} />
        <div className="px-3 pb-4">
          {entries.loading ? (
            <Skeleton className="mx-2 h-24" />
          ) : !list.length ? (
            <EmptyState icon={Brain} title="No entries in this range" action={<Button size="sm" icon={Plus} onClick={() => setParams({ new: '1' })}>Record how you feel</Button>}>
              Rate your emotions before or after a trade, or keep a daily emotional journal.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {list.map((e) => {
                const trade = e.trade_id ? tradeRows.find((t) => t.id === e.trade_id) : null
                return (
                  <li key={e.id} className="flex flex-wrap items-start justify-between gap-3 px-2 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium text-fg">{formatDateLong(e.entry_date)}</span>
                        <Badge tone="accent">{PHASE_LABELS[e.phase]}</Badge>
                        {e.trade_id && (
                          <Link to={`/journal/${e.trade_id}`} className="text-xs text-accent hover:underline">
                            {trade ? `${trade.pair} ${trade.direction}` : 'Linked trade'}
                          </Link>
                        )}
                        {BEHAVIOUR_FLAGS.filter((f) => e[f]).map((f) => (
                          <Badge key={f} tone="negative">
                            {FLAG_LABELS[f]}
                          </Badge>
                        ))}
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        {EMOTIONS.filter((k) => e[k] != null)
                          .map((k) => `${EMOTION_LABELS[k]} ${e[k]}`)
                          .join(' · ') || 'No ratings'}
                      </p>
                      {e.observations && <p className="mt-1 text-sm whitespace-pre-line text-muted">{e.observations}</p>}
                    </div>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" aria-label="Edit entry" onClick={() => setEditing(e)}>
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" aria-label="Delete entry" onClick={() => setDeleting(e)}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </GlassCard>

      <Modal open={formOpen} onClose={closeForm} title={editing ? 'Edit entry' : 'New mindset entry'} className="w-[min(94vw,36rem)]">
        {formOpen && (
          <EntryForm
            key={editing?.id ?? 'new'}
            entry={editing}
            defaults={{ trade_id: params.get('trade'), entry_date: params.get('date'), phase: params.get('phase') as PsychologyPhase | null }}
            onDone={() => {
              closeForm()
              entries.reload()
            }}
            onCancel={closeForm}
          />
        )}
      </Modal>
      <ConfirmDialog open={!!deleting} title="Delete this entry?" busy={busy} onConfirm={remove} onClose={() => setDeleting(null)}>
        The ratings and observations are permanently deleted.
      </ConfirmDialog>
    </>
  )
}

function Kpi({ label, value, hint, loading }: { label: string; value: string; hint?: string; loading: boolean }) {
  return (
    <GlassCard className="p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      {loading ? <Skeleton className="mt-2 h-7 w-20" /> : <p className="tabular mt-1.5 text-xl font-semibold text-fg md:text-2xl">{value}</p>}
      {hint && !loading && <p className="mt-0.5 truncate text-xs text-subtle">{hint}</p>}
    </GlassCard>
  )
}

function OutcomeCell({ s }: { s: OutcomeStats }) {
  if (!s.trades) return <span className="text-subtle">—</span>
  return (
    <span className="tabular">
      <span className="text-fg">{s.trades} trade{s.trades === 1 ? '' : 's'}</span>
      <span className="text-muted"> · {formatPercent(s.winRate, 0)} win · </span>
      <span className={cx(s.avgR != null && s.avgR > 0 ? 'text-positive' : s.avgR != null && s.avgR < 0 ? 'text-negative' : 'text-muted')}>{formatR(s.avgR)}</span>
    </span>
  )
}

function EntryForm({
  entry,
  defaults,
  onDone,
  onCancel,
}: {
  entry: PsychologyEntry | null
  defaults: { trade_id: string | null; entry_date: string | null; phase: PsychologyPhase | null }
  onDone(): void
  onCancel(): void
}) {
  const toast = useToast()
  const [today] = useState(() => toISODate(new Date()))
  const [v, setV] = useState<PsychologyInput>(() => ({
    entry_date: entry?.entry_date ?? defaults.entry_date ?? today,
    trade_id: entry?.trade_id ?? defaults.trade_id ?? null,
    phase: entry?.phase ?? defaults.phase ?? (defaults.trade_id ? 'post_trade' : 'daily'),
    confidence: entry?.confidence ?? null,
    fear: entry?.fear ?? null,
    greed: entry?.greed ?? null,
    patience: entry?.patience ?? null,
    frustration: entry?.frustration ?? null,
    discipline: entry?.discipline ?? null,
    overtrading: entry?.overtrading ?? false,
    revenge_trading: entry?.revenge_trading ?? false,
    fomo: entry?.fomo ?? false,
    observations: entry?.observations ?? '',
  }))
  const [saving, setSaving] = useState(false)
  const dayTrades = useAsync(() => fetchTradesInRange({ from: v.entry_date, to: v.entry_date }), [v.entry_date])
  const set = <K extends keyof PsychologyInput>(k: K, val: PsychologyInput[K]) => setV((x) => ({ ...x, [k]: val }))

  async function save() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.entry_date)) return toast.error('Choose a date.')
    if (v.phase !== 'daily' && !v.trade_id) return toast.error('Choose the trade this entry is about, or switch to a daily journal entry.')
    setSaving(true)
    try {
      await savePsychology({ ...v, observations: v.observations?.trim() || null, trade_id: v.phase === 'daily' ? null : v.trade_id }, entry?.id)
      toast.success(entry ? 'Entry updated.' : 'Entry saved.')
      onDone()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-base font-semibold">{entry ? 'Edit entry' : 'How are you feeling?'}</h2>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" htmlFor="p-date">
          <Input id="p-date" type="date" value={v.entry_date} onChange={(e) => set('entry_date', e.target.value)} />
        </Field>
        <Field label="Type" htmlFor="p-phase">
          <Select id="p-phase" value={v.phase} onChange={(e) => set('phase', e.target.value as PsychologyPhase)}>
            {Object.entries(PHASE_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {v.phase !== 'daily' && (
        <Field label="Trade" htmlFor="p-trade" hint={dayTrades.data && !dayTrades.data.length ? 'No trades recorded on this date' : undefined}>
          <Select id="p-trade" value={v.trade_id ?? ''} onChange={(e) => set('trade_id', e.target.value || null)}>
            <option value="">Choose a trade</option>
            {(dayTrades.data ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.entry_time?.slice(0, 5) ?? '--:--'} · {t.pair} {t.direction} · {t.outcome}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {EMOTIONS.map((k) => (
          <Scale10 key={k} emotion={k} value={v[k]} onChange={(n) => set(k, n)} />
        ))}
      </div>
      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-muted">Behaviour</legend>
        <div className="flex flex-wrap gap-3">
          {BEHAVIOUR_FLAGS.map((f) => (
            <label key={f} className="flex items-center gap-2 text-sm text-fg">
              <input type="checkbox" className="size-4 accent-[var(--tj-accent)]" checked={v[f]} onChange={(e) => set(f, e.target.checked)} />
              {FLAG_LABELS[f]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Observations" htmlFor="p-obs">
        <Textarea id="p-obs" value={v.observations ?? ''} onChange={(e) => set('observations', e.target.value)} placeholder="What triggered it? What did you notice in yourself?" />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={save} loading={saving}>
          Save entry
        </Button>
      </div>
    </div>
  )
}

function Scale10({ emotion, value, onChange }: { emotion: Emotion; value: number | null; onChange(n: number | null): void }) {
  const id = `p-${emotion}`
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <label htmlFor={id} className="font-medium text-muted">
          {EMOTION_LABELS[emotion]}
        </label>
        {value == null ? (
          <span className="text-subtle">Not rated</span>
        ) : (
          <button type="button" className="text-subtle hover:text-fg" onClick={() => onChange(null)} aria-label={`Clear ${EMOTION_LABELS[emotion]}`}>
            {value}/10 · clear
          </button>
        )}
      </div>
      <input id={id} type="range" min={0} max={10} step={1} value={value ?? 5} onChange={(e) => onChange(Number(e.target.value))} onPointerDown={() => value == null && onChange(5)} className={cx('mt-1 w-full accent-[var(--tj-accent)]', value == null && 'opacity-40')} />
    </div>
  )
}
