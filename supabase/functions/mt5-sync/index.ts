// mt5-sync: receives deals from the 20 Point Sync EA running in MetaTrader 5 and saves
// them as trades. The EA has no user session; it sends a personal sync key
// (X-Sync-Key). Only the key's SHA-256 hash is stored, in mt5_connections.
//
// Deploy with verify_jwt = false (the key is the authentication).
// The service-role key is provided by Supabase to the function and never leaves it.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { dealsToPositions, invalidReason, positionToTrade, type Mt5Deal } from './mt5Model.ts'

const MAX_BODY = 4 * 1024 * 1024
const MAX_DEALS = 5000
const KEY_RE = /^tp5_[A-Za-z0-9_-]{32,64}$/

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-sync-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : null)
const finite = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v))

function cleanDeal(d: Record<string, unknown>): Mt5Deal | null {
  const deal: Mt5Deal = {
    ticket: finite(d.ticket),
    position_id: finite(d.position_id),
    time_msc: finite(d.time_msc),
    type: finite(d.type),
    entry: finite(d.entry),
    symbol: str(d.symbol, 40) ?? '',
    volume: finite(d.volume),
    price: finite(d.price),
    sl: finite(d.sl) || 0,
    tp: finite(d.tp) || 0,
    commission: finite(d.commission) || 0,
    swap: finite(d.swap) || 0,
    fee: finite(d.fee) || 0,
    profit: finite(d.profit) || 0,
  }
  const ok = [deal.ticket, deal.position_id, deal.time_msc, deal.type, deal.entry, deal.volume, deal.price].every(Number.isFinite)
  return ok && deal.symbol ? deal : null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return reply(405, { ok: false, error: 'Use POST.' })
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return reply(413, { ok: false, error: 'Too much data in one request; send fewer deals.' })

  const key = req.headers.get('x-sync-key') ?? ''
  if (!KEY_RE.test(key)) return reply(401, { ok: false, error: 'Missing or malformed sync key.' })

  let body: Record<string, unknown>
  try {
    const text = await req.text()
    if (text.length > MAX_BODY) return reply(413, { ok: false, error: 'Too much data in one request.' })
    body = JSON.parse(text)
  } catch {
    return reply(400, { ok: false, error: 'Body is not valid JSON.' })
  }

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data: conn, error: connErr } = await sb
    .from('mt5_connections')
    .select('id, user_id, account_login, revoked_at')
    .eq('key_hash', await sha256Hex(key))
    .maybeSingle()
  if (connErr) return reply(500, { ok: false, error: 'Could not check the sync key.' })
  if (!conn || conn.revoked_at) return reply(401, { ok: false, error: 'This sync key is not valid or was revoked. Create a new one in 20 Point.' })

  const acc = (body.account ?? {}) as Record<string, unknown>
  const login = String(acc.login ?? '').replace(/\D/g, '').slice(0, 20)
  if (!login) return reply(400, { ok: false, error: 'Account login is missing.' })
  const fail = async (status: number, error: string) => {
    await sb.from('mt5_connections').update({ last_error: error.slice(0, 500), last_seen_at: new Date().toISOString() }).eq('id', conn.id)
    return reply(status, { ok: false, error })
  }
  if (conn.account_login && conn.account_login !== login) {
    return fail(403, `This key belongs to MT5 account ${conn.account_login}, not ${login}. Create a separate key for each account.`)
  }

  const offset = Math.max(-14 * 3600, Math.min(14 * 3600, Math.round(finite(acc.server_offset_sec) || 0)))
  const raw = Array.isArray(body.deals) ? (body.deals as Record<string, unknown>[]) : []
  if (raw.length > MAX_DEALS) return fail(413, `Send at most ${MAX_DEALS} deals per request.`)
  const deals = raw.map(cleanDeal).filter((d): d is Mt5Deal => d != null)

  const { data: profile } = await sb.from('profiles').select('timezone').eq('id', conn.user_id).maybeSingle()
  const tz = profile?.timezone || 'UTC'

  const skipped: { position: string; reason: string }[] = []
  const rows = []
  for (const p of dealsToPositions(deals, offset)) {
    const t = positionToTrade(p, login, tz)
    const why = invalidReason(t)
    if (why) skipped.push({ position: p.positionId, reason: why })
    else rows.push({ ...t, user_id: conn.user_id })
  }

  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await sb.from('trades').upsert(rows.slice(i, i + 200), { onConflict: 'user_id,external_source,external_account,external_id' })
    if (error) return fail(500, `Saving trades failed: ${error.message}`)
  }

  const { count } = await sb
    .from('trades')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', conn.user_id)
    .eq('external_source', 'mt5')
    .eq('external_account', login)

  const now = new Date().toISOString()
  await sb
    .from('mt5_connections')
    .update({
      account_login: login,
      account_server: str(acc.server, 120),
      account_company: str(acc.company, 120),
      account_currency: str(acc.currency, 10),
      last_seen_at: now,
      ...(rows.length ? { last_sync_at: now, last_sync_count: rows.length } : {}),
      total_synced: count ?? 0,
      last_error: skipped.length ? `${skipped.length} position(s) skipped: ${skipped[0].reason}`.slice(0, 500) : null,
    })
    .eq('id', conn.id)

  return reply(200, { ok: true, received: deals.length, saved: rows.length, skipped })
})
