import { getSupabase, STORAGE_BUCKETS } from '@/lib/supabase/client'
import type { RuleAdherence, StrategyOption, Trade, TradeDirection, TradeInput, TradeOutcome, TradingSession } from '@/types/domain'

const NUMERIC_FIELDS = [
  'duration_minutes', 'entry_price', 'stop_loss', 'take_profit', 'position_size', 'risk_percent',
  'risk_amount', 'planned_rr', 'exit_price', 'pnl', 'fees', 'result_r',
] as const

/** Postgres numeric columns arrive as strings; convert them once here. */
export function toTrade(r: Record<string, unknown>): Trade {
  const t = { ...r } as Record<string, unknown>
  for (const k of NUMERIC_FIELDS) t[k] = r[k] == null ? null : Number(r[k])
  t.tags = (r.tags as string[] | null) ?? []
  return t as unknown as Trade
}

export type TradeSort = 'date_desc' | 'date_asc' | 'pnl_desc' | 'pnl_asc' | 'r_desc' | 'r_asc' | 'pair_asc'

export interface TradeFilters {
  search: string
  from: string
  to: string
  pair: string
  direction: '' | TradeDirection
  outcome: '' | TradeOutcome
  session: '' | TradingSession
  strategyId: string
  adherence: '' | RuleAdherence
  sort: TradeSort
}

export const DEFAULT_FILTERS: TradeFilters = {
  search: '',
  from: '',
  to: '',
  pair: '',
  direction: '',
  outcome: '',
  session: '',
  strategyId: '',
  adherence: '',
  sort: 'date_desc',
}

/** Characters with meaning in a PostgREST `or=(...)` filter are removed from free-text search. */
export function sanitiseSearch(q: string): string {
  return q.replace(/[,()*%\\:"'.]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
}

export async function listTrades(filters: TradeFilters, page: number, pageSize: number): Promise<{ rows: Trade[]; total: number }> {
  let q = getSupabase().from('trades').select('*', { count: 'exact' })
  if (filters.from) q = q.gte('trade_date', filters.from)
  if (filters.to) q = q.lte('trade_date', filters.to)
  if (filters.pair) q = q.eq('pair', filters.pair)
  if (filters.direction) q = q.eq('direction', filters.direction)
  if (filters.outcome) q = q.eq('outcome', filters.outcome)
  if (filters.session) q = q.eq('session', filters.session)
  if (filters.strategyId === 'none') q = q.is('strategy_id', null)
  else if (filters.strategyId) q = q.eq('strategy_id', filters.strategyId)
  if (filters.adherence) q = q.eq('rule_adherence', filters.adherence)

  const term = sanitiseSearch(filters.search)
  if (term) {
    const like = `%${term}%`
    const parts = [`pair.ilike.${like.replace(/\s/g, '')}`, `analysis.ilike.${like}`, `lessons.ilike.${like}`, `emotional_state.ilike.${like}`]
    if (/^[\w-]+$/.test(term)) parts.push(`tags.cs.{${term}}`)
    q = q.or(parts.join(','))
  }

  const [col, dir] = {
    date_desc: ['trade_date', false],
    date_asc: ['trade_date', true],
    pnl_desc: ['pnl', false],
    pnl_asc: ['pnl', true],
    r_desc: ['result_r', false],
    r_asc: ['result_r', true],
    pair_asc: ['pair', true],
  }[filters.sort] as [string, boolean]
  q = q.order(col, { ascending: dir, nullsFirst: false })
  if (col !== 'trade_date') q = q.order('trade_date', { ascending: false })
  q = q.order('entry_time', { ascending: dir && col === 'trade_date', nullsFirst: false }).order('created_at', { ascending: false })

  const { data, error, count } = await q.range(page * pageSize, page * pageSize + pageSize - 1)
  if (error) throw error
  return { rows: (data ?? []).map(toTrade), total: count ?? 0 }
}

export async function getTrade(id: string): Promise<Trade | null> {
  const { data, error } = await getSupabase().from('trades').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data ? toTrade(data) : null
}

/**
 * Inserts with a client-generated idempotency key: if the request is retried after a
 * dropped connection, the unique (user_id, client_ref) constraint stops a duplicate and
 * the existing row is returned instead.
 */
export async function createTrade(input: Omit<TradeInput, 'client_ref'> & { client_ref?: string | null }): Promise<Trade> {
  const client_ref = input.client_ref ?? crypto.randomUUID()
  const sb = getSupabase()
  const { data, error } = await sb.from('trades').insert({ ...input, client_ref }).select('*').single()
  if (error) {
    if (error.code === '23505' && /client_ref/.test(error.message + (error.details ?? ''))) {
      const existing = await sb.from('trades').select('*').eq('client_ref', client_ref).single()
      if (existing.error) throw existing.error
      return toTrade(existing.data)
    }
    throw error
  }
  return toTrade(data)
}

export async function updateTrade(id: string, input: Partial<TradeInput>): Promise<Trade> {
  const { data, error } = await getSupabase().from('trades').update(input).eq('id', id).select('*').single()
  if (error) throw error
  return toTrade(data)
}

/** Deletes the trade and its screenshot files. Notes and image rows cascade in the database. */
export async function deleteTrade(id: string): Promise<void> {
  const sb = getSupabase()
  const imgs = await sb.from('trade_images').select('storage_path').eq('trade_id', id)
  if (imgs.error) throw imgs.error
  const paths = (imgs.data ?? []).map((r) => r.storage_path as string)
  const { error } = await sb.from('trades').delete().eq('id', id)
  if (error) throw error
  // Files are removed after the row so a failure here never leaves a trade pointing at missing images.
  if (paths.length) await sb.storage.from(STORAGE_BUCKETS.tradeScreenshots).remove(paths)
}

export async function listStrategies(): Promise<StrategyOption[]> {
  const { data, error } = await getSupabase().from('strategies').select('id, name, is_archived').order('name')
  if (error) throw error
  return (data ?? []) as StrategyOption[]
}

export async function createStrategy(name: string): Promise<StrategyOption> {
  const { data, error } = await getSupabase().from('strategies').insert({ name: name.trim() }).select('id, name, is_archived').single()
  if (error) {
    if (error.code === '23505') throw new Error(`You already have a strategy called "${name.trim()}".`)
    throw error
  }
  return data as StrategyOption
}

/** Pairs the user has traded, for the filter dropdown. */
export async function listTradedPairs(): Promise<string[]> {
  const { data, error } = await getSupabase().from('trades').select('pair').order('pair').limit(5000)
  if (error) throw error
  return [...new Set((data ?? []).map((r) => r.pair as string))]
}
