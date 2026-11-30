import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, FileStack, MessageSquare, Pencil, SearchX, Target, Trash2, TrendingUp, X } from 'lucide-react'
import { Badge, Button, CardHeader, ConfirmDialog, cx, EmptyState, ErrorNotice, friendlyError, GlassCard, Skeleton, Textarea } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { addTradeNote, deleteTradeNote, listTradeNotes, updateTradeNote } from '@/services/notes'
import { deleteTrade, getTrade, listStrategies } from '@/services/trades'
import { ADHERENCE_LABELS, SESSION_LABELS, type Trade, type TradeNote } from '@/types/domain'
import { formatDateLong } from '@/utils/dates'
import { formatMoney, formatPrice, formatR, toneOf } from '@/utils/format'
import { DirectionBadge, OutcomeBadge } from './badges'
import { ScreenshotManager } from './ScreenshotManager'
import { formatDuration } from './tradeForm'

export function TradeDetailPage() {
  const { id = '' } = useParams()
  const trade = useAsync(() => getTrade(id), [id])

  if (trade.loading && !trade.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-56 rounded-3xl" />
          <Skeleton className="h-56 rounded-3xl" />
        </div>
      </div>
    )
  }
  if (trade.error) return <ErrorNotice error={trade.error} onRetry={trade.reload} />
  if (!trade.data) {
    return (
      <GlassCard>
        <EmptyState icon={SearchX} title="Trade not found" action={<Link to="/journal" className="text-sm text-accent hover:underline">Back to journal</Link>}>
          It may have been deleted.
        </EmptyState>
      </GlassCard>
    )
  }
  return <TradeDetail trade={trade.data} />
}

function TradeDetail({ trade: t }: { trade: Trade }) {
  const { profile } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const currency = profile?.base_currency ?? 'USD'
  const strategies = useAsync(listStrategies, [])
  const strategy = strategies.data?.find((s) => s.id === t.strategy_id)
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)

  async function remove() {
    setDeleting(true)
    try {
      await deleteTrade(t.id)
      toast.success('Trade deleted.')
      navigate('/journal', { replace: true })
    } catch (e) {
      toast.error(friendlyError(e))
      setDeleting(false)
    }
  }

  return (
    <>
      <Link to="/journal" className="mb-3 inline-flex items-center gap-1.5 px-1 text-xs text-muted hover:text-fg">
        <ArrowLeft className="size-3.5" /> Journal
      </Link>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4 px-1">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-fg md:text-[28px]">{t.pair}</h1>
            <DirectionBadge direction={t.direction} />
            <OutcomeBadge outcome={t.outcome} />
          </div>
          <p className="mt-1 text-sm text-muted">
            {formatDateLong(t.trade_date)}
            {t.entry_time && ` · ${t.entry_time.slice(0, 5)}`}
            {t.session && ` · ${SESSION_LABELS[t.session]}`}
            {strategy && ` · ${strategy.name}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => navigate(`/mistakes?new=1&trade=${t.id}&date=${t.trade_date}`)}>
            Log a mistake
          </Button>
          <Button variant="secondary" icon={Pencil} onClick={() => navigate(`/journal/${t.id}/edit`)}>
            Edit
          </Button>
          <Button variant="danger" icon={Trash2} onClick={() => setConfirming(true)}>
            Delete
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GlassCard>
          <CardHeader icon={Target} title="Plan" subtitle="Planned before entry" />
          <Facts>
            <Fact label="Entry price" value={formatPrice(t.entry_price, t.pair)} />
            <Fact label="Stop-loss" value={formatPrice(t.stop_loss, t.pair)} />
            <Fact label="Take-profit" value={formatPrice(t.take_profit, t.pair)} />
            <Fact label="Position size" value={t.position_size == null ? '—' : `${t.position_size} lots`} />
            <Fact label="Risk" value={t.risk_percent == null ? '—' : `${t.risk_percent}%`} />
            <Fact label="Risk amount" value={formatMoney(t.risk_amount, currency)} />
            <Fact label="Planned R:R" value={t.planned_rr == null ? '—' : `1:${t.planned_rr}`} />
          </Facts>
        </GlassCard>
        <GlassCard>
          <CardHeader icon={TrendingUp} title="Result" subtitle="What actually happened" />
          <Facts>
            <Fact label="Profit / loss" value={formatMoney(t.pnl, currency, { sign: true })} tone={toneOf(t.pnl)} big />
            <Fact label="Result" value={formatR(t.result_r)} tone={toneOf(t.result_r)} big />
            <Fact label="Exit price" value={formatPrice(t.exit_price, t.pair)} />
            <Fact label="Fees" value={formatMoney(t.fees, currency)} />
            <Fact label="Exit" value={t.exit_date || t.exit_time ? `${t.exit_date ? formatDateLong(t.exit_date) : 'Same day'}${t.exit_time ? ` · ${t.exit_time.slice(0, 5)}` : ''}` : '—'} />
            <Fact label="Duration" value={formatDuration(t.duration_minutes)} />
          </Facts>
        </GlassCard>

        <GlassCard className="lg:col-span-2">
          <CardHeader title="Review" subtitle="Reflection and lessons" />
          <div className="grid gap-5 px-5 pb-5 md:grid-cols-2">
            <div className="space-y-3">
              <Facts inline>
                <Fact label="Emotional state" value={t.emotional_state ?? '—'} />
                <Fact
                  label="Rule adherence"
                  value={t.rule_adherence ? ADHERENCE_LABELS[t.rule_adherence] : '—'}
                  tone={t.rule_adherence === 'followed' ? 'positive' : t.rule_adherence === 'broken' ? 'negative' : undefined}
                />
              </Facts>
              {t.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {t.tags.map((tag) => (
                    <Badge key={tag}>{tag}</Badge>
                  ))}
                </div>
              )}
              {t.source_import_id && (
                <Link to={`/journal/import/${t.source_import_id}`} className="inline-flex items-center gap-1.5 text-xs text-accent hover:underline">
                  <FileStack className="size-3.5" /> Created from a PowerPoint import
                </Link>
              )}
            </div>
            <div className="space-y-4">
              <Prose label="Trade analysis" text={t.analysis} />
              <Prose label="Lessons learned" text={t.lessons} />
            </div>
          </div>
        </GlassCard>

        <div className="lg:col-span-2">
          <ScreenshotManager tradeId={t.id} />
        </div>
        <div className="lg:col-span-2">
          <Notes tradeId={t.id} />
        </div>
      </div>

      <ConfirmDialog open={confirming} title={`Delete this ${t.pair} trade?`} busy={deleting} onConfirm={remove} onClose={() => setConfirming(false)}>
        The trade, its notes and its screenshots are permanently deleted. This can't be undone.
      </ConfirmDialog>
    </>
  )
}

function Facts({ children, inline }: { children: ReactNode; inline?: boolean }) {
  return <dl className={cx('grid grid-cols-2 gap-x-6 gap-y-3', inline ? '' : 'px-5 pb-5 sm:grid-cols-3')}>{children}</dl>
}

function Fact({ label, value, tone, big }: { label: string; value: string; tone?: 'positive' | 'negative' | 'neutral'; big?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={cx('tabular truncate', big ? 'text-lg font-semibold' : 'text-sm', tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-negative' : 'text-fg')}>{value}</dd>
    </div>
  )
}

function Prose({ label, text }: { label: string; text: string | null }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className={cx('mt-1 text-sm leading-relaxed whitespace-pre-wrap', text ? 'text-fg' : 'text-subtle')}>{text || 'Nothing written yet.'}</p>
    </div>
  )
}

function Notes({ tradeId }: { tradeId: string }) {
  const toast = useToast()
  const notes = useAsync(() => listTradeNotes(tradeId), [tradeId])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null)
  const [pendingDelete, setPendingDelete] = useState<TradeNote | null>(null)

  async function add() {
    if (!draft.trim()) return
    setBusy(true)
    try {
      await addTradeNote(tradeId, draft)
      setDraft('')
      notes.reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  async function saveEdit() {
    if (!editing || !editing.body.trim()) return
    try {
      await updateTradeNote(editing.id, editing.body)
      setEditing(null)
      notes.reload()
    } catch (e) {
      toast.error(friendlyError(e))
    }
  }

  async function remove() {
    if (!pendingDelete) return
    setBusy(true)
    try {
      await deleteTradeNote(pendingDelete.id)
      setPendingDelete(null)
      notes.reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassCard>
      <CardHeader icon={MessageSquare} title="Notes & comments" subtitle="Timestamped follow-ups on this trade" />
      <div className="space-y-3 px-5 pb-5">
        {notes.error && <ErrorNotice error={notes.error} onRetry={notes.reload} />}
        {notes.data?.map((n) => (
          <div key={n.id} className="rounded-2xl border border-line bg-surface px-4 py-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              <time className="text-[11px] text-subtle" dateTime={n.created_at}>
                {new Date(n.created_at).toLocaleString()}
                {n.updated_at !== n.created_at && ' · edited'}
              </time>
              {editing?.id !== n.id && (
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" icon={Pencil} aria-label="Edit note" onClick={() => setEditing({ id: n.id, body: n.body })} />
                  <Button size="sm" variant="ghost" icon={Trash2} aria-label="Delete note" className="hover:text-negative" onClick={() => setPendingDelete(n)} />
                </div>
              )}
            </div>
            {editing?.id === n.id ? (
              <div className="space-y-2">
                <Textarea aria-label="Edit note" value={editing.body} maxLength={20000} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" icon={X} onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                  <Button size="sm" icon={Check} onClick={saveEdit} disabled={!editing.body.trim()}>
                    Save
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm leading-relaxed whitespace-pre-wrap text-fg">{n.body}</p>
            )}
          </div>
        ))}
        {notes.data?.length === 0 && <p className="text-xs text-muted">No notes yet.</p>}
        <div className="space-y-2">
          <Textarea aria-label="New note" placeholder="Add a note or comment" value={draft} maxLength={20000} onChange={(e) => setDraft(e.target.value)} className="min-h-20" />
          <div className="flex justify-end">
            <Button size="sm" onClick={add} loading={busy && !pendingDelete} disabled={!draft.trim()}>
              Add note
            </Button>
          </div>
        </div>
      </div>
      <ConfirmDialog open={!!pendingDelete} title="Delete this note?" busy={busy} onConfirm={remove} onClose={() => setPendingDelete(null)}>
        This can't be undone.
      </ConfirmDialog>
    </GlassCard>
  )
}
