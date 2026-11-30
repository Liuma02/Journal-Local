import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, Copy, Download, FileSpreadsheet, KeyRound, Radio, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Dropzone } from '@/components/media/Dropzone'
import { Badge, Button, CardHeader, ConfirmDialog, EmptyState, ErrorNotice, Field, friendlyError, GlassCard, Input, Modal, Select, Skeleton } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { useAsync } from '@/hooks/useAsync'
import { createConnection, deleteConnection, existingPositionIds, listConnections, MT5_ALLOWED_URL, MT5_EA_PATH, MT5_SYNC_URL, revokeConnection, saveMt5Trades } from '@/services/mt5'
import type { Mt5Connection } from '@/types/domain'
import { formatMoney, formatPrice, formatR } from '@/utils/format'
import { invalidReason, positionToTrade, type Mt5TradeRow } from './mt5Model'
import { parseReport, readReportFile, type Mt5Report } from './mt5Report'

const ONLINE_MS = 12 * 60 * 1000
const OFFSET_KEY = 'tj-mt5-server-offset'

function ago(iso: string | null): string {
  if (!iso) return 'never'
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return new Date(iso).toLocaleDateString()
}

function connectionStatus(c: Mt5Connection): { label: string; tone: 'positive' | 'negative' | 'neutral' | 'accent' } {
  if (c.revoked_at) return { label: 'Revoked', tone: 'neutral' }
  if (!c.last_seen_at) return { label: 'Waiting for MT5', tone: 'accent' }
  if (Date.now() - new Date(c.last_seen_at).getTime() < ONLINE_MS) return { label: 'Online', tone: 'positive' }
  return { label: 'Offline', tone: 'negative' }
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <Input readOnly value={value} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <Button
          variant="secondary"
          icon={copied ? Check : Copy}
          aria-label={`Copy ${label.toLowerCase()}`}
          onClick={async () => {
            await navigator.clipboard.writeText(value)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
        />
      </div>
    </Field>
  )
}

function SetupSteps({ syncKey }: { syncKey?: string }) {
  return (
    <ol className="list-decimal space-y-2 pl-4 text-xs leading-relaxed text-muted">
      <li>
        <a href={MT5_EA_PATH} download className="font-medium text-accent hover:underline">
          Download TwentyPointSync.mq5
        </a>
        . In MT5 choose File → Open Data Folder, then put it in <span className="font-mono">MQL5/Experts</span>. Open it in MetaEditor and press Compile (F7).
      </li>
      <li>
        In MT5 open Tools → Options → Expert Advisors. Tick <em>Allow WebRequest for listed URL</em> and add <span className="font-mono text-fg">{MT5_ALLOWED_URL}</span>.
      </li>
      <li>Drag the EA onto any one chart. Tick <em>Allow Algo Trading</em> and paste {syncKey ? 'the key above' : 'your sync key'} into <em>SyncKey</em>.</li>
      <li>The chart shows “20 Point Sync: …”. It sends the last 90 days, then each trade within seconds of opening or closing. MT5 must stay running (PC or VPS).</li>
    </ol>
  )
}

function LiveSync() {
  const toast = useToast()
  const conns = useAsync(listConnections, [])
  const [label, setLabel] = useState('')
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState<{ key: string; label: string } | null>(null)
  const [pending, setPending] = useState<{ c: Mt5Connection; action: 'revoke' | 'delete' } | null>(null)
  const [working, setWorking] = useState(false)
  const reload = conns.reload

  // Status comes from the EA's heartbeats; refresh it while the page is open.
  useEffect(() => {
    const t = setInterval(reload, 30_000)
    return () => clearInterval(t)
  }, [reload])

  async function create() {
    setCreating(true)
    try {
      const { key, connection } = await createConnection(label || 'MetaTrader 5')
      setCreated({ key, label: connection.label })
      setLabel('')
      reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setCreating(false)
    }
  }

  async function confirm() {
    if (!pending) return
    setWorking(true)
    try {
      if (pending.action === 'revoke') await revokeConnection(pending.c.id)
      else await deleteConnection(pending.c.id)
      toast.success(pending.action === 'revoke' ? 'Key revoked. The EA can no longer send trades with it.' : 'Connection removed. Trades already synced stay in your journal.')
      setPending(null)
      reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setWorking(false)
    }
  }

  const list = conns.data ?? []
  return (
    <GlassCard>
      <CardHeader icon={Radio} title="Live sync" subtitle="An Expert Advisor in MT5 sends each trade as it opens and closes" />
      <div className="space-y-4 px-5 pb-5">
        {conns.error && <ErrorNotice error={conns.error} onRetry={reload} />}
        {conns.loading && !conns.data ? (
          <Skeleton className="h-20" />
        ) : list.length === 0 ? (
          <p className="text-sm text-muted">No MT5 account connected yet. Create a sync key, then follow the steps below.</p>
        ) : (
          <ul className="space-y-2">
            {list.map((c) => {
              const st = connectionStatus(c)
              return (
                <li key={c.id} className="rounded-2xl border border-line bg-surface px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-fg">{c.label}</p>
                      <p className="truncate text-xs text-muted">
                        {c.account_login ? `Account ${c.account_login}${c.account_server ? ` · ${c.account_server}` : ''}` : `Key …${c.key_hint}`}
                      </p>
                    </div>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </div>
                  <p className="mt-2 text-xs text-muted">
                    Last seen {ago(c.last_seen_at)} · last trade sync {ago(c.last_sync_at)} · {c.total_synced} trade{c.total_synced === 1 ? '' : 's'} from this account
                  </p>
                  {c.last_error && !c.revoked_at && <p className="mt-1 text-xs text-negative">{c.last_error}</p>}
                  <div className="mt-2 flex gap-2">
                    {!c.revoked_at && (
                      <Button size="sm" variant="ghost" onClick={() => setPending({ c, action: 'revoke' })}>
                        Revoke key
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setPending({ c, action: 'delete' })}>
                      Remove
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <Field label="Name for this account" htmlFor="mt5-label">
              <Input id="mt5-label" placeholder="e.g. FTMO 100k, Live IC Markets" maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} />
            </Field>
          </div>
          <Button icon={KeyRound} loading={creating} onClick={create}>
            Create sync key
          </Button>
        </div>
        <SetupSteps />
        <p className="text-xs text-subtle">
          The EA only reads your history. It never places or changes trades and never sends your MT5 password. Use one key per MT5 account.
        </p>
      </div>

      <Modal open={!!created} onClose={() => setCreated(null)} title={`Sync key for ${created?.label ?? ''}`}>
        {created && (
          <div className="space-y-4">
            <p className="rounded-2xl border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-fg">
              Copy this key now. For your security only a fingerprint is stored, so it can't be shown again. If you lose it, create a new one.
            </p>
            <CopyField label="Sync key" value={created.key} />
            <CopyField label="Sync address (already set in the EA)" value={MT5_SYNC_URL} />
            <SetupSteps syncKey={created.key} />
            <div className="flex justify-end gap-2">
              <a href={MT5_EA_PATH} download className="inline-flex h-10 items-center gap-2 rounded-2xl px-4 text-sm font-medium text-muted hover:bg-surface hover:text-fg">
                <Download className="size-4" /> Download EA
              </a>
              <Button onClick={() => setCreated(null)}>Done</Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!pending}
        onClose={() => setPending(null)}
        onConfirm={confirm}
        busy={working}
        title={pending?.action === 'revoke' ? 'Revoke this sync key?' : 'Remove this connection?'}
        confirmLabel={pending?.action === 'revoke' ? 'Revoke key' : 'Remove'}
      >
        {pending?.action === 'revoke'
          ? 'The EA using this key will stop syncing. Trades already synced stay in your journal.'
          : 'The key stops working and the connection is removed. Trades already synced stay in your journal.'}
      </ConfirmDialog>
    </GlassCard>
  )
}

interface Preview {
  report: Mt5Report
  account: string
  rows: Mt5TradeRow[]
  invalid: { id: string; reason: string }[]
  existing: Set<string>
}

function ReportImport() {
  const { profile } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const tz = profile?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone
  const currency = profile?.base_currency ?? 'USD'
  const [offset, setOffset] = useState(() => Number(localStorage.getItem(OFFSET_KEY) ?? 2))
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [accountOverride, setAccountOverride] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  async function analyse(f: File, off: number, acct: string) {
    setError(null)
    setBusy('Reading report…')
    try {
      const report = parseReport(await readReportFile(f), off)
      const account = (acct || report.account || '').replace(/\D/g, '')
      const rows: Mt5TradeRow[] = []
      const invalid: Preview['invalid'] = report.skipped.map((s) => ({ id: `row ${s.row}`, reason: s.reason }))
      for (const p of report.positions) {
        const t = positionToTrade(p, account || '0', tz)
        const why = invalidReason(t)
        if (why) invalid.push({ id: p.positionId, reason: why })
        else rows.push(t)
      }
      const existing = account && rows.length ? await existingPositionIds(account, rows.map((r) => r.external_id)) : new Set<string>()
      setPreview({ report, account, rows, invalid, existing })
    } catch (e) {
      setPreview(null)
      setError(friendlyError(e))
    } finally {
      setBusy(null)
    }
  }

  function onFiles(files: File[]) {
    const f = files[0]
    if (!f) return
    setFile(f)
    setAccountOverride('')
    void analyse(f, offset, '')
  }

  function changeOffset(v: number) {
    setOffset(v)
    localStorage.setItem(OFFSET_KEY, String(v))
    if (file) void analyse(file, v, accountOverride)
  }

  async function save() {
    if (!preview?.account) return
    setBusy('Saving…')
    try {
      const n = await saveMt5Trades(preview.rows, (d, t) => setBusy(`Saving ${d} of ${t}…`))
      toast.success(`${n} MT5 trade${n === 1 ? '' : 's'} saved to your journal.`)
      navigate('/journal')
    } catch (e) {
      setError(friendlyError(e))
    } finally {
      setBusy(null)
    }
  }

  const counts = useMemo(() => {
    if (!preview) return null
    const updated = preview.rows.filter((r) => preview.existing.has(r.external_id)).length
    return { added: preview.rows.length - updated, updated }
  }, [preview])

  return (
    <GlassCard>
      <CardHeader icon={FileSpreadsheet} title="Import an MT5 report" subtitle="Past history from a saved Trade History Report" />
      <div className="space-y-4 px-5 pb-5">
        <ol className="list-decimal space-y-1 pl-4 text-xs text-muted">
          <li>In MT5 open the History tab (Ctrl+T → History) and choose the period, e.g. All history.</li>
          <li>Right-click → Report → HTML or Open XML (Excel), and save it.</li>
          <li>Drop the file here, check the preview, then import.</li>
        </ol>
        <Field label="Broker server time" htmlFor="mt5-offset" hint={`Report times are in your broker's server time. Most brokers use UTC+2 in winter and UTC+3 in summer. Trades are stored in your time zone (${tz}).`}>
          <Select id="mt5-offset" value={offset} onChange={(e) => changeOffset(Number(e.target.value))}>
            {Array.from({ length: 27 }, (_, i) => i - 12).map((h) => (
              <option key={h} value={h}>
                UTC{h >= 0 ? '+' : '−'}
                {Math.abs(h)}
              </option>
            ))}
          </Select>
        </Field>
        <Dropzone
          accept=".htm,.html,.xlsx,text/html,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          multiple={false}
          disabled={!!busy}
          onFiles={onFiles}
          title={busy ?? (file ? file.name : 'Drop an MT5 report (.html or .xlsx) or click to choose')}
          hint="Only the Positions table is read. Nothing is saved until you press Import."
        />
        {error && (
          <p className="text-xs text-negative" role="alert">
            {error}
          </p>
        )}

        {preview && counts && (
          <div className="space-y-3">
            <div className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm">
              <p className="text-fg">
                {preview.report.accountInfo ? `Account ${preview.report.accountInfo}` : 'Account number not found in the report.'}
              </p>
              <p className="mt-1 text-xs text-muted">
                {preview.rows.length} closed position{preview.rows.length === 1 ? '' : 's'}: {counts.added} new, {counts.updated} already in your journal (their MT5 values are refreshed, your notes are kept)
                {preview.invalid.length ? `, ${preview.invalid.length} skipped` : ''}.
              </p>
            </div>
            {!preview.report.account && (
              <Field label="MT5 account number" htmlFor="mt5-acct" hint="Needed so the same positions are recognised if you import again or use live sync.">
                <Input
                  id="mt5-acct"
                  inputMode="numeric"
                  value={accountOverride}
                  onChange={(e) => setAccountOverride(e.target.value.replace(/\D/g, ''))}
                  onBlur={() => file && accountOverride && void analyse(file, offset, accountOverride)}
                />
              </Field>
            )}
            {preview.invalid.length > 0 && (
              <details className="text-xs text-muted">
                <summary className="cursor-pointer">Skipped rows</summary>
                <ul className="mt-1 list-disc pl-4">
                  {preview.invalid.slice(0, 20).map((s) => (
                    <li key={s.id}>
                      {s.id}: {s.reason}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {preview.rows.length > 0 && (
              <div className="max-h-80 overflow-auto rounded-2xl border border-line">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-surface-solid text-left text-muted">
                    <tr>
                      {['Opened', 'Pair', 'Side', 'Lots', 'Entry', 'Exit', 'P/L', 'R', ''].map((h) => (
                        <th key={h} className="px-3 py-2 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.slice(0, 100).map((r) => (
                      <tr key={r.external_id} className="border-t border-line">
                        <td className="whitespace-nowrap px-3 py-1.5 text-muted">
                          {r.trade_date} {r.entry_time.slice(0, 5)}
                        </td>
                        <td className="px-3 py-1.5 font-medium text-fg">{r.pair}</td>
                        <td className="px-3 py-1.5 capitalize">{r.direction}</td>
                        <td className="px-3 py-1.5">{r.position_size}</td>
                        <td className="px-3 py-1.5">{formatPrice(r.entry_price, r.pair)}</td>
                        <td className="px-3 py-1.5">{formatPrice(r.exit_price, r.pair)}</td>
                        <td className={`px-3 py-1.5 ${(r.pnl ?? 0) > 0 ? 'text-positive' : (r.pnl ?? 0) < 0 ? 'text-negative' : ''}`}>{formatMoney(r.pnl, currency, { sign: true })}</td>
                        <td className="px-3 py-1.5">{formatR(r.result_r)}</td>
                        <td className="px-3 py-1.5">{preview.existing.has(r.external_id) && <Badge tone="neutral">In journal</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {preview.rows.length > 100 && <p className="px-3 py-2 text-xs text-muted">…and {preview.rows.length - 100} more.</p>}
              </div>
            )}
            <p className="text-xs text-subtle">
              P/L is net of commission and swap, in the account currency. R uses the stop loss shown in the report, which is the stop at close, so it is left empty when the stop was moved to break-even or beyond. Live sync uses the stop at entry.
            </p>
            <div className="flex justify-end">
              <Button onClick={save} loading={busy?.startsWith('Saving')} disabled={!preview.account || preview.rows.length === 0 || !!busy}>
                Import {preview.rows.length} trade{preview.rows.length === 1 ? '' : 's'}
              </Button>
            </div>
          </div>
        )}
        {!preview && !busy && !error && <EmptyState icon={FileSpreadsheet} title="No report loaded" />}
      </div>
    </GlassCard>
  )
}

export function Mt5Page() {
  return (
    <>
      <Link to="/journal" className="mb-3 inline-flex items-center gap-1.5 px-1 text-xs text-muted hover:text-fg">
        <ArrowLeft className="size-3.5" /> Journal
      </Link>
      <PageHeader title="MetaTrader 5" description="Bring your MT5 trades into 20 Point: past history from a report, and new trades live. The same position is never added twice." />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <LiveSync />
        <ReportImport />
      </div>
    </>
  )
}
