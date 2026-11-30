/**
 * MetaTrader 5 → 20 Point trade mapping. Pure and dependency-free: the same file runs in
 * the browser (report import) and in the mt5-sync Edge Function (Deno). A copy lives in
 * supabase/functions/mt5-sync/mt5Model.ts, and a test checks the two stay identical.
 *
 * Nothing is estimated: values come from MT5. R is derived from prices only when the
 * position had a stop loss at entry, and is left empty otherwise.
 */

/** One MT5 deal, as sent by the 20 Point Sync EA. Times are broker server time in ms. */
export interface Mt5Deal {
  ticket: number
  position_id: number
  time_msc: number
  /** 0 = buy, 1 = sell. Other types (balance, credit…) are ignored. */
  type: number
  /** 0 = in, 1 = out, 2 = in/out (reversal), 3 = out by. */
  entry: number
  symbol: string
  volume: number
  price: number
  sl?: number
  tp?: number
  commission?: number
  swap?: number
  fee?: number
  profit?: number
}

/** A position, from the EA's deals or from a report's "Positions" table. Times are UTC ms. */
export interface Mt5Position {
  positionId: string
  symbol: string
  direction: 'buy' | 'sell'
  volume: number
  openTime: number
  openPrice: number
  sl: number | null
  tp: number | null
  closed: boolean
  closeTime: number | null
  closePrice: number | null
  commission: number
  swap: number
  fee: number
  profit: number
}

/** The MT5-owned columns of a trade. Journal fields are never included. */
export interface Mt5TradeRow {
  external_source: 'mt5'
  external_account: string
  external_id: string
  pair: string
  direction: 'buy' | 'sell'
  trade_date: string
  entry_time: string
  exit_date: string | null
  exit_time: string | null
  duration_minutes: number | null
  session: 'sydney' | 'asian' | 'london' | 'new_york' | 'london_ny_overlap'
  entry_price: number
  stop_loss: number | null
  take_profit: number | null
  position_size: number
  planned_rr: number | null
  outcome: 'win' | 'loss' | 'breakeven' | 'open'
  exit_price: number | null
  pnl: number | null
  fees: number | null
  result_r: number | null
}

const round = (n: number, dp: number) => {
  const f = 10 ** dp
  return Math.round((n + Number.EPSILON) * f) / f
}
const positive = (n: number | null | undefined) => (n != null && Number.isFinite(n) && n > 0 ? n : null)

/**
 * Broker symbols carry suffixes and prefixes (EURUSD.m, EURUSDm, EURUSD+, #XAUUSD).
 * Keep the instrument name, upper-case and alphanumeric, 3–12 characters.
 */
export function normalizeSymbol(symbol: string): string {
  let s = symbol.trim().replace(/^[#.!_]+/, '')
  s = s.split(/[.+\-_#!/ ]/)[0] || s
  // A lower-case broker tail after an upper-case six-letter pair: EURUSDm, GBPJPYpro.
  const tail = /^([A-Z]{6})[a-z][a-z0-9]*$/.exec(s)
  if (tail) s = tail[1]
  s = s.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return s.slice(0, 12)
}

/** Date and time (YYYY-MM-DD, HH:MM:SS) of a UTC instant in an IANA time zone. */
export function inZone(utcMs: number, timeZone: string): { date: string; time: string } {
  let fmt: Intl.DateTimeFormat
  try {
    fmt = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
  } catch {
    fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
  }
  const p = Object.fromEntries(fmt.formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:${p.second}` }
}

/**
 * Trading session from the UTC hour of entry (standard-time hours, no DST shift):
 * Sydney 21–00, Asian 00–07, London 07–12, London/NY overlap 12–16, New York 16–21.
 */
export function sessionFor(utcMs: number): Mt5TradeRow['session'] {
  const h = new Date(utcMs).getUTCHours()
  if (h >= 21) return 'sydney'
  if (h < 7) return 'asian'
  if (h < 12) return 'london'
  if (h < 16) return 'london_ny_overlap'
  return 'new_york'
}

/**
 * Groups EA deals into positions. `serverOffsetSec` is broker server time minus UTC
 * (MT5: TimeTradeServer() - TimeGMT()), used to turn deal times into UTC.
 */
export function dealsToPositions(deals: Mt5Deal[], serverOffsetSec: number): Mt5Position[] {
  const byPos = new Map<number, Mt5Deal[]>()
  for (const d of deals) {
    if (d.type !== 0 && d.type !== 1) continue
    if (!Number.isFinite(d.position_id) || d.position_id <= 0) continue
    const list = byPos.get(d.position_id) ?? []
    if (!list.some((x) => x.ticket === d.ticket)) list.push(d)
    byPos.set(d.position_id, list)
  }
  const out: Mt5Position[] = []
  for (const [pid, list] of byPos) {
    list.sort((a, b) => a.time_msc - b.time_msc || a.ticket - b.ticket)
    const ins = list.filter((d) => d.entry === 0)
    // Without the opening deal the direction and entry are unknown; skip until it arrives.
    if (!ins.length) continue
    const outs = list.filter((d) => d.entry === 1 || d.entry === 3 || d.entry === 2)
    const inVol = ins.reduce((s, d) => s + d.volume, 0)
    const outVol = outs.reduce((s, d) => s + d.volume, 0)
    const vwap = (xs: Mt5Deal[]) => {
      const v = xs.reduce((s, d) => s + d.volume, 0)
      return v > 0 ? xs.reduce((s, d) => s + d.price * d.volume, 0) / v : xs[0].price
    }
    const closed = outs.length > 0 && outVol >= inVol - 1e-9
    const sum = (k: 'commission' | 'swap' | 'fee' | 'profit') => list.reduce((s, d) => s + (Number(d[k]) || 0), 0)
    const toUtc = (ms: number) => ms - serverOffsetSec * 1000
    out.push({
      positionId: String(pid),
      symbol: ins[0].symbol,
      direction: ins[0].type === 0 ? 'buy' : 'sell',
      volume: inVol,
      openTime: toUtc(ins[0].time_msc),
      openPrice: vwap(ins),
      sl: positive(ins[0].sl),
      tp: positive(ins[0].tp),
      closed,
      closeTime: closed ? toUtc(outs[outs.length - 1].time_msc) : null,
      closePrice: closed ? vwap(outs) : null,
      commission: sum('commission'),
      swap: sum('swap'),
      fee: sum('fee'),
      profit: sum('profit'),
    })
  }
  return out
}

/** Maps a position to the MT5-owned trade columns, with dates in the user's time zone. */
export function positionToTrade(p: Mt5Position, account: string, timeZone: string): Mt5TradeRow {
  const open = inZone(p.openTime, timeZone)
  const close = p.closed && p.closeTime != null ? inZone(p.closeTime, timeZone) : null
  const risk = p.sl != null ? Math.abs(p.openPrice - p.sl) : 0
  // R needs a stop on the losing side of the entry; a stop at or beyond entry has no risk.
  const slOnLossSide = p.sl != null && (p.direction === 'buy' ? p.sl < p.openPrice : p.sl > p.openPrice)
  const move = p.closePrice != null ? (p.direction === 'buy' ? p.closePrice - p.openPrice : p.openPrice - p.closePrice) : 0
  const net = round(p.profit + p.commission + p.swap + p.fee, 2)
  const costs = round(-(p.commission + p.fee), 2)
  return {
    external_source: 'mt5',
    external_account: account,
    external_id: p.positionId,
    pair: normalizeSymbol(p.symbol),
    direction: p.direction,
    trade_date: open.date,
    entry_time: open.time,
    exit_date: close ? close.date : null,
    exit_time: close ? close.time : null,
    duration_minutes: close && p.closeTime != null ? Math.max(0, Math.round((p.closeTime - p.openTime) / 60000)) : null,
    session: sessionFor(p.openTime),
    entry_price: round(p.openPrice, 6),
    stop_loss: p.sl != null ? round(p.sl, 6) : null,
    take_profit: p.tp != null ? round(p.tp, 6) : null,
    position_size: round(p.volume, 4),
    planned_rr: slOnLossSide && p.tp != null && risk > 0 ? round(Math.abs(p.tp - p.openPrice) / risk, 2) : null,
    outcome: !p.closed ? 'open' : net > 0 ? 'win' : net < 0 ? 'loss' : 'breakeven',
    exit_price: p.closed && p.closePrice != null && p.closePrice > 0 ? round(p.closePrice, 6) : null,
    pnl: p.closed ? net : null,
    fees: p.closed ? (costs > 0 ? costs : 0) : null,
    result_r: p.closed && slOnLossSide && risk > 0 ? round(move / risk, 2) : null,
  }
}

/** Basic shape checks before anything is written. Returns a reason, or null if usable. */
export function invalidReason(t: Mt5TradeRow): string | null {
  if (!/^[A-Z0-9]{3,12}$/.test(t.pair)) return `symbol "${t.pair}" is not a valid instrument name`
  if (!(t.entry_price > 0)) return 'entry price is missing'
  if (!(t.position_size > 0)) return 'volume is missing'
  if (t.exit_date && t.exit_date < t.trade_date) return 'closes before it opens'
  return null
}
