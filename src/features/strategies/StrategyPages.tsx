import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Archive, ArchiveRestore, ArrowLeft, CheckSquare, ImageIcon, Library, LineChart, Pencil, Plus, Save, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Badge, Button, CardHeader, ConfirmDialog, cx, EmptyState, ErrorNotice, Field, friendlyError, GlassCard, Input, Skeleton, Textarea } from '@/components/ui'
import { Dropzone } from '@/components/media/Dropzone'
import { Lightbox } from '@/components/media/Lightbox'
import { EquityCurveChart } from '@/components/charts/Charts'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { equityCurve, summarise, type PerformanceSummary } from '@/features/analytics/metrics'
import { StatGrid } from '@/features/analytics/StatGrid'
import { linesToList } from '@/features/goals/goalsModel'
import { fetchTradesInRange } from '@/services/dashboard'
import { deleteStrategy, deleteStrategyImage, getStrategy, listStrategiesFull, listStrategyImages, saveStrategy, updateStrategyImageCaption, uploadStrategyImage } from '@/services/journalExtras'
import { IMAGE_ACCEPT } from '@/services/screenshots'
import { SESSION_LABELS, TRADING_SESSIONS, type Strategy, type StrategyInput, type TradeSummaryRow } from '@/types/domain'
import { formatPercent, formatR } from '@/utils/format'

const ALL_TIME = { from: '1990-01-01', to: '2100-12-31' }
const NO_TRADES: TradeSummaryRow[] = []

/* ---------- Library ---------- */

export function StrategiesPage() {
  const strategies = useAsync(listStrategiesFull, [])
  const trades = useAsync(() => fetchTradesInRange(ALL_TIME), [])
  const [showArchived, setShowArchived] = useState(false)
  const rows = trades.data ?? NO_TRADES
  const stats = useMemo(() => {
    const m = new Map<string, PerformanceSummary>()
    for (const s of strategies.data ?? []) m.set(s.id, summarise(rows.filter((t) => t.strategy_id === s.id)))
    return m
  }, [strategies.data, rows])
  const list = (strategies.data ?? []).filter((s) => showArchived || !s.is_archived)
  const archived = (strategies.data ?? []).filter((s) => s.is_archived).length

  return (
    <>
      <PageHeader
        title="Strategy Library"
        description="Document each setup, its rules and checklist, and see how it actually performs."
        actions={
          <Link to="/strategies/new">
            <Button icon={Plus}>New strategy</Button>
          </Link>
        }
      />
      {strategies.error && <ErrorNotice error={strategies.error} onRetry={strategies.reload} />}
      {strategies.loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-44 rounded-3xl" />
          ))}
        </div>
      ) : !list.length ? (
        <GlassCard>
          <EmptyState icon={Library} title={archived ? 'All strategies are archived' : 'No strategies yet'} action={<Link to="/strategies/new" className="text-sm text-accent hover:underline">Document your first strategy</Link>}>
            Link trades to a strategy from the trade form to see its win rate, R and equity curve here.
          </EmptyState>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((s) => {
            const st = stats.get(s.id)
            return (
              <Link key={s.id} to={`/strategies/${s.id}`} className="group">
                <GlassCard className={cx('h-full p-5 transition-colors group-hover:border-accent/40', s.is_archived && 'opacity-60')}>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-semibold text-fg">{s.name}</h2>
                    {s.is_archived && <Badge>Archived</Badge>}
                  </div>
                  {s.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{s.description}</p>}
                  <div className="mt-3 flex flex-wrap gap-1">
                    {s.sessions.map((x) => (
                      <Badge key={x} tone="accent">
                        {SESSION_LABELS[x]}
                      </Badge>
                    ))}
                    {s.pairs.slice(0, 4).map((p) => (
                      <Badge key={p}>{p}</Badge>
                    ))}
                  </div>
                  <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <dt className="text-subtle">Trades</dt>
                      <dd className="tabular text-sm font-semibold text-fg">{trades.loading ? '…' : (st?.totalTrades ?? 0)}</dd>
                    </div>
                    <div>
                      <dt className="text-subtle">Win rate</dt>
                      <dd className="tabular text-sm font-semibold text-fg">{trades.loading ? '…' : formatPercent(st?.winRate ?? null, 0)}</dd>
                    </div>
                    <div>
                      <dt className="text-subtle">Net R</dt>
                      <dd className={cx('tabular text-sm font-semibold', (st?.totalR ?? 0) > 0 ? 'text-positive' : (st?.totalR ?? 0) < 0 ? 'text-negative' : 'text-fg')}>{trades.loading ? '…' : formatR(st?.totalR ?? 0)}</dd>
                    </div>
                  </dl>
                </GlassCard>
              </Link>
            )
          })}
        </div>
      )}
      {archived > 0 && (
        <label className="mt-4 flex items-center gap-2 px-1 text-xs text-muted">
          <input type="checkbox" className="accent-[var(--tj-accent)]" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show {archived} archived
        </label>
      )}
    </>
  )
}

/* ---------- Detail ---------- */

export function StrategyDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { user, profile } = useAuth()
  const currency = profile?.base_currency ?? 'USD'
  const strategy = useAsync(() => getStrategy(id), [id])
  const images = useAsync(() => listStrategyImages(id), [id])
  const trades = useAsync(() => fetchTradesInRange(ALL_TIME), [])
  const mine = useMemo(() => (trades.data ?? NO_TRADES).filter((t) => t.strategy_id === id), [trades.data, id])
  const summary = useMemo(() => summarise(mine, profile?.starting_balance), [mine, profile?.starting_balance])
  const curve = useMemo(() => equityCurve(mine), [mine])
  const [uploading, setUploading] = useState(false)
  const [lightbox, setLightbox] = useState<number | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)

  if (strategy.loading) return <Skeleton className="h-96 rounded-3xl" />
  if (strategy.error) return <ErrorNotice error={strategy.error} onRetry={strategy.reload} />
  const s = strategy.data
  if (!s)
    return (
      <GlassCard>
        <EmptyState icon={Library} title="Strategy not found" action={<Link to="/strategies" className="text-sm text-accent hover:underline">Back to the library</Link>} />
      </GlassCard>
    )

  async function upload(files: File[]) {
    if (!user) return
    setUploading(true)
    let ok = 0
    for (const [i, f] of files.entries()) {
      try {
        await uploadStrategyImage(f, user.id, id, (images.data?.length ?? 0) + i)
        ok++
      } catch (e) {
        toast.error(friendlyError(e))
      }
    }
    if (ok) toast.success(`${ok} example${ok === 1 ? '' : 's'} uploaded.`)
    setUploading(false)
    images.reload()
  }

  async function toggleArchive() {
    try {
      const { id: _id, created_at: _c, updated_at: _u, ...input } = s!
      await saveStrategy({ ...input, is_archived: !s!.is_archived }, id)
      toast.success(s!.is_archived ? 'Strategy restored.' : 'Strategy archived.')
      strategy.reload()
    } catch (e) {
      toast.error(friendlyError(e))
    }
  }

  async function remove() {
    setBusy(true)
    try {
      await deleteStrategy(id)
      toast.success('Strategy deleted.')
      navigate('/strategies', { replace: true })
    } catch (e) {
      toast.error(friendlyError(e))
      setBusy(false)
    }
  }

  const imgs = images.data ?? []
  return (
    <>
      <Link to="/strategies" className="mb-3 inline-flex items-center gap-1.5 px-1 text-xs text-muted hover:text-fg">
        <ArrowLeft className="size-3.5" /> Strategy Library
      </Link>
      <PageHeader
        title={s.name}
        description={s.description ?? undefined}
        actions={
          <div className="flex gap-2">
            <Link to={`/strategies/${id}/edit`}>
              <Button variant="secondary" icon={Pencil}>
                Edit
              </Button>
            </Link>
            <Button variant="ghost" icon={s.is_archived ? ArchiveRestore : Archive} onClick={toggleArchive}>
              {s.is_archived ? 'Restore' : 'Archive'}
            </Button>
            <Button variant="danger" icon={Trash2} onClick={() => setConfirm(true)}>
              Delete
            </Button>
          </div>
        }
      />

      <StatGrid summary={summary} currency={currency} loading={trades.loading} unavailable={!!trades.error} />

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <GlassCard>
            <CardHeader icon={LineChart} title="Equity curve" subtitle={`${mine.length} trade${mine.length === 1 ? '' : 's'} with this strategy`} />
            <div className="h-56 px-2 pb-4">
              {curve.length ? (
                <EquityCurveChart data={curve} unit="r" currency={currency} />
              ) : (
                <EmptyState icon={LineChart} title="No closed trades yet">
                  Choose this strategy on a trade to track its performance.
                </EmptyState>
              )}
            </div>
          </GlassCard>
          <GlassCard className="space-y-4 p-5 text-sm">
            <Section title="Entry conditions" text={s.entry_conditions} />
            <Section title="Exit conditions" text={s.exit_conditions} />
            <Section title="Risk management rules" text={s.risk_rules} />
            <Section title="Notes" text={s.notes} />
          </GlassCard>
          <GlassCard>
            <CardHeader icon={ImageIcon} title="Example screenshots" subtitle="Private to your account" />
            <div className="space-y-3 px-5 pb-5">
              <Dropzone accept={IMAGE_ACCEPT} onFiles={upload} disabled={uploading} camera title={uploading ? 'Uploading…' : 'Drop example charts here or click to choose'} hint="PNG, JPG or WEBP · up to 15 MB each" compact />
              {images.error && <ErrorNotice error={images.error} onRetry={images.reload} />}
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                {imgs.map((img, i) => (
                  <div key={img.id} className="space-y-1.5">
                    <button aria-label={`Open example ${i + 1}`} onClick={() => setLightbox(i)} className="block aspect-video w-full overflow-hidden rounded-xl border border-line bg-surface">
                      {img.url && <img src={img.url} alt={img.caption ?? ''} loading="lazy" className="size-full object-cover" />}
                    </button>
                    <div className="flex gap-1">
                      <Input
                        aria-label="Caption"
                        className="h-8 text-xs"
                        defaultValue={img.caption ?? ''}
                        placeholder="Caption"
                        onBlur={(e) => e.target.value !== (img.caption ?? '') && updateStrategyImageCaption(img.id, e.target.value).catch((err) => toast.error(friendlyError(err)))}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Delete example"
                        onClick={() =>
                          deleteStrategyImage(img)
                            .then(() => (toast.success('Example deleted.'), images.reload()))
                            .catch((err) => toast.error(friendlyError(err)))
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </GlassCard>
        </div>
        <div className="space-y-4">
          <GlassCard className="p-5">
            <h2 className="text-sm font-semibold text-fg">Sessions and pairs</h2>
            <div className="mt-2 flex flex-wrap gap-1">
              {s.sessions.length ? s.sessions.map((x) => <Badge key={x} tone="accent">{SESSION_LABELS[x]}</Badge>) : <span className="text-xs text-muted">Any session</span>}
            </div>
            <div className="mt-2 flex flex-wrap gap-1">{s.pairs.length ? s.pairs.map((p) => <Badge key={p}>{p}</Badge>) : <span className="text-xs text-muted">Any pair</span>}</div>
          </GlassCard>
          <GlassCard className="p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-fg">
              <CheckSquare className="size-4 text-accent" /> Confirmation checklist
            </h2>
            {s.checklist.length ? (
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
                {s.checklist.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-xs text-muted">No checklist yet.</p>
            )}
          </GlassCard>
          <GlassCard className="p-5">
            <h2 className="text-sm font-semibold text-fg">Recent trades</h2>
            <ul className="mt-2 space-y-1">
              {[...mine]
                .reverse()
                .slice(0, 8)
                .map((t) => (
                  <li key={t.id}>
                    <Link to={`/journal/${t.id}`} className="flex justify-between rounded-lg px-1.5 py-1 text-xs hover:bg-surface">
                      <span className="text-fg">
                        {t.trade_date} · {t.pair} {t.direction}
                      </span>
                      <span className={cx(t.result_r == null ? 'text-subtle' : t.result_r >= 0 ? 'text-positive' : 'text-negative')}>{t.result_r == null ? t.outcome : formatR(t.result_r)}</span>
                    </Link>
                  </li>
                ))}
              {!mine.length && <li className="text-xs text-muted">None yet.</li>}
            </ul>
          </GlassCard>
        </div>
      </div>
      {lightbox != null && <Lightbox items={imgs.map((x) => ({ url: x.url, caption: x.caption }))} index={lightbox} onIndex={setLightbox} onClose={() => setLightbox(null)} />}
      <ConfirmDialog open={confirm} title={`Delete "${s.name}"?`} busy={busy} onConfirm={remove} onClose={() => setConfirm(false)}>
        The strategy and its example screenshots are permanently deleted. Its {mine.length} trade{mine.length === 1 ? '' : 's'} stay in your journal without a strategy. Archive it instead to keep the history.
      </ConfirmDialog>
    </>
  )
}

function Section({ title, text }: { title: string; text: string | null }) {
  return (
    <div>
      <h2 className="text-xs font-semibold text-subtle uppercase">{title}</h2>
      <p className={cx('mt-1 whitespace-pre-line', text ? 'text-fg' : 'text-muted')}>{text || 'Not documented yet.'}</p>
    </div>
  )
}

/* ---------- Form ---------- */

export function StrategyFormPage() {
  const { id } = useParams()
  const existing = useAsync(() => (id ? getStrategy(id) : Promise.resolve(null)), [id])
  if (id && existing.loading) return <Skeleton className="h-96 rounded-3xl" />
  if (existing.error) return <ErrorNotice error={existing.error} onRetry={existing.reload} />
  return <StrategyForm key={existing.data?.id ?? 'new'} strategy={existing.data ?? null} />
}

function StrategyForm({ strategy }: { strategy: Strategy | null }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [v, setV] = useState({
    name: strategy?.name ?? '',
    description: strategy?.description ?? '',
    sessions: strategy?.sessions ?? [],
    pairs: (strategy?.pairs ?? []).join(', '),
    entry_conditions: strategy?.entry_conditions ?? '',
    exit_conditions: strategy?.exit_conditions ?? '',
    risk_rules: strategy?.risk_rules ?? '',
    checklist: (strategy?.checklist ?? []).join('\n'),
    notes: strategy?.notes ?? '',
  })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((x) => ({ ...x, [k]: val }))

  async function save() {
    const name = v.name.trim()
    if (!name) return setError('Give the strategy a name.')
    if (name.length > 120) return setError('Keep the name under 120 characters.')
    setError(null)
    setSaving(true)
    const t = (s: string) => s.trim() || null
    const input: StrategyInput = {
      name,
      description: t(v.description),
      sessions: v.sessions,
      pairs: linesToList(v.pairs.toUpperCase()).map((p) => p.replace(/[^A-Z0-9]/g, '')).filter(Boolean),
      entry_conditions: t(v.entry_conditions),
      exit_conditions: t(v.exit_conditions),
      risk_rules: t(v.risk_rules),
      checklist: v.checklist.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
      notes: t(v.notes),
      is_archived: strategy?.is_archived ?? false,
    }
    try {
      const saved = await saveStrategy(input, strategy?.id)
      toast.success(strategy ? 'Strategy updated.' : 'Strategy created.')
      navigate(`/strategies/${saved.id}`, { replace: true })
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setSaving(false)
    }
  }

  const area = (k: 'description' | 'entry_conditions' | 'exit_conditions' | 'risk_rules' | 'checklist' | 'notes', label: string, hint?: string) => (
    <Field label={label} htmlFor={`s-${k}`} hint={hint}>
      <Textarea id={`s-${k}`} value={v[k]} onChange={(e) => set(k, e.target.value)} />
    </Field>
  )

  return (
    <>
      <PageHeader title={strategy ? `Edit ${strategy.name}` : 'New strategy'} />
      <GlassCard className="space-y-4 p-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="Strategy name *" htmlFor="s-name" error={error}>
            <Input id="s-name" value={v.name} onChange={(e) => set('name', e.target.value)} maxLength={120} />
          </Field>
          <Field label="Currency pairs" htmlFor="s-pairs" hint="Comma-separated, e.g. EURUSD, XAUUSD">
            <Input id="s-pairs" value={v.pairs} onChange={(e) => set('pairs', e.target.value)} />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-muted">Trading sessions</legend>
          <div className="flex flex-wrap gap-1.5">
            {TRADING_SESSIONS.map((s) => {
              const on = v.sessions.includes(s)
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set('sessions', on ? v.sessions.filter((x) => x !== s) : [...v.sessions, s])}
                  className={cx('rounded-full border px-3 py-1 text-xs', on ? 'border-accent/40 bg-accent/14 text-accent' : 'border-line text-muted hover:text-fg')}
                >
                  {SESSION_LABELS[s]}
                </button>
              )
            })}
          </div>
        </fieldset>
        {area('description', 'Description')}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {area('entry_conditions', 'Entry conditions')}
          {area('exit_conditions', 'Exit conditions')}
          {area('risk_rules', 'Risk management rules')}
          {area('checklist', 'Confirmation checklist', 'One item per line')}
        </div>
        {area('notes', 'Strategy notes')}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => navigate(-1)}>
            Cancel
          </Button>
          <Button icon={Save} onClick={save} loading={saving}>
            {strategy ? 'Save changes' : 'Create strategy'}
          </Button>
        </div>
      </GlassCard>
    </>
  )
}
