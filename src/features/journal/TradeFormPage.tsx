import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, SearchX, X } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Dropzone } from '@/components/media/Dropzone'
import { Button, EmptyState, ErrorNotice, friendlyError, GlassCard, Select, Skeleton } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { IMAGE_ACCEPT, uploadTradeImage, validateImageFile } from '@/services/screenshots'
import { createTrade, getTrade, listStrategies, updateTrade } from '@/services/trades'
import { SCREENSHOT_STAGES, STAGE_LABELS, type ScreenshotStage, type StrategyOption } from '@/types/domain'
import { toISODate } from '@/utils/dates'
import { TradeFields } from './TradeFields'
import { emptyTradeForm, formFromTrade, validateTradeForm, type FormErrors, type TradeFormValues } from './tradeForm'

interface QueuedImage {
  key: string
  file: File
  stage: ScreenshotStage
  preview: string
}

export function TradeFormPage() {
  const { id } = useParams()
  const editing = !!id
  const existing = useAsync(() => (id ? getTrade(id) : Promise.resolve(null)), [id])
  const [today] = useState(() => toISODate(new Date()))

  if (editing && existing.loading) return <FormSkeleton />
  if (editing && existing.error) return <ErrorNotice error={existing.error} onRetry={existing.reload} />
  if (editing && !existing.data) {
    return (
      <GlassCard>
        <EmptyState icon={SearchX} title="Trade not found" action={<Link to="/journal" className="text-sm text-accent hover:underline">Back to journal</Link>}>
          It may have been deleted.
        </EmptyState>
      </GlassCard>
    )
  }
  return <TradeForm key={id ?? 'new'} initial={existing.data ? formFromTrade(existing.data) : emptyTradeForm(today)} tradeId={id} />
}

function TradeForm({ initial, tradeId }: { initial: TradeFormValues; tradeId?: string }) {
  const { user, profile } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<FormErrors>({})
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [queue, setQueue] = useState<QueuedImage[]>([])
  const strategies = useAsync(listStrategies, [])
  const [extraStrategies, setExtraStrategies] = useState<StrategyOption[]>([])
  // One idempotency key per form session: a retried save never creates a second trade.
  const clientRef = useRef(crypto.randomUUID())
  const allStrategies = useMemo(() => [...(strategies.data ?? []), ...extraStrategies.filter((e) => !strategies.data?.some((s) => s.id === e.id))], [strategies.data, extraStrategies])

  // Revoke preview URLs on unmount only (removing an item revokes its own URL).
  const queueRef = useRef(queue)
  useEffect(() => {
    queueRef.current = queue
  }, [queue])
  useEffect(() => () => queueRef.current.forEach((q) => URL.revokeObjectURL(q.preview)), [])

  async function addFiles(files: File[]) {
    const accepted: QueuedImage[] = []
    for (const file of files) {
      try {
        await validateImageFile(file)
        accepted.push({ key: crypto.randomUUID(), file, stage: 'entry', preview: URL.createObjectURL(file) })
      } catch (e) {
        toast.error(friendlyError(e))
      }
    }
    setQueue((q) => [...q, ...accepted])
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const { input, errors } = validateTradeForm(values)
    setErrors(errors)
    if (!input) {
      setFormError('Please fix the highlighted fields.')
      document.querySelector('[aria-invalid="true"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      const trade = tradeId ? await updateTrade(tradeId, input) : await createTrade({ ...input, client_ref: clientRef.current, source_import_id: null })
      let failed = 0
      for (const [i, q] of queue.entries()) {
        try {
          await uploadTradeImage(q.file, { userId: user!.id, tradeId: trade.id, stage: q.stage, position: i })
        } catch {
          failed++
        }
      }
      if (failed) toast.error(`${failed} screenshot${failed === 1 ? '' : 's'} failed to upload. You can add them again on the trade page.`)
      toast.success(tradeId ? 'Trade updated.' : 'Trade saved.')
      navigate(`/journal/${trade.id}`, { replace: true })
    } catch (err) {
      setFormError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  const back = tradeId ? `/journal/${tradeId}` : '/journal'
  return (
    <>
      <Link to={back} className="mb-3 inline-flex items-center gap-1.5 px-1 text-xs text-muted hover:text-fg">
        <ArrowLeft className="size-3.5" /> {tradeId ? 'Back to trade' : 'Back to journal'}
      </Link>
      <PageHeader title={tradeId ? 'Edit trade' : 'New trade'} description="Fields marked * are required. Everything else can be filled in later." />
      <form onSubmit={submit} noValidate className="space-y-4">
        <GlassCard className="p-5">
          {strategies.error && <p className="mb-4 text-xs text-warning">Strategies couldn't be loaded: {friendlyError(strategies.error)}</p>}
          <TradeFields
            values={values}
            errors={errors}
            onChange={(p) => setValues((v) => ({ ...v, ...p }))}
            strategies={allStrategies}
            onStrategyCreated={(s) => setExtraStrategies((x) => [...x, s])}
            currency={profile?.base_currency ?? 'USD'}
          />
        </GlassCard>

        {!tradeId && (
          <GlassCard className="space-y-3 p-5">
            <div>
              <p className="text-sm font-semibold text-fg">Screenshots</p>
              <p className="text-xs text-muted">Uploaded when you save. You can add, reorder and caption more on the trade page.</p>
            </div>
            <Dropzone accept={IMAGE_ACCEPT} onFiles={addFiles} compact camera title="Drop screenshots here or click to choose" hint="PNG, JPG or WEBP · up to 15 MB each" />
            {queue.length > 0 && (
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {queue.map((q) => (
                  <li key={q.key} className="overflow-hidden rounded-2xl border border-line bg-surface">
                    <div className="relative aspect-video bg-black/30">
                      <img src={q.preview} alt={q.file.name} className="size-full object-contain" />
                      <button
                        type="button"
                        aria-label={`Remove ${q.file.name}`}
                        onClick={() => {
                          URL.revokeObjectURL(q.preview)
                          setQueue((all) => all.filter((x) => x.key !== q.key))
                        }}
                        className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                    <Select
                      aria-label="Stage"
                      className="h-9 rounded-none border-0 border-t text-xs"
                      value={q.stage}
                      onChange={(e) => setQueue((all) => all.map((x) => (x.key === q.key ? { ...x, stage: e.target.value as ScreenshotStage } : x)))}
                    >
                      {SCREENSHOT_STAGES.map((s) => (
                        <option key={s} value={s}>
                          {STAGE_LABELS[s]}
                        </option>
                      ))}
                    </Select>
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>
        )}

        <div className="safe-bottom sticky bottom-24 z-10 md:bottom-4">
          <div className="glass-strong flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
            <p className="min-w-0 text-xs text-negative" role="alert">
              {formError}
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => navigate(back)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                {tradeId ? 'Save changes' : 'Save trade'}
              </Button>
            </div>
          </div>
        </div>
      </form>
    </>
  )
}

function FormSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-[480px] w-full rounded-3xl" />
    </div>
  )
}
