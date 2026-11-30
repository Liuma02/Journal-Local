import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import JSZip from 'jszip'
import { AlertTriangle, Archive, ArrowLeft, CheckCircle2, CloudDownload, DatabaseBackup, Download, RotateCcw, Trash2, Upload } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Badge, Button, CardHeader, ConfirmDialog, cx, ErrorNotice, friendlyError, GlassCard, Skeleton } from '@/components/ui'
import { Dropzone } from '@/components/media/Dropzone'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { saveFile } from '@/lib/files'
import { formatBytes } from '@/features/imports/ImportsPage'
import { BACKUP_TABLES, createBackup, deleteBackupCopy, downloadBackupCopy, listBackupCopies, liveCounts, restoreBackup, saveBackupCopy, TABLE_LABELS, validateBackup, type RestoreResult, type Validation } from './backup'
import { CATEGORY_INFO } from './builders'
import { ReportPreview } from './ReportPreview'
import { ExportCard } from './ExportCard'
import type { ReportDoc } from './reportTypes'

const MAX_RESTORE_BYTES = 1024 * 1024 * 1024

export function BackupPanel() {
  const { user, profile } = useAuth()
  const toast = useToast()
  const counts = useAsync(liveCounts, [])
  const copies = useAsync(() => (user ? listBackupCopies(user.id) : Promise.resolve([])), [user?.id])
  const [includeFiles, setIncludeFiles] = useState(true)
  const [keepCopy, setKeepCopy] = useState(false)
  const [progress, setProgress] = useState<{ msg: string; pct: number | null } | null>(null)
  const [checking, setChecking] = useState<{ zip: JSZip; v: Validation; name: string } | null>(null)
  const [restoreProfile, setRestoreProfile] = useState(false)
  const [confirmRestore, setConfirmRestore] = useState(false)
  const [result, setResult] = useState<RestoreResult | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const busy = !!progress

  const report: ReportDoc | null = useMemo(() => {
    if (!counts.data) return null
    const c = counts.data
    return {
      title: 'Backup and Archive Report',
      subtitle: CATEGORY_INFO.backup.description,
      category: 'backup',
      periodLabel: `As of ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`,
      generatedAt: new Date().toISOString(),
      currency: profile?.base_currency ?? 'USD',
      logoUrl: '/brand/logo-on-white.png',
      sections: [
        {
          id: 'contents',
          title: 'Journal contents (what a full backup contains)',
          blocks: [
            {
              type: 'table',
              name: 'Contents',
              columns: [
                { key: 'what', label: 'Records' },
                { key: 'count', label: 'Count', format: 'number', total: true },
              ],
              rows: BACKUP_TABLES.map((t) => ({ what: TABLE_LABELS[t], count: c[t] })),
            },
            { type: 'text', items: [{ body: 'A full backup also contains the screenshot files, strategy example images, original PowerPoint files and the slide images extracted from them, each with a SHA-256 checksum. A PDF report is not a backup.' }] },
          ],
        },
        {
          id: 'copies',
          title: 'Backups kept in your private cloud storage',
          blocks: [
            {
              type: 'table',
              name: 'Cloud backups',
              emptyText: 'No backup copies stored in the cloud.',
              columns: [
                { key: 'name', label: 'File' },
                { key: 'created', label: 'Created' },
                { key: 'size', label: 'Size' },
              ],
              rows: (copies.data ?? []).map((f) => ({ name: f.name, created: f.created_at ? new Date(f.created_at).toLocaleString() : '', size: formatBytes(f.size) })),
            },
          ],
        },
      ],
    }
  }, [counts.data, copies.data, profile?.base_currency])

  const onProgress = (msg: string, done?: number, total?: number) => setProgress({ msg, pct: done != null && total ? Math.round((done / total) * 100) : null })

  async function create() {
    if (!user) return
    onProgress('Starting…')
    try {
      const { blob, manifest, missing } = await createBackup(user.id, includeFiles, onProgress)
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
      const name = `20Point-backup-${stamp}.zip`
      await saveFile(blob, name)
      const total = Object.values(manifest.counts).reduce((a, b) => a + b, 0)
      toast.success(`Backup downloaded: ${total} records${includeFiles ? `, ${manifest.files.length} files` : ''} (${formatBytes(blob.size)}).`)
      if (missing.length) toast.info(`${missing.length} file(s) could not be read from storage and are not in the archive.`)
      if (keepCopy) {
        onProgress('Saving a private cloud copy…')
        try {
          await saveBackupCopy(user.id, blob, name)
          copies.reload()
        } catch (e) {
          toast.error(friendlyError(e))
        }
      }
    } catch (e) {
      toast.error(`Backup failed: ${friendlyError(e)}`)
    } finally {
      setProgress(null)
    }
  }

  async function check(blob: Blob, name: string) {
    setResult(null)
    if (blob.size > MAX_RESTORE_BYTES) return toast.error('That file is larger than 1 GB.')
    onProgress('Checking the backup…')
    try {
      const zip = await JSZip.loadAsync(blob)
      setChecking({ zip, v: await validateBackup(zip), name })
    } catch {
      toast.error(`${name} is not a valid ZIP archive.`)
    } finally {
      setProgress(null)
    }
  }

  async function restore() {
    if (!user || !checking) return
    setConfirmRestore(false)
    onProgress('Restoring…')
    try {
      const r = await restoreBackup(checking.zip, checking.v, user.id, { restoreProfile }, onProgress)
      setResult(r)
      setChecking(null)
      counts.reload()
      const added = Object.values(r.inserted).reduce((a, b) => a + b, 0)
      if (r.failures.length) toast.error(`Restore finished with ${r.failures.length} problem(s). ${added} records added.`)
      else toast.success(`Restore complete: ${added} records added.`)
    } catch (e) {
      toast.error(`Restore failed: ${friendlyError(e)}`)
    } finally {
      setProgress(null)
    }
  }

  async function removeCopy() {
    if (!user || !deleting) return
    try {
      await deleteBackupCopy(user.id, deleting)
      toast.success('Cloud copy deleted.')
      copies.reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setDeleting(null)
    }
  }

  const v = checking?.v
  return (
    <>
      <Link to="/reports" className="no-print mb-3 inline-flex items-center gap-1.5 px-1 text-xs text-muted hover:text-fg">
        <ArrowLeft className="size-3.5" /> All reports
      </Link>
      <div className="no-print">
        <PageHeader title="Backup and Archive" description="A backup is a complete, restorable copy of your journal: every record plus your screenshots and PowerPoint files." />
      </div>

      {progress && (
        <GlassCard className="no-print mb-4 p-4" role="status" aria-live="polite">
          <p className="text-sm text-fg">{progress.msg}</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-strong">
            <div className={cx('h-full rounded-full bg-accent transition-all', progress.pct == null && 'w-1/3 animate-pulse')} style={progress.pct != null ? { width: `${progress.pct}%` } : undefined} />
          </div>
        </GlassCard>
      )}

      <div className="no-print grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GlassCard>
          <CardHeader icon={DatabaseBackup} title="Create a backup" subtitle="Downloads a .zip archive" />
          <div className="space-y-3 px-5 pb-5 text-sm">
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--tj-accent)]" checked={includeFiles} onChange={(e) => setIncludeFiles(e.target.checked)} />
              <span>
                Include files <span className="text-xs text-muted">(screenshots, strategy examples, original PowerPoint files). Turn off for a small, data-only backup.</span>
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--tj-accent)]" checked={keepCopy} onChange={(e) => setKeepCopy(e.target.checked)} />
              <span>
                Also keep a copy in my private cloud storage <span className="text-xs text-muted">(the free Supabase plan accepts files up to 50 MB)</span>
              </span>
            </label>
            <Button icon={Download} onClick={create} loading={busy && !checking} disabled={busy}>
              Create backup
            </Button>
          </div>
        </GlassCard>

        <GlassCard>
          <CardHeader icon={RotateCcw} title="Restore from a backup" subtitle="Checked before anything is written" />
          <div className="space-y-3 px-5 pb-5">
            <Dropzone accept=".zip,application/zip" multiple={false} disabled={busy} onFiles={(f) => f[0] && check(f[0], f[0].name)} title="Drop a 20 Point backup (.zip) or click to choose" hint="Nothing is changed until you confirm" compact />
            {v && (
              <div className={cx('rounded-2xl border p-3 text-sm', v.ok ? 'border-positive/30 bg-positive/8' : 'border-negative/30 bg-negative/10')}>
                <p className="flex items-center gap-2 font-medium">
                  {v.ok ? <CheckCircle2 className="size-4 text-positive" /> : <AlertTriangle className="size-4 text-negative" />}
                  {checking!.name}: {v.ok ? 'valid backup' : 'cannot be restored'}
                </p>
                {v.manifest && (
                  <p className="mt-1 text-xs text-muted">
                    Made {new Date(v.manifest.created_at).toLocaleString()} · {Object.values(v.manifest.counts).reduce((a, b) => a + b, 0)} records · {v.manifest.files.length} files
                  </p>
                )}
                {v.errors.length > 0 && (
                  <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-negative">
                    {v.errors.slice(0, 8).map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                    {v.errors.length > 8 && <li>…and {v.errors.length - 8} more</li>}
                  </ul>
                )}
                {v.warnings.map((w) => (
                  <p key={w} className="mt-2 text-xs text-warning">
                    {w}
                  </p>
                ))}
                {v.ok && (
                  <>
                    <ul className="mt-2 grid grid-cols-2 gap-x-4 text-xs text-muted">
                      {BACKUP_TABLES.filter((t) => v.manifest!.counts[t]).map((t) => (
                        <li key={t}>
                          {TABLE_LABELS[t]}: {v.manifest!.counts[t]}
                        </li>
                      ))}
                    </ul>
                    <label className="mt-3 flex items-center gap-2 text-xs">
                      <input type="checkbox" className="size-4 accent-[var(--tj-accent)]" checked={restoreProfile} onChange={(e) => setRestoreProfile(e.target.checked)} />
                      Also restore profile settings (currency, timezone, theme, starting balance)
                    </label>
                    <div className="mt-3 flex gap-2">
                      <Button size="sm" icon={Upload} onClick={() => setConfirmRestore(true)} disabled={busy}>
                        Restore…
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setChecking(null)}>
                        Cancel
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
            {result && <RestoreSummary r={result} />}
          </div>
        </GlassCard>
      </div>

      <GlassCard className="no-print mt-4">
        <CardHeader icon={Archive} title="Cloud copies" subtitle="Private to your account" />
        <div className="px-3 pb-4">
          {copies.error && <ErrorNotice error={copies.error} onRetry={copies.reload} />}
          {copies.loading ? (
            <Skeleton className="mx-2 h-12" />
          ) : !copies.data?.length ? (
            <p className="px-2 text-xs text-muted">No cloud copies yet. Tick "keep a copy" when creating a backup.</p>
          ) : (
            <ul className="divide-y divide-line">
              {copies.data.map((f) => (
                <li key={f.name} className="flex flex-wrap items-center justify-between gap-2 px-2 py-2 text-sm">
                  <span className="text-fg">
                    {f.name} <span className="text-xs text-muted">· {formatBytes(f.size)}</span>
                  </span>
                  <span className="flex gap-1">
                    <Button size="sm" variant="ghost" icon={CloudDownload} disabled={busy} onClick={() => user && downloadBackupCopy(user.id, f.name).then((b) => saveFile(b, f.name)).catch((e) => toast.error(friendlyError(e)))}>
                      Download
                    </Button>
                    <Button size="sm" variant="ghost" icon={RotateCcw} disabled={busy} onClick={() => user && downloadBackupCopy(user.id, f.name).then((b) => check(b, f.name)).catch((e) => toast.error(friendlyError(e)))}>
                      Check & restore
                    </Button>
                    <Button size="sm" variant="ghost" aria-label={`Delete ${f.name}`} disabled={busy} onClick={() => setDeleting(f.name)}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </GlassCard>

      <div className="report-grid mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[18rem_1fr]">
        <div className="no-print">
          <ExportCard doc={report} />
        </div>
        <div className="report-print-root min-w-0">{report ? <ReportPreview doc={report} /> : <Skeleton className="no-print h-64 rounded-2xl" />}</div>
      </div>

      <ConfirmDialog open={confirmRestore} title="Restore this backup?" confirmLabel="Restore" busy={busy} onConfirm={restore} onClose={() => setConfirmRestore(false)}>
        Records from the backup are added to your journal. Nothing is deleted or overwritten: records you already have are kept as they are, and matching ones (same strategy name, same week…) are linked instead of duplicated.
      </ConfirmDialog>
      <ConfirmDialog open={!!deleting} title="Delete this cloud copy?" busy={false} onConfirm={removeCopy} onClose={() => setDeleting(null)}>
        {deleting} is permanently deleted from your cloud storage. Downloaded copies are not affected.
      </ConfirmDialog>
    </>
  )
}

function RestoreSummary({ r }: { r: RestoreResult }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3 text-xs">
      <p className="mb-1 text-sm font-medium text-fg">Restore finished</p>
      <table className="w-full">
        <thead>
          <tr className="text-left text-muted">
            <th className="font-medium">Records</th>
            <th className="text-right font-medium">Added</th>
            <th className="text-right font-medium">Already there</th>
            <th className="text-right font-medium">Linked</th>
          </tr>
        </thead>
        <tbody>
          {BACKUP_TABLES.filter((t) => r.inserted[t] || r.existing[t] || r.linked[t]).map((t) => (
            <tr key={t}>
              <td>{TABLE_LABELS[t]}</td>
              <td className="text-right">{r.inserted[t] ?? 0}</td>
              <td className="text-right">{r.existing[t] ?? 0}</td>
              <td className="text-right">{r.linked[t] ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-muted">
        Files uploaded: {r.filesUploaded}
        {r.filesSkipped ? ` · not in archive: ${r.filesSkipped}` : ''}
      </p>
      {r.failures.length > 0 && (
        <details className="mt-2 text-negative">
          <summary>
            <Badge tone="negative">{r.failures.length} problem(s)</Badge>
          </summary>
          <ul className="mt-1 list-disc pl-5">
            {r.failures.slice(0, 20).map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
