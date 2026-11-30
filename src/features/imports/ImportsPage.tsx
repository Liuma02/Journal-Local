import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Download, FileStack, RefreshCw, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Dropzone } from '@/components/media/Dropzone'
import { Badge, Button, CardHeader, ConfirmDialog, EmptyState, ErrorNotice, friendlyError, GlassCard, Skeleton } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { deleteImport, DuplicateImportError, listImports, originalDownloadUrl, retryImport, startImport, type ImportListItem } from '@/services/imports'
import type { ImportStatus } from '@/types/domain'

const STATUS: Record<ImportStatus, { label: string; tone: 'positive' | 'negative' | 'neutral' | 'accent' }> = {
  uploaded: { label: 'Uploaded', tone: 'neutral' },
  processing: { label: 'Processing', tone: 'neutral' },
  ready: { label: 'Ready to review', tone: 'accent' },
  imported: { label: 'Imported', tone: 'positive' },
  failed: { label: 'Failed', tone: 'negative' },
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export function ImportStatusBadge({ status }: { status: ImportStatus }) {
  return <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>
}

export function ImportsPage() {
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const imports = useAsync(listImports, [])
  const [progress, setProgress] = useState<{ step: string; done?: number; total?: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<ImportListItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const report = (step: string, done?: number, total?: number) => setProgress({ step, done, total })

  async function upload(files: File[]) {
    const file = files[0]
    if (!file || !user) return
    setError(null)
    report('Starting')
    try {
      const id = await startImport(file, user.id, report)
      toast.success('Presentation imported. Review the slides to add them to your journal.')
      navigate(`/journal/import/${id}`)
    } catch (e) {
      if (e instanceof DuplicateImportError) {
        setError(e.message)
        toast.info('Opening the existing import.')
        navigate(`/journal/import/${e.importId}`)
      } else {
        setError(friendlyError(e))
        imports.reload()
      }
    } finally {
      setProgress(null)
    }
  }

  async function retry(imp: ImportListItem) {
    if (!user) return
    report('Starting')
    try {
      await retryImport(imp, user.id, report)
      toast.success('Slides extracted.')
      navigate(`/journal/import/${imp.id}`)
    } catch (e) {
      toast.error(friendlyError(e))
      imports.reload()
    } finally {
      setProgress(null)
    }
  }

  async function download(imp: ImportListItem) {
    try {
      window.location.assign(await originalDownloadUrl(imp))
    } catch (e) {
      toast.error(friendlyError(e))
    }
  }

  async function remove() {
    if (!pendingDelete) return
    setDeleting(true)
    try {
      await deleteImport(pendingDelete.id)
      toast.success('Import deleted.')
      setPendingDelete(null)
      imports.reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setDeleting(false)
    }
  }

  const busy = !!progress
  const pct = progress?.total ? Math.round(((progress.done ?? 0) / progress.total) * 100) : null

  return (
    <>
      <Link to="/journal" className="mb-3 inline-flex items-center gap-1.5 px-1 text-xs text-muted hover:text-fg">
        <ArrowLeft className="size-3.5" /> Journal
      </Link>
      <PageHeader title="PowerPoint import" description="Bring your existing slide-based journal into 20 Point. Your original file is stored unchanged." />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <GlassCard className="lg:col-span-1">
          <CardHeader icon={FileStack} title="Import a presentation" subtitle=".pptx up to 200 MB" />
          <div className="space-y-3 px-5 pb-5">
            <Dropzone
              accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              multiple={false}
              disabled={busy}
              onFiles={upload}
              title={busy ? progress!.step + (pct != null ? ` · ${pct}%` : '…') : 'Drop a .pptx here or click to choose'}
              hint="Slides, text, speaker notes and embedded screenshots are extracted"
            />
            {busy && pct != null && (
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-strong" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
              </div>
            )}
            {error && (
              <p className="text-xs text-negative" role="alert">
                {error}
              </p>
            )}
            <ol className="list-decimal space-y-1 pl-4 text-xs text-muted">
              <li>Upload: the file is checked and stored privately as-is.</li>
              <li>Each slide's text, notes and images are extracted in order.</li>
              <li>Review slide by slide: create a trade, add to an existing one, or skip.</li>
            </ol>
          </div>
        </GlassCard>

        <GlassCard className="lg:col-span-2">
          <CardHeader title="Your imports" />
          <div className="px-5 pb-5">
            {imports.error ? (
              <ErrorNotice error={imports.error} onRetry={imports.reload} />
            ) : imports.loading && !imports.data ? (
              <div className="space-y-2">
                <Skeleton className="h-14" />
                <Skeleton className="h-14" />
              </div>
            ) : !imports.data?.length ? (
              <EmptyState icon={FileStack} title="No imports yet">
                Imported presentations will appear here so you can come back and finish reviewing them.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {imports.data.map((imp) => (
                  <li key={imp.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <Link to={`/journal/import/${imp.id}`} className="min-w-0 flex-1 hover:text-accent">
                      <p className="truncate text-sm font-medium text-fg">{imp.original_name}</p>
                      <p className="text-xs text-muted">
                        {new Date(imp.created_at).toLocaleDateString()} · {formatBytes(imp.size_bytes)}
                        {imp.slide_count != null && ` · ${imp.reviewed}/${imp.slide_count} slides reviewed`}
                      </p>
                    </Link>
                    <div className="flex items-center gap-1.5">
                      <ImportStatusBadge status={imp.status} />
                      {(imp.status === 'failed' || imp.status === 'processing') && (
                        <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => retry(imp)} disabled={busy}>
                          Retry
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" icon={Download} aria-label="Download original" title="Download original" onClick={() => download(imp)} />
                      <Button size="sm" variant="ghost" icon={Trash2} aria-label="Delete import" className="hover:text-negative" onClick={() => setPendingDelete(imp)} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </GlassCard>
      </div>

      <ConfirmDialog open={!!pendingDelete} title="Delete this import?" busy={deleting} onConfirm={remove} onClose={() => setPendingDelete(null)}>
        The stored original <strong className="text-fg">{pendingDelete?.original_name}</strong> and its extracted slides are permanently deleted. Trades and screenshots you already created from it stay in your journal.
      </ConfirmDialog>
    </>
  )
}
