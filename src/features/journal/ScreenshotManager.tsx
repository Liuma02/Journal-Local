import { useState } from 'react'
import { ArrowLeft, ArrowRight, Expand, ImageIcon, Trash2 } from 'lucide-react'
import { Dropzone } from '@/components/media/Dropzone'
import { Lightbox } from '@/components/media/Lightbox'
import { Badge, Button, CardHeader, ConfirmDialog, cx, ErrorNotice, friendlyError, GlassCard, Input, Select, Skeleton } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { deleteTradeImage, IMAGE_ACCEPT, listTradeImages, reorderTradeImages, updateTradeImage, uploadTradeImage } from '@/services/screenshots'
import { SCREENSHOT_STAGES, STAGE_LABELS, type ScreenshotStage, type TradeImage } from '@/types/domain'

export function ScreenshotManager({ tradeId }: { tradeId: string }) {
  const { user } = useAuth()
  const toast = useToast()
  const images = useAsync(() => listTradeImages(tradeId), [tradeId])
  const [local, setLocal] = useState<TradeImage[] | null>(null)
  const [stage, setStage] = useState<ScreenshotStage>('entry')
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null)
  const [viewer, setViewer] = useState<number | null>(null)
  const [pendingDelete, setPendingDelete] = useState<TradeImage | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)

  // `local` holds optimistic edits; it is dropped whenever fresh data arrives.
  const list = local ?? images.data ?? []
  const reload = () => {
    setLocal(null)
    images.reload()
  }

  async function upload(files: File[]) {
    if (!user) return
    setUploading({ done: 0, total: files.length })
    const failures: string[] = []
    let position = list.length
    for (const f of files) {
      try {
        await uploadTradeImage(f, { userId: user.id, tradeId, stage, position: position++ })
      } catch (e) {
        failures.push(friendlyError(e))
      }
      setUploading((u) => u && { ...u, done: u.done + 1 })
    }
    setUploading(null)
    const ok = files.length - failures.length
    if (ok) toast.success(`${ok} screenshot${ok === 1 ? '' : 's'} uploaded.`)
    failures.forEach((m) => toast.error(m))
    reload()
  }

  async function move(from: number, to: number) {
    if (to < 0 || to >= list.length || from === to) return
    const next = [...list]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    setLocal(next.map((img, i) => ({ ...img, position: i })))
    try {
      await reorderTradeImages(next.map((i) => i.id))
    } catch (e) {
      toast.error(friendlyError(e))
      reload()
    }
  }

  async function patch(img: TradeImage, p: { caption?: string | null; stage?: ScreenshotStage }) {
    setLocal(list.map((i) => (i.id === img.id ? { ...i, ...p } : i)))
    try {
      await updateTradeImage(img.id, p)
    } catch (e) {
      toast.error(friendlyError(e))
      reload()
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleting(true)
    try {
      await deleteTradeImage(pendingDelete)
      toast.success('Screenshot deleted.')
      setPendingDelete(null)
      reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <GlassCard>
      <CardHeader icon={ImageIcon} title="Screenshots" subtitle={list.length ? `${list.length} attached · private, shown via signed links` : 'Private to your account'} />
      <div className="space-y-4 px-5 pb-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-stretch">
          <Dropzone
            accept={IMAGE_ACCEPT}
            onFiles={upload}
            disabled={!!uploading}
            compact
            camera
            title={uploading ? `Uploading ${uploading.done + 1} of ${uploading.total}…` : 'Drop screenshots here or click to choose'}
            hint="PNG, JPG or WEBP · up to 15 MB each"
          />
          <label className="flex flex-col justify-center gap-1.5 text-xs text-muted sm:w-48">
            Stage for new uploads
            <Select value={stage} onChange={(e) => setStage(e.target.value as ScreenshotStage)}>
              {SCREENSHOT_STAGES.map((s) => (
                <option key={s} value={s}>
                  {STAGE_LABELS[s]}
                </option>
              ))}
            </Select>
          </label>
        </div>

        {images.error ? (
          <ErrorNotice error={images.error} onRetry={reload} />
        ) : images.loading && !local ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Skeleton className="aspect-video" />
            <Skeleton className="aspect-video" />
          </div>
        ) : list.length === 0 ? (
          <p className="py-2 text-center text-xs text-muted">No screenshots yet.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((img, i) => (
              <li
                key={img.id}
                draggable
                onDragStart={(e) => {
                  setDragId(img.id)
                  e.dataTransfer.effectAllowed = 'move'
                }}
                onDragOver={(e) => dragId && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const from = list.findIndex((x) => x.id === dragId)
                  setDragId(null)
                  if (from >= 0) move(from, i)
                }}
                onDragEnd={() => setDragId(null)}
                className={cx('overflow-hidden rounded-2xl border border-line bg-surface', dragId === img.id && 'opacity-40')}
              >
                <button type="button" onClick={() => setViewer(i)} className="group relative block aspect-video w-full bg-black/30" aria-label={`Open screenshot ${i + 1}`}>
                  {img.url ? <img src={img.url} alt={img.caption || STAGE_LABELS[img.stage]} loading="lazy" className="size-full object-contain" /> : <span className="text-xs text-muted">Unavailable</span>}
                  <span className="absolute top-2 left-2">
                    <Badge tone="accent">{STAGE_LABELS[img.stage]}</Badge>
                  </span>
                  <Expand className="absolute top-2 right-2 size-4 text-white opacity-0 drop-shadow transition-opacity group-hover:opacity-100" />
                </button>
                <div className="space-y-2 p-3">
                  <CaptionInput value={img.caption ?? ''} onSave={(caption) => patch(img, { caption: caption || null })} />
                  <div className="flex items-center gap-1.5">
                    <Select aria-label="Stage" className="h-8 flex-1 rounded-xl text-xs" value={img.stage} onChange={(e) => patch(img, { stage: e.target.value as ScreenshotStage })}>
                      {SCREENSHOT_STAGES.map((s) => (
                        <option key={s} value={s}>
                          {STAGE_LABELS[s]}
                        </option>
                      ))}
                    </Select>
                    <Button size="sm" variant="ghost" icon={ArrowLeft} aria-label="Move earlier" disabled={i === 0} onClick={() => move(i, i - 1)} />
                    <Button size="sm" variant="ghost" icon={ArrowRight} aria-label="Move later" disabled={i === list.length - 1} onClick={() => move(i, i + 1)} />
                    <Button size="sm" variant="ghost" icon={Trash2} aria-label="Delete screenshot" className="hover:text-negative" onClick={() => setPendingDelete(img)} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {viewer != null && list[viewer] && (
        <Lightbox
          items={list.map((img) => ({ url: img.url, caption: img.caption, label: STAGE_LABELS[img.stage] }))}
          index={viewer}
          onIndex={setViewer}
          onClose={() => setViewer(null)}
        />
      )}
      <ConfirmDialog open={!!pendingDelete} title="Delete this screenshot?" busy={deleting} onConfirm={confirmDelete} onClose={() => setPendingDelete(null)}>
        The image file is removed from storage. This can't be undone.
      </ConfirmDialog>
    </GlassCard>
  )
}

function CaptionInput({ value, onSave }: { value: string; onSave(v: string): void }) {
  const [draft, setDraft] = useState(value)
  const [prev, setPrev] = useState(value)
  if (prev !== value) {
    setPrev(value)
    setDraft(value)
  }
  return (
    <Input
      aria-label="Caption"
      placeholder="Add a caption"
      maxLength={500}
      className="h-9 rounded-xl text-xs"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft.trim() !== value && onSave(draft.trim())}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}
