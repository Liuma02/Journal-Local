import type { RuleAdherence, Trade, TradeDirection, TradeInput, TradeOutcome, TradingSession } from '@/types/domain'
import { TRADING_SESSIONS } from '@/types/domain'

/**
 * Trade form state is kept as strings (exactly what the user typed) and converted to
 * typed database values in one place, with validation matching the SQL constraints in
 * supabase/migrations/20261126000001_core_schema.sql.
 */
export interface TradeFormValues {
  trade_date: string
  entry_time: string
  exit_date: string
  exit_time: string
  duration_minutes: string
  pair: string
  session: string
  direction: TradeDirection
  strategy_id: string
  entry_price: string
  stop_loss: string
  take_profit: string
  position_size: string
  risk_percent: string
  risk_amount: string
  planned_rr: string
  outcome: TradeOutcome
  exit_price: string
  pnl: string
  fees: string
  result_r: string
  emotional_state: string
  rule_adherence: string
  analysis: string
  lessons: string
  tags: string
}

export type FormErrors = Partial<Record<keyof TradeFormValues, string>>

export const COMMON_PAIRS = [
  'EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'NZDUSD',
  'EURGBP', 'EURJPY', 'GBPJPY', 'EURCHF', 'AUDJPY', 'CADJPY', 'CHFJPY', 'EURAUD', 'GBPAUD',
  'EURCAD', 'GBPCAD', 'AUDCAD', 'AUDNZD', 'NZDJPY', 'GBPCHF', 'XAUUSD', 'XAGUSD',
]

export function emptyTradeForm(today: string): TradeFormValues {
  return {
    trade_date: today,
    entry_time: '',
    exit_date: '',
    exit_time: '',
    duration_minutes: '',
    pair: '',
    session: '',
    direction: 'buy',
    strategy_id: '',
    entry_price: '',
    stop_loss: '',
    take_profit: '',
    position_size: '',
    risk_percent: '',
    risk_amount: '',
    planned_rr: '',
    outcome: 'open',
    exit_price: '',
    pnl: '',
    fees: '',
    result_r: '',
    emotional_state: '',
    rule_adherence: '',
    analysis: '',
    lessons: '',
    tags: '',
  }
}

const str = (v: number | string | null | undefined) => (v == null ? '' : String(v))
const time = (v: string | null) => (v ? v.slice(0, 5) : '')

export function formFromTrade(t: Trade): TradeFormValues {
  return {
    trade_date: t.trade_date,
    entry_time: time(t.entry_time),
    exit_date: t.exit_date ?? '',
    exit_time: time(t.exit_time),
    duration_minutes: str(t.duration_minutes),
    pair: t.pair,
    session: t.session ?? '',
    direction: t.direction,
    strategy_id: t.strategy_id ?? '',
    entry_price: str(t.entry_price),
    stop_loss: str(t.stop_loss),
    take_profit: str(t.take_profit),
    position_size: str(t.position_size),
    risk_percent: str(t.risk_percent),
    risk_amount: str(t.risk_amount),
    planned_rr: str(t.planned_rr),
    outcome: t.outcome,
    exit_price: str(t.exit_price),
    pnl: str(t.pnl),
    fees: str(t.fees),
    result_r: str(t.result_r),
    emotional_state: t.emotional_state ?? '',
    rule_adherence: t.rule_adherence ?? '',
    analysis: t.analysis ?? '',
    lessons: t.lessons ?? '',
    tags: t.tags.join(', '),
  }
}

/** "EUR/USD", "eur usd", "EUR-USD" → "EURUSD". */
export function normalisePair(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/**
 * Accepts "1.08450", "1,0845" (comma decimal) and "1,234.50" (thousands separator).
 * Returns NaN for anything else.
 */
export function parseDecimal(raw: string): number {
  let s = raw.trim().replace(/\s/g, '').replace(/^−/, '-')
  if (s === '') return NaN
  if (s.includes(',') && s.includes('.')) s = s.replace(/,/g, '')
  else if (s.includes(',')) s = s.replace(',', '.')
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN
  return Number(s)
}

/** Planned reward:risk from entry, stop and target; null when the levels don't form a valid trade. */
export function plannedRiskReward(direction: TradeDirection, entry: number, stop: number, target: number): number | null {
  if (![entry, stop, target].every((n) => Number.isFinite(n) && n > 0)) return null
  const valid = direction === 'buy' ? stop < entry && entry < target : target < entry && entry < stop
  if (!valid) return null
  return Math.round((Math.abs(target - entry) / Math.abs(entry - stop)) * 100) / 100
}

/** Minutes between entry and exit; null if either side is missing or exit is earlier. */
export function durationMinutes(tradeDate: string, entryTime: string, exitDate: string, exitTime: string): number | null {
  if (!tradeDate || !entryTime || !exitTime) return null
  const start = Date.parse(`${tradeDate}T${entryTime}:00Z`)
  const end = Date.parse(`${exitDate || tradeDate}T${exitTime}:00Z`)
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null
  return Math.round((end - start) / 60000)
}

/** Realised R from money P/L and the amount risked. */
export function resultInR(pnl: number, riskAmount: number): number | null {
  if (!Number.isFinite(pnl) || !Number.isFinite(riskAmount) || riskAmount <= 0) return null
  return Math.round((pnl / riskAmount) * 100) / 100
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes == null) return '—'
  if (minutes < 60) return `${minutes}m`
  const d = Math.floor(minutes / 1440)
  const h = Math.floor((minutes % 1440) / 60)
  const m = minutes % 60
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ')
}

export function parseTags(raw: string): string[] {
  const seen = new Set<string>()
  for (const t of raw.split(',')) {
    const tag = t.trim().replace(/\s+/g, ' ').slice(0, 40)
    if (tag) seen.add(tag)
  }
  return [...seen].slice(0, 30)
}

interface NumSpec {
  /** Digits allowed before the decimal point (from the SQL numeric precision). */
  int: number
  dp: number
  min?: number
  minExclusive?: boolean
  max?: number
  integer?: boolean
}

const SPECS = {
  price: { int: 12, dp: 6, min: 0, minExclusive: true },
  size: { int: 10, dp: 4, min: 0, minExclusive: true },
  percent: { int: 3, dp: 3, min: 0, max: 100 },
  money: { int: 14, dp: 2 },
  moneyPositive: { int: 14, dp: 2, min: 0 },
  r: { int: 6, dp: 2 },
  rPositive: { int: 6, dp: 2, min: 0 },
  minutes: { int: 9, dp: 0, min: 0, integer: true },
} satisfies Record<string, NumSpec>

function checkNumber(raw: string, spec: NumSpec): { value: number | null; error?: string } {
  if (raw.trim() === '') return { value: null }
  const n = parseDecimal(raw)
  if (Number.isNaN(n)) return { value: null, error: 'Enter a number.' }
  const [intPart, frac = ''] = Math.abs(n).toString().includes('e') ? ['x'.repeat(99), ''] : Math.abs(n).toString().split('.')
  if (spec.integer && frac) return { value: null, error: 'Enter a whole number.' }
  if (frac.length > spec.dp) return { value: null, error: `Use at most ${spec.dp} decimal places.` }
  if (intPart.length > spec.int) return { value: null, error: 'That number is too large.' }
  if (spec.min != null && (spec.minExclusive ? n <= spec.min : n < spec.min)) {
    return { value: null, error: spec.minExclusive ? 'Must be greater than 0.' : 'Cannot be negative.' }
  }
  if (spec.max != null && n > spec.max) return { value: null, error: `Must be ${spec.max} or less.` }
  return { value: n }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

/** Validates the form and converts it to database values. `input` is null when there are errors. */
export function validateTradeForm(f: TradeFormValues): { input: Omit<TradeInput, 'client_ref' | 'source_import_id'> | null; errors: FormErrors } {
  const errors: FormErrors = {}
  const num = (key: keyof TradeFormValues, spec: NumSpec) => {
    const r = checkNumber(f[key] as string, spec)
    if (r.error) errors[key] = r.error
    return r.value
  }

  if (!DATE_RE.test(f.trade_date) || Number.isNaN(Date.parse(f.trade_date))) errors.trade_date = 'Choose the trade date.'
  if (f.exit_date && (!DATE_RE.test(f.exit_date) || Number.isNaN(Date.parse(f.exit_date)))) errors.exit_date = 'Invalid date.'
  else if (f.exit_date && f.trade_date && f.exit_date < f.trade_date) errors.exit_date = 'Exit date cannot be before the trade date.'
  if (f.entry_time && !TIME_RE.test(f.entry_time)) errors.entry_time = 'Use HH:MM.'
  if (f.exit_time && !TIME_RE.test(f.exit_time)) errors.exit_time = 'Use HH:MM.'

  const pair = normalisePair(f.pair)
  if (!pair) errors.pair = 'Enter the currency pair.'
  else if (!/^[A-Z0-9]{3,12}$/.test(pair)) errors.pair = 'Use 3–12 letters or digits, e.g. EURUSD.'

  const session = f.session ? (f.session as TradingSession) : null
  if (session && !TRADING_SESSIONS.includes(session)) errors.session = 'Unknown session.'

  const entry_price = num('entry_price', SPECS.price)
  const stop_loss = num('stop_loss', SPECS.price)
  const take_profit = num('take_profit', SPECS.price)
  const exit_price = num('exit_price', SPECS.price)
  const position_size = num('position_size', SPECS.size)
  const risk_percent = num('risk_percent', SPECS.percent)
  const risk_amount = num('risk_amount', SPECS.moneyPositive)
  let planned_rr = num('planned_rr', SPECS.rPositive)
  const pnl = num('pnl', SPECS.money)
  const fees = num('fees', SPECS.moneyPositive)
  const result_r = num('result_r', SPECS.r)
  let duration_minutes = num('duration_minutes', SPECS.minutes)

  if (entry_price != null && stop_loss != null) {
    if (f.direction === 'buy' && stop_loss >= entry_price) errors.stop_loss = 'For a buy, the stop-loss must be below entry.'
    if (f.direction === 'sell' && stop_loss <= entry_price) errors.stop_loss = 'For a sell, the stop-loss must be above entry.'
  }
  if (entry_price != null && take_profit != null) {
    if (f.direction === 'buy' && take_profit <= entry_price) errors.take_profit = 'For a buy, the take-profit must be above entry.'
    if (f.direction === 'sell' && take_profit >= entry_price) errors.take_profit = 'For a sell, the take-profit must be below entry.'
  }

  if (f.outcome === 'win' && pnl != null && pnl < 0) errors.pnl = 'A winning trade cannot have a negative P/L.'
  if (f.outcome === 'loss' && pnl != null && pnl > 0) errors.pnl = 'A losing trade cannot have a positive P/L.'
  if (f.outcome === 'win' && result_r != null && result_r < 0) errors.result_r = 'A winning trade cannot have a negative R.'
  if (f.outcome === 'loss' && result_r != null && result_r > 0) errors.result_r = 'A losing trade cannot have a positive R.'

  if (f.emotional_state.length > 120) errors.emotional_state = 'Keep this under 120 characters.'
  const adherence = f.rule_adherence ? (f.rule_adherence as RuleAdherence) : null

  // Derived values fill blanks only; anything the user typed wins.
  if (planned_rr == null && entry_price != null && stop_loss != null && take_profit != null) {
    planned_rr = plannedRiskReward(f.direction, entry_price, stop_loss, take_profit)
  }
  if (duration_minutes == null) duration_minutes = durationMinutes(f.trade_date, f.entry_time, f.exit_date, f.exit_time)

  if (Object.keys(errors).length) return { input: null, errors }
  return {
    errors,
    input: {
      trade_date: f.trade_date,
      entry_time: f.entry_time || null,
      exit_date: f.exit_date || null,
      exit_time: f.exit_time || null,
      duration_minutes,
      pair,
      session,
      direction: f.direction,
      strategy_id: f.strategy_id || null,
      entry_price,
      stop_loss,
      take_profit,
      position_size,
      risk_percent,
      risk_amount,
      planned_rr,
      outcome: f.outcome,
      exit_price,
      pnl,
      fees,
      result_r,
      emotional_state: f.emotional_state.trim() || null,
      rule_adherence: adherence,
      analysis: f.analysis.trim() || null,
      lessons: f.lessons.trim() || null,
      tags: parseTags(f.tags),
    },
  }
}
