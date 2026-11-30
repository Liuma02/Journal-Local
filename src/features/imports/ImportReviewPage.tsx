import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Check, ChevronLeft, ChevronRight, Download, FilePlus2, Link2, RefreshCw, RotateCcw, SearchX, SkipForward, Sparkles, Trash2 } from 'lucide-react'
import { Lightbox } from '@/components/media/Lightbox'
import { Badge, Button, ConfirmDialog, cx, EmptyState, ErrorNotice, friendlyError, GlassCard, Input, Select, Skeleton } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { commitSlide, deleteImport, getImport, originalDownloadUrl, reopenSlide, retryImport, skipSlides, type ImageChoice, type SlideWithUrls, type TradeDraft } from '@/services/imports'
import { DEFAULT_FILTERS, getTrade, listStrategies, listTrades } from '@/services/trades'
import { SCREENSHOT_STAGES, STAGE_LABELS, type ImportedFile, type ScreenshotStage, type StrategyOption, type Trade } from '@/types/domain'
import { formatDateShort, toISODate } from '@/utils/dates'
import { formatR } from '@/utils/format'
import { DirectionBadge, OutcomeBadge } from '@/features/journal/badges'
import { TradeFields } from '@/features/journal/TradeFields'
import { emptyTradeForm, validateTradeForm, type FormErrors, type TradeFormValues } from '@/features/journal/tradeForm'
import { detectDate, detectTrade } from './detect'
import { formatBytes, ImportStatusBadge } from './ImportsPage'
import { SlidePreview } from './SlidePreview'

export function ImportReviewPage() {
  const { id = '' } = useParams()
  const data = useAsync(() => getImport(id), [id])

  if (data.loading && !data.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-[460px] rounded-3xl" />
      </div>
    )
  }
  if (data.error) return <ErrorNotice error={data.error} onRetry={data.reload} />
  if (!data.data) {
    return (
      <GlassCard>
        <EmptyState icon={SearchX} title="Import not found" action={<Link to="/journal/import" className="text-sm text-accent hover:underline">Back to imports</Link>} />
      </GlassCard>
    )
  }
  return <Review file={data.data.file} slides={data.data.slides} reload={data.reload} />
}

function Review({ file, slides, reload }: { file: ImportedFile; slides: SlideWithUrls[]; reload(): void }) {
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [current, setCurrent] = useState(() => Math.max(0, slides.findIndex((s) => s.status === 'pending')))
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const strategies = useAsync(listStrategies, [])
  const [extraStrategies, setExtraStrategies] = useState<StrategyOption[]>([])
  const allStrategies = useMemo(() => [...(strategies.data ?? []), ...extraStrategies.filter((e) => !strategies.data?.some((s) => s.id === e.id))], [strategies.data, extraStrategies])

  const reviewed = slides.filter((s) => s.status !== 'pending').length
  const textOnly = slides.filter((s) => s.status === 'pending' && s.images.length === 0)
  const [confirmSkip, setConfirmSkip] = useState(false)

  // Journal decks are chronological: carry the last date seen forward (for slides like
  // "Daily chart" that have no date of their own) and remember the trade made from the
  // slides just before, so a multi-timeframe log can become one trade.
  const context = useMemo(() => buildContext(slides), [slides])

  async function skipTextOnly() {
    setBusy('Skipping…')
    try {
      await skipSlides(file.id, textOnly.map((s) => s.id))
      toast.success(`${textOnly.length} slide${textOnly.length === 1 ? '' : 's'} skipped.`)
      setConfirmSkip(false)
      // Move on to the first slide that still needs a decision.
      const next = slides.findIndex((s) => s.status === 'pending' && s.images.length > 0)
      if (next >= 0) setCurrent(next)
      reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusy(null)
    }
  }
  const slide = slides[Math.min(current, slides.length - 1)]
  const aspect = file.slide_aspect ?? 16 / 9

  const nextPending = (from: number) => {
    for (let i = 1; i <= slides.length; i++) {
      const j = (from + i) % slides.length
      if (slides[j].status === 'pending') return j
    }
    return from
  }

  async function retry() {
    if (!user) return
    setBusy('Extracting slides…')
    try {
      await retryImport(file, user.id, (step) => setBusy(step + '…'))
      reload()
    } catch (e) {
      toast.error(friendlyError(e))
      reload()
    } finally {
      setBusy(null)
    }
  }

  async function remove() {
    setBusy('Deleting…')
    try {
      await deleteImport(file.id)
      toast.success('Import deleted.')
      navigate('/journal/import', { replace: true })
    } catch (e) {
      toast.error(friendlyError(e))
      setBusy(null)
    }
  }

  return (
    <>
      <Link to="/journal/import" className="mb-3 inline-flex items-center gap-1.5 px-1 text-xs text-muted hover:text-fg">
        <ArrowLeft className="size-3.5" /> Imports
      </Link>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-semibold tracking-tight text-fg md:text-2xl">{file.original_name}</h1>
            <ImportStatusBadge status={file.status} />
          </div>
          <p className="mt-1 text-sm text-muted">
            {slides.length} slide{slides.length === 1 ? '' : 's'} · {formatBytes(file.size_bytes)} · imported {new Date(file.created_at).toLocaleDateString()}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            icon={Download}
            onClick={async () => {
              try {
                window.location.assign(await originalDownloadUrl(file))
              } catch (e) {
                toast.error(friendlyError(e))
              }
            }}
          >
            Original
          </Button>
          <Button variant="ghost" icon={Trash2} aria-label="Delete import" className="hover:text-negative" onClick={() => setConfirmDelete(true)} />
        </div>
      </div>

      {file.status === 'failed' && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-negative/30 bg-negative/10 px-4 py-3 text-sm">
          <span className="text-negative">Extraction failed{file.error_message ? `: ${file.error_message}` : '.'} The original file is safe.</span>
          <Button size="sm" variant="secondary" icon={RefreshCw} onClick={retry} loading={!!busy}>
            {busy ?? 'Retry extraction'}
          </Button>
        </div>
      )}
      {file.status === 'processing' && (
        <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm">
          <span className="text-warning">Extraction didn't finish (the page may have been closed during upload).</span>
          <Button size="sm" variant="secondary" icon={RefreshCw} onClick={retry} loading={!!busy}>
            {busy ?? 'Finish extraction'}
          </Button>
        </div>
      )}
      {file.status !== 'failed' && file.error_message && (
        <details className="mb-4 rounded-2xl border border-warning/30 bg-warning/8 px-4 py-3 text-xs text-warning">
          <summary className="cursor-pointer">
            <AlertTriangle className="mr-1.5 inline size-3.5" /> Some content couldn't be extracted
          </summary>
          <p className="mt-2 whitespace-pre-wrap text-muted">{file.error_message}</p>
        </details>
      )}

      {slides.length === 0 ? (
        <GlassCard>
          <EmptyState icon={SearchX} title="No slides extracted yet" />
        </GlassCard>
      ) : (
        <>
          <div className="mb-4 flex items-center gap-3 px-1">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-strong" role="progressbar" aria-label="Slides reviewed" aria-valuenow={reviewed} aria-valuemax={slides.length}>
              <div className="h-full bg-accent transition-all" style={{ width: `${(reviewed / slides.length) * 100}%` }} />
            </div>
            <span className="text-xs tabular text-muted">
              {reviewed}/{slides.length} reviewed
            </span>
            {textOnly.length > 0 && (
              <Button size="sm" variant="ghost" icon={SkipForward} onClick={() => setConfirmSkip(true)}>
                Skip {textOnly.length} without screenshots
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[200px_1fr]">
            {/* Slide strip */}
            <GlassCard className="hidden max-h-[calc(100dvh-220px)] overflow-y-auto p-2 lg:block">
              <ol className="space-y-2">
                {slides.map((s, i) => (
                  <li key={s.id}>
                    <button
                      onClick={() => setCurrent(i)}
                      aria-current={i === current}
                      className={cx('w-full rounded-xl p-1.5 text-left transition-colors', i === current ? 'bg-accent/14 ring-1 ring-accent/40' : 'hover:bg-surface')}
                    >
                      <SlidePreview slide={s} aspect={aspect} small />
                      <span className="mt-1 flex items-center justify-between px-0.5 text-[11px] text-muted">
                        Slide {s.slide_number}
                        <SlideStatusDot status={s.status} />
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </GlassCard>

            <div className="min-w-0 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <Button size="sm" variant="ghost" icon={ChevronLeft} disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}>
                  Previous
                </Button>
                <Select aria-label="Go to slide" className="h-9 w-auto lg:hidden" value={current} onChange={(e) => setCurrent(Number(e.target.value))}>
                  {slides.map((s, i) => (
                    <option key={s.id} value={i}>
                      Slide {s.slide_number} · {s.status === 'pending' ? 'to review' : s.status}
                    </option>
                  ))}
                </Select>
                <span className="hidden text-sm font-medium text-fg lg:inline">
                  Slide {slide.slide_number} of {slides.length}
                </span>
                <Button size="sm" variant="ghost" disabled={current >= slides.length - 1} onClick={() => setCurrent((c) => c + 1)}>
                  Next <ChevronRight className="size-4" />
                </Button>
              </div>

              <SlideReview
                // The slide list refreshes just after a save; re-key when the previous trade
                // link arrives so the "same trade as the previous slide" suggestion applies.
                key={`${slide.id}:${context[Math.min(current, slides.length - 1)]?.previous?.tradeId ?? ''}`}
                importId={file.id}
                slide={slide}
                context={context[Math.min(current, slides.length - 1)]}
                aspect={aspect}
                strategies={allStrategies}
                onStrategyCreated={(s) => setExtraStrategies((x) => [...x, s])}
                onDone={() => {
                  reload()
                  setCurrent((c) => nextPending(c))
                }}
                onReopened={reload}
              />
            </div>
          </div>
        </>
      )}

      <ConfirmDialog open={confirmSkip} title={`Skip ${textOnly.length} slide${textOnly.length === 1 ? '' : 's'} without screenshots?`} confirmLabel="Skip slides" busy={busy === 'Skipping…'} onConfirm={skipTextOnly} onClose={() => setConfirmSkip(false)}>
        These are usually title, section or summary slides. They stay in the stored original, and you can review any of them again later.
      </ConfirmDialog>
      <ConfirmDialog open={confirmDelete} title="Delete this import?" busy={busy === 'Deleting…'} onConfirm={remove} onClose={() => setConfirmDelete(false)}>
        The stored original and its extracted slides are permanently deleted. Trades and screenshots you already created from it stay in your journal.
      </ConfirmDialog>
    </>
  )
}

function SlideStatusDot({ status }: { status: SlideWithUrls['status'] }) {
  if (status === 'linked') return <Check className="size-3.5 text-positive" aria-label="Added to journal" />
  if (status === 'skipped') return <SkipForward className="size-3.5 text-subtle" aria-label="Skipped" />
  return <span className="size-2 rounded-full bg-accent" aria-label="To review" />
}

type Mode = 'new' | 'existing' | 'skip'

function buildContext(slides: SlideWithUrls[]): SlideContext[] {
  const out: SlideContext[] = []
  let lastDate: string | null = null
  for (const [i, s] of slides.entries()) {
    const fallbackYear = lastDate ? Number(lastDate.slice(0, 4)) : undefined
    let previous: SlideContext['previous'] = null
    for (let j = i - 1; j >= Math.max(0, i - 8); j--) {
      if (slides[j].status === 'linked' && slides[j].trade_id) {
        previous = { tradeId: slides[j].trade_id!, slideNumber: slides[j].slide_number, adjacent: j === i - 1 }
        break
      }
    }
    out.push({ carriedDate: lastDate, fallbackYear, previous })
    const own = detectDate([s.title, s.body_text, s.notes_text].filter(Boolean).join('\n'), fallbackYear)
    if (own) lastDate = own
  }
  return out
}

interface SlideContext {
  /** Most recent date detected on an earlier slide. */
  carriedDate: string | null
  fallbackYear?: number
  /** Nearest earlier slide that was turned into (or added to) a trade. */
  previous: { tradeId: string; slideNumber: number; adjacent: boolean } | null
}

function SlideReview({
  importId,
  slide,
  context,
  aspect,
  strategies,
  onStrategyCreated,
  onDone,
  onReopened,
}: {
  importId: string
  slide: SlideWithUrls
  context: SlideContext
  aspect: number
  strategies: StrategyOption[]
  onStrategyCreated(s: StrategyOption): void
  onDone(): void
  onReopened(): void
}) {
  const { user, profile } = useAuth()
  const toast = useToast()
  const currency = profile?.base_currency ?? 'USD'
  const text = [slide.title, slide.body_text, slide.notes_text].filter(Boolean).join('\n')
  const detected = useMemo(() => {
    const d = detectTrade(text, { fallbackYear: context.fallbackYear })
    if (!d.values.trade_date && context.carriedDate) {
      return { values: { ...d.values, trade_date: context.carriedDate }, found: [...d.found, `date ${context.carriedDate} (from an earlier slide)`] }
    }
    return d
  }, [text, context])

  const [today] = useState(() => toISODate(new Date()))
  const baseDraft = useMemo<TradeFormValues>(() => {
    const analysis = [slide.title, slide.body_text, slide.notes_text ? `Speaker notes:\n${slide.notes_text}` : null].filter(Boolean).join('\n\n')
    return { ...emptyTradeForm(today), ...detected.values, analysis }
  }, [detected, slide, today])

  // A slide with screenshots but no date of its own, right after a slide that became a trade,
  // is most likely another timeframe of that same trade.
  const suggestAttach = !!context.previous?.adjacent && slide.images.length > 0 && !/\d{4}|\b\d{1,2}(st|nd|rd|th)\b/i.test(text)
  const [mode, setMode] = useState<Mode>(suggestAttach ? 'existing' : 'new')
  const suggested = useAsync(() => (context.previous ? getTrade(context.previous.tradeId) : Promise.resolve(null)), [context.previous?.tradeId])
  const [pickedManually, setPickedManually] = useState(false)
  const [choices, setChoices] = useState<Record<string, { include: boolean; stage: ScreenshotStage; caption: string }>>(() =>
    Object.fromEntries(slide.images.map((img, i) => [img.storage_path, { include: true, stage: slide.images.length > 1 && i === 0 ? 'pre_trade' : 'entry', caption: '' }])),
  )
  const [separate, setSeparate] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, TradeFormValues>>({})
  const [errors, setErrors] = useState<Record<string, FormErrors>>({})
  const clientRefs = useRef<Record<string, string>>({})
  const [picked, setPicked] = useState<Trade | null>(null)
  const existing = pickedManually ? picked : (suggested.data ?? null)
  const setExisting = (t: Trade | null) => {
    setPickedManually(true)
    setPicked(t)
  }
  const [saving, setSaving] = useState(false)
  const [viewer, setViewer] = useState<number | null>(null)

  const included = slide.images.filter((i) => choices[i.storage_path]?.include)
  const highlight = new Set(included.map((i) => i.storage_path))
  // Draft keys: one shared draft, or one per included screenshot when separating.
  const draftKeys = separate && included.length > 1 ? included.map((i) => i.storage_path) : ['all']
  const draftFor = (k: string) => drafts[k] ?? baseDraft
  const refFor = (k: string) => (clientRefs.current[k] ??= crypto.randomUUID())

  const imageChoice = (img: SlideWithUrls['images'][number]): ImageChoice => ({ ref: img, stage: choices[img.storage_path].stage, caption: choices[img.storage_path].caption })

  async function save() {
    if (!user) return
    let decision: Parameters<typeof commitSlide>[2]
    if (mode === 'skip') decision = { kind: 'skip' }
    else if (mode === 'existing') {
      if (!existing) return toast.error('Choose the trade to add these screenshots to.')
      decision = { kind: 'existing', tradeId: existing.id, images: included.map(imageChoice) }
    } else {
      const out: TradeDraft[] = []
      const errs: Record<string, FormErrors> = {}
      for (const k of draftKeys) {
        const { input, errors } = validateTradeForm(draftFor(k))
        if (!input) errs[k] = errors
        else out.push({ clientRef: refFor(k), input, images: k === 'all' ? included.map(imageChoice) : included.filter((i) => i.storage_path === k).map(imageChoice) })
      }
      setErrors(errs)
      if (Object.keys(errs).length) return toast.error('Please fix the highlighted fields before saving.')
      decision = { kind: 'new', drafts: out }
    }
    setSaving(true)
    try {
      const res = await commitSlide(importId, slide, decision, user.id)
      res.warnings.forEach((w) => toast.info(w))
      toast.success(mode === 'skip' ? `Slide ${slide.slide_number} skipped.` : mode === 'existing' ? (res.attached ? `${res.attached} screenshot${res.attached === 1 ? '' : 's'} added to the trade.` : `Slide ${slide.slide_number} linked to the trade.`) : `${res.tradeIds.length} trade${res.tradeIds.length === 1 ? '' : 's'} added to your journal.`)
      onDone()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setSaving(false)
    }
  }

  async function reopen() {
    try {
      await reopenSlide(importId, slide.id)
      onReopened()
    } catch (e) {
      toast.error(friendlyError(e))
    }
  }

  const lightbox =
    viewer != null ? (
      <Lightbox items={slide.images.map((i) => ({ url: i.url, label: `Slide ${slide.slide_number} · ${i.name}` }))} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} />
    ) : null

  return (
    <>
      <GlassCard className="space-y-4 p-4 md:p-5">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <SlidePreview slide={slide} aspect={aspect} onOpen={setViewer} highlight={slide.status === 'pending' && mode !== 'skip' ? highlight : undefined} />
          <div className="min-w-0 space-y-3 text-sm">
            <TextBlock label="Title" text={slide.title} />
            <TextBlock label="Slide text" text={slide.body_text} />
            <TextBlock label="Speaker notes" text={slide.notes_text} />
            {detected.found.length > 0 && slide.status === 'pending' && (
              <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                <Sparkles className="size-3.5 text-accent" /> Detected:
                {detected.found.map((f) => (
                  <Badge key={f} tone="accent">
                    {f}
                  </Badge>
                ))}
              </p>
            )}
          </div>
        </div>

        {slide.status !== 'pending' ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
            <p className="text-sm text-fg">
              {slide.status === 'skipped' ? (
                'Skipped: not added to your journal.'
              ) : slide.trade_id ? (
                <>
                  Added to your journal.{' '}
                  <Link to={`/journal/${slide.trade_id}`} className="text-accent hover:underline">
                    Open trade
                  </Link>
                </>
              ) : (
                'Added to your journal (the trade has since been deleted).'
              )}
            </p>
            <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reopen}>
              Review again
            </Button>
          </div>
        ) : (
          <>
            {slide.images.length > 0 && mode !== 'skip' && (
              <div>
                <p className="mb-2 text-xs font-medium text-muted">Screenshots on this slide: choose which to keep and label each one</p>
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {slide.images.map((img, i) => {
                    const c = choices[img.storage_path]
                    const set = (p: Partial<typeof c>) => setChoices((all) => ({ ...all, [img.storage_path]: { ...c, ...p } }))
                    return (
                      <li key={img.storage_path} className={cx('flex gap-2 rounded-2xl border p-2', c.include ? 'border-accent/40 bg-accent/6' : 'border-line bg-surface opacity-70')}>
                        <button type="button" onClick={() => setViewer(i)} className="h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-black/40" aria-label={`Open ${img.name}`}>
                          {img.url && <img src={img.url} alt={img.name} className="size-full object-contain" />}
                        </button>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <label className="flex items-center gap-2 text-xs text-fg">
                            <input type="checkbox" checked={c.include} onChange={(e) => set({ include: e.target.checked })} className="accent-[var(--tj-accent)]" />
                            <span className="truncate">{img.name}</span>
                          </label>
                          <Select aria-label="Stage" className="h-8 rounded-xl text-xs" value={c.stage} disabled={!c.include} onChange={(e) => set({ stage: e.target.value as ScreenshotStage })}>
                            {SCREENSHOT_STAGES.map((s) => (
                              <option key={s} value={s}>
                                {STAGE_LABELS[s]}
                              </option>
                            ))}
                          </Select>
                          <Input aria-label="Caption" placeholder="Caption" maxLength={500} className="h-8 rounded-xl text-xs" value={c.caption} disabled={!c.include} onChange={(e) => set({ caption: e.target.value })} />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}

            <div role="radiogroup" aria-label="What to do with this slide" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <ModeButton active={mode === 'new'} icon={FilePlus2} title="Create new trade" text="Turn this slide into a journal entry" onClick={() => setMode('new')} />
              <ModeButton active={mode === 'existing'} icon={Link2} title="Add to existing trade" text="Attach the screenshots to a trade" onClick={() => setMode('existing')} disabled={slide.images.length === 0} />
              <ModeButton active={mode === 'skip'} icon={SkipForward} title="Skip slide" text="Leave it out of the journal" onClick={() => setMode('skip')} />
            </div>

            {mode === 'new' && (
              <div className="space-y-4">
                {included.length > 1 && (
                  <div role="radiogroup" aria-label="Screenshots" className="flex flex-wrap gap-2 text-xs">
                    <ChipRadio active={!separate} onClick={() => setSeparate(false)}>
                      Keep together: one trade with {included.length} screenshots
                    </ChipRadio>
                    <ChipRadio active={separate} onClick={() => setSeparate(true)}>
                      Separate: one trade per screenshot ({included.length} trades)
                    </ChipRadio>
                  </div>
                )}
                {draftKeys.map((k, i) => {
                  const img = k === 'all' ? null : slide.images.find((x) => x.storage_path === k)
                  return (
                    <details key={k} open={i === 0 || !!errors[k]} className="rounded-2xl border border-line bg-surface/50 p-4">
                      <summary className="cursor-pointer text-sm font-medium text-fg">
                        {img ? `Trade ${i + 1} · ${img.name}` : 'Trade details'}
                        <span className="ml-2 text-xs font-normal text-muted">pre-filled from the slide; check and edit before saving</span>
                        {errors[k] && <span className="ml-2 text-xs text-negative">needs attention</span>}
                      </summary>
                      <div className="mt-4">
                        <TradeFields
                          idPrefix={`s${slide.slide_number}-${i}`}
                          values={draftFor(k)}
                          errors={errors[k] ?? {}}
                          onChange={(p) => setDrafts((d) => ({ ...d, [k]: { ...draftFor(k), ...p } }))}
                          strategies={strategies}
                          onStrategyCreated={onStrategyCreated}
                          currency={currency}
                        />
                      </div>
                    </details>
                  )
                })}
              </div>
            )}

            {mode === 'existing' && (
              <TradePicker
                selected={existing}
                onSelect={setExisting}
                hint={detected.values}
                suggestion={suggested.data && context.previous ? { trade: suggested.data, label: `From slide ${context.previous.slideNumber}` } : null}
              />
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
              {mode !== 'skip' && slide.images.length > 0 && included.length === 0 && <p className="mr-auto text-xs text-warning">No screenshots selected: only the text will be used.</p>}
              <Button onClick={save} loading={saving} icon={mode === 'skip' ? SkipForward : Check} variant={mode === 'skip' ? 'secondary' : 'primary'} disabled={mode === 'existing' && (!existing || included.length === 0)}>
                {mode === 'skip' ? 'Skip this slide' : mode === 'existing' ? `Add ${included.length} screenshot${included.length === 1 ? '' : 's'} to trade` : 'Save to journal'}
              </Button>
            </div>
          </>
        )}
      </GlassCard>
      {lightbox}
    </>
  )
}

function TextBlock({ label, text }: { label: string; text: string | null }) {
  if (!text) return null
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 max-h-40 overflow-y-auto leading-relaxed whitespace-pre-wrap text-fg">{text}</p>
    </div>
  )
}

function ModeButton({ active, icon: Icon, title, text, onClick, disabled }: { active: boolean; icon: typeof Check; title: string; text: string; onClick(): void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'flex items-start gap-3 rounded-2xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        active ? 'border-accent/50 bg-accent/10' : 'border-line bg-surface hover:border-line-strong',
      )}
    >
      <Icon className={cx('mt-0.5 size-4 shrink-0', active ? 'text-accent' : 'text-muted')} />
      <span>
        <span className="block text-sm font-medium text-fg">{title}</span>
        <span className="block text-xs text-muted">{text}</span>
      </span>
    </button>
  )
}

function ChipRadio({ active, onClick, children }: { active: boolean; onClick(): void; children: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={active} onClick={onClick} className={cx('rounded-full border px-3 py-1.5 transition-colors', active ? 'border-accent/50 bg-accent/14 text-accent' : 'border-line text-muted hover:text-fg')}>
      {children}
    </button>
  )
}

function TradePicker({
  selected,
  onSelect,
  hint,
  suggestion,
}: {
  selected: Trade | null
  onSelect(t: Trade | null): void
  hint: Partial<TradeFormValues>
  suggestion: { trade: Trade; label: string } | null
}) {
  const [query, setQuery] = useState(suggestion ? '' : (hint.pair ?? ''))
  const [debounced, setDebounced] = useState(query)
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query), 250)
    return () => window.clearTimeout(t)
  }, [query])
  const results = useAsync(() => listTrades({ ...DEFAULT_FILTERS, search: debounced }, 0, 8), [debounced])

  return (
    <div className="space-y-2">
      <Input aria-label="Find a trade" placeholder="Search by pair or text, e.g. EURUSD" value={query} onChange={(e) => setQuery(e.target.value)} />
      {results.error && <ErrorNotice error={results.error} onRetry={results.reload} />}
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
        {suggestion && <PickerRow trade={suggestion.trade} label={suggestion.label} selected={selected?.id === suggestion.trade.id} onClick={() => onSelect(selected?.id === suggestion.trade.id ? null : suggestion.trade)} />}
        {results.data?.rows
          .filter((t) => t.id !== suggestion?.trade.id)
          .map((t) => (
            <PickerRow key={t.id} trade={t} selected={selected?.id === t.id} onClick={() => onSelect(selected?.id === t.id ? null : t)} />
          ))}
        {results.data && results.data.rows.length === 0 && !suggestion && <li className="px-4 py-3 text-xs text-muted">No matching trades.</li>}
      </ul>
    </div>
  )
}

function PickerRow({ trade: t, selected, onClick, label }: { trade: Trade; selected: boolean; onClick(): void; label?: string }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        className={cx('flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm', selected ? 'bg-accent/12' : 'hover:bg-surface')}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selected && <Check className="size-4 shrink-0 text-accent" />}
          <span className="font-medium text-fg">{t.pair}</span>
          <DirectionBadge direction={t.direction} />
          <OutcomeBadge outcome={t.outcome} />
          <span className="truncate text-xs text-muted">{formatDateShort(t.trade_date)}</span>
          {label && <Badge tone="accent">{label}</Badge>}
        </span>
        <span className="text-xs tabular text-muted">{formatR(t.result_r)}</span>
      </button>
    </li>
  )
}
