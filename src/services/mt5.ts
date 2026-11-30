import { getSupabase } from '@/lib/supabase/client'
import type { Mt5Connection } from '@/types/domain'
import type { Mt5TradeRow } from '@/features/mt5/mt5Model'

/** Address the EA posts to. Only the public project URL; no key is involved. */
export const MT5_SYNC_URL = `${String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')}/functions/v1/mt5-sync`
export const MT5_ALLOWED_URL = String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
export const MT5_EA_PATH = '/mt5/TwentyPointSync.mq5'

const CONNECTION_COLUMNS =
  'id, label, key_hint, account_login, account_server, account_company, account_currency, last_seen_at, last_sync_at, last_sync_count, total_synced, last_error, revoked_at, created_at'

export async function listConnections(): Promise<Mt5Connection[]> {
  const { data, error } = await getSupabase().from('mt5_connections').select(CONNECTION_COLUMNS).order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as Mt5Connection[]
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** A random sync key: "tp5_" + 43 URL-safe characters (256 bits). */
export function newSyncKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `tp5_${b64}`
}

/**
 * Creates a connection and returns the sync key. Only its hash is stored, so the key
 * can't be shown again later; the user copies it into the EA now.
 */
export async function createConnection(label: string): Promise<{ connection: Mt5Connection; key: string }> {
  const key = newSyncKey()
  const { data, error } = await getSupabase()
    .from('mt5_connections')
    .insert({ label: label.trim().slice(0, 80) || 'MetaTrader 5', key_hash: await sha256Hex(key), key_hint: key.slice(-4) })
    .select(CONNECTION_COLUMNS)
    .single()
  if (error) throw error
  return { connection: data as Mt5Connection, key }
}

export async function revokeConnection(id: string): Promise<void> {
  const { error } = await getSupabase().from('mt5_connections').update({ revoked_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

export async function deleteConnection(id: string): Promise<void> {
  const { error } = await getSupabase().from('mt5_connections').delete().eq('id', id)
  if (error) throw error
}

/** Position ids of this account that are already in the journal. */
export async function existingPositionIds(account: string, ids: string[]): Promise<Set<string>> {
  const found = new Set<string>()
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await getSupabase()
      .from('trades')
      .select('external_id')
      .eq('external_source', 'mt5')
      .eq('external_account', account)
      .in('external_id', ids.slice(i, i + 200))
    if (error) throw error
    for (const r of data ?? []) found.add(r.external_id as string)
  }
  return found
}

/**
 * Saves MT5 trades. A position already in the journal is updated with the MT5 values
 * (prices, times, P/L), and the user's own fields (strategy, notes, review) are kept.
 */
export async function saveMt5Trades(rows: Mt5TradeRow[], progress?: (done: number, total: number) => void): Promise<number> {
  let saved = 0
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200)
    const { error } = await getSupabase().from('trades').upsert(chunk, { onConflict: 'user_id,external_source,external_account,external_id' })
    if (error) throw error
    saved += chunk.length
    progress?.(saved, rows.length)
  }
  return saved
}
