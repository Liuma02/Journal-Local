import type { TradeSummaryRow, TradingSession } from '@/types/domain'

/**
 * Pure performance calculations. No I/O, so every platform shares them and
 * they are unit-tested in metrics.test.ts. Formulas are documented in
 * docs/METRICS.md.
 *
 * Money (pnl, account currency) and R-multiples (result_r) are always kept in
 * separate fields and never mixed.
 */

export type MetricTrade = Pick<
  TradeSummaryRow,
  'trade_date' | 'entry_time' | 'outcome' | 'pnl' | 'result_r' | 'planned_rr' | 'session'
>

const CLOSED = new Set(['win', 'loss', 'breakeven'])

export function isClosed(t: Pick<MetricTrade, 'outcome'>): boolean {
  return CLOSED.has(t.outcome)
}

export function sortChronologically<T extends Pick<MetricTrade, 'trade_date' | 'entry_time'>>(trades: T[]): T[] {
  return [...trades].sort((a, b) => {
    const d = a.trade_date.localeCompare(b.trade_date)
    return d !== 0 ? d : (a.entry_time ?? '').localeCompare(b.entry_time ?? '')
  })
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp

export interface PerformanceSummary {
  /** Every trade in the set, including open and cancelled trades. */
  totalTrades: number
  closedTrades: number
  openTrades: number
  wins: number
  losses: number
  breakevens: number
  /** wins ÷ closed trades (breakevens count as closed). null when nothing is closed. */
  winRate: number | null
  lossRate: number | null
  /** gross profit ÷ |gross loss|. Infinity when there are profits but no losses; null with neither. */
  profitFactor: number | null
  netPnl: number
  grossProfit: number
  grossLoss: number
  totalR: number
  averageWin: number | null
  averageLoss: number | null
  averageWinR: number | null
  averageLossR: number | null
  /** Mean of planned risk-to-reward over trades that recorded one. */
  averagePlannedRR: number | null
  /** Mean realised R over closed trades that recorded one. */
  averageRealisedR: number | null
  /** Expected R per closed trade = winRate × avgWinR − lossRate × |avgLossR|. */
  expectancyR: number | null
  maxDrawdown: number
  maxDrawdownR: number
  /** Drawdown as a share of peak balance; only when a starting balance is known. */
  maxDrawdownPct: number | null
  maxConsecutiveWins: number
  maxConsecutiveLosses: number
}

export function summarise(trades: MetricTrade[], startingBalance?: number | null): PerformanceSummary {
  const ordered = sortChronologically(trades)
  const closed = ordered.filter(isClosed)
  const wins = closed.filter((t) => t.outcome === 'win')
  const losses = closed.filter((t) => t.outcome === 'loss')
  const breakevens = closed.filter((t) => t.outcome === 'breakeven')

  const pnls = closed.map((t) => t.pnl ?? 0)
  const grossProfit = sum(pnls.filter((p) => p > 0))
  const grossLoss = sum(pnls.filter((p) => p < 0))
  const netPnl = sum(pnls)
  const totalR = sum(closed.map((t) => t.result_r ?? 0))

  const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : null)
  const winPnls = wins.map((t) => t.pnl).filter((x): x is number => x != null)
  const lossPnls = losses.map((t) => t.pnl).filter((x): x is number => x != null)
  const winRs = wins.map((t) => t.result_r).filter((x): x is number => x != null)
  const lossRs = losses.map((t) => t.result_r).filter((x): x is number => x != null)
  const planned = ordered.map((t) => t.planned_rr).filter((x): x is number => x != null)
  const realised = closed.map((t) => t.result_r).filter((x): x is number => x != null)

  const winRate = closed.length ? wins.length / closed.length : null
  const lossRate = closed.length ? losses.length / closed.length : null
  const avgWinR = mean(winRs)
  const avgLossR = mean(lossRs)

  let profitFactor: number | null = null
  if (grossLoss < 0) profitFactor = grossProfit / Math.abs(grossLoss)
  else if (grossProfit > 0) profitFactor = Infinity

  const expectancyR =
    winRate == null || lossRate == null ? null : winRate * (avgWinR ?? 0) - lossRate * Math.abs(avgLossR ?? 0)

  const dd = maxDrawdown(closed.map((t) => t.pnl ?? 0), startingBalance ?? null)
  const ddR = maxDrawdown(closed.map((t) => t.result_r ?? 0), null)
  const streaks = consecutiveStreaks(closed)

  return {
    totalTrades: ordered.length,
    closedTrades: closed.length,
    openTrades: ordered.filter((t) => t.outcome === 'open').length,
    wins: wins.length,
    losses: losses.length,
    breakevens: breakevens.length,
    winRate,
    lossRate,
    profitFactor,
    netPnl: round(netPnl),
    grossProfit: round(grossProfit),
    grossLoss: round(grossLoss),
    totalR: round(totalR),
    averageWin: mean(winPnls),
    averageLoss: mean(lossPnls),
    averageWinR: avgWinR,
    averageLossR: avgLossR,
    averagePlannedRR: mean(planned),
    averageRealisedR: mean(realised),
    expectancyR,
    maxDrawdown: round(dd.amount),
    maxDrawdownR: round(ddR.amount),
    maxDrawdownPct: dd.pct,
    maxConsecutiveWins: streaks.wins,
    maxConsecutiveLosses: streaks.losses,
  }
}

/**
 * Largest peak-to-trough decline of the cumulative series, returned as a
 * positive number. The running peak starts at 0 (or at the starting balance
 * when given), so an initial losing run counts as drawdown.
 */
export function maxDrawdown(changes: number[], startingBalance: number | null): { amount: number; pct: number | null } {
  let equity = startingBalance ?? 0
  let peak = equity
  let worst = 0
  let worstPct: number | null = startingBalance != null ? 0 : null
  for (const c of changes) {
    equity += c
    if (equity > peak) peak = equity
    const dd = peak - equity
    if (dd > worst) worst = dd
    if (startingBalance != null && peak > 0) worstPct = Math.max(worstPct ?? 0, dd / peak)
  }
  return { amount: worst, pct: worstPct }
}

export function consecutiveStreaks(closed: Pick<MetricTrade, 'outcome'>[]): { wins: number; losses: number } {
  let w = 0
  let l = 0
  let bestW = 0
  let bestL = 0
  for (const t of closed) {
    if (t.outcome === 'win') {
      w += 1
      l = 0
    } else if (t.outcome === 'loss') {
      l += 1
      w = 0
    } else {
      // A breakeven ends both streaks.
      w = 0
      l = 0
    }
    bestW = Math.max(bestW, w)
    bestL = Math.max(bestL, l)
  }
  return { wins: bestW, losses: bestL }
}

export interface EquityPoint {
  index: number
  date: string
  equity: number
  equityR: number
}

export function equityCurve(trades: MetricTrade[]): EquityPoint[] {
  let equity = 0
  let equityR = 0
  return sortChronologically(trades)
    .filter(isClosed)
    .map((t, i) => {
      equity += t.pnl ?? 0
      equityR += t.result_r ?? 0
      return { index: i + 1, date: t.trade_date, equity: round(equity), equityR: round(equityR) }
    })
}

export interface GroupPerformance {
  key: string
  /** Closed trades in the group. */
  trades: number
  wins: number
  losses: number
  pnl: number
  r: number
  winRate: number | null
  /** Mean realised R per closed trade (trades without an R count as 0). */
  avgR: number | null
  /** Gross profit ÷ |gross loss| in money; Infinity with profits and no losses. */
  profitFactor: number | null
}

/** Groups closed trades by any key and computes per-group performance. */
export function groupPerformance<T extends MetricTrade>(trades: T[], keyOf: (t: T) => string): GroupPerformance[] {
  const map = new Map<string, { key: string; trades: number; wins: number; losses: number; pnl: number; r: number; gp: number; gl: number }>()
  for (const t of trades.filter(isClosed)) {
    const key = keyOf(t)
    const g = map.get(key) ?? { key, trades: 0, wins: 0, losses: 0, pnl: 0, r: 0, gp: 0, gl: 0 }
    g.trades += 1
    if (t.outcome === 'win') g.wins += 1
    if (t.outcome === 'loss') g.losses += 1
    const p = t.pnl ?? 0
    g.pnl += p
    if (p > 0) g.gp += p
    if (p < 0) g.gl += p
    g.r += t.result_r ?? 0
    map.set(key, g)
  }
  return [...map.values()].map(({ gp, gl, ...g }) => ({
    ...g,
    pnl: round(g.pnl),
    r: round(g.r),
    winRate: g.trades ? g.wins / g.trades : null,
    avgR: g.trades ? round(g.r / g.trades) : null,
    profitFactor: gl < 0 ? gp / Math.abs(gl) : gp > 0 ? Infinity : null,
  }))
}

const groupBy = groupPerformance

export function dailyPerformance(trades: MetricTrade[]): GroupPerformance[] {
  return groupBy(trades, (t) => t.trade_date).sort((a, b) => a.key.localeCompare(b.key))
}

export function sessionPerformance(trades: MetricTrade[]): (GroupPerformance & { key: TradingSession | 'unassigned' })[] {
  return groupBy(trades, (t) => t.session ?? 'unassigned').sort((a, b) => b.trades - a.trades) as (GroupPerformance & {
    key: TradingSession | 'unassigned'
  })[]
}

/* ---------- Breakdown dimensions (Analytics) ---------- */

export type BreakdownTrade = MetricTrade & Pick<TradeSummaryRow, 'pair' | 'direction' | 'rule_adherence' | 'strategy_id'>

export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Monday-based weekday index (0 = Monday) of a YYYY-MM-DD date, independent of timezone. */
export function weekdayIndex(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number)
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
}

/** ISO-8601 week key, e.g. "2026-W48" (weeks start Monday; week 1 contains the first Thursday). */
export function isoWeekKey(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  const day = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - day + 3) // Thursday of this week
  const weekYear = date.getUTCFullYear()
  const week = 1 + Math.floor((date.getTime() - Date.UTC(weekYear, 0, 1)) / 86400000 / 7)
  return `${weekYear}-W${String(week).padStart(2, '0')}`
}

export type Dimension = 'pair' | 'session' | 'strategy' | 'week' | 'month' | 'year' | 'direction' | 'weekday' | 'adherence'

export const DIMENSION_LABELS: Record<Dimension, string> = {
  pair: 'Currency pair',
  session: 'Session',
  strategy: 'Strategy',
  week: 'Week',
  month: 'Month',
  year: 'Year',
  direction: 'Buy vs sell',
  weekday: 'Day of week',
  adherence: 'Rule adherence',
}

export function dimensionKey(dim: Dimension, t: BreakdownTrade): string {
  switch (dim) {
    case 'pair':
      return t.pair
    case 'session':
      return t.session ?? 'unassigned'
    case 'strategy':
      return t.strategy_id ?? 'none'
    case 'week':
      return isoWeekKey(t.trade_date)
    case 'month':
      return t.trade_date.slice(0, 7)
    case 'year':
      return t.trade_date.slice(0, 4)
    case 'direction':
      return t.direction
    case 'weekday':
      return String(weekdayIndex(t.trade_date))
    case 'adherence':
      return t.rule_adherence ?? 'unrecorded'
  }
}

/** Breakdown sorted chronologically for time dimensions, by fixed order for weekdays, else by trade count. */
export function breakdown(trades: BreakdownTrade[], dim: Dimension): GroupPerformance[] {
  const groups = groupPerformance(trades, (t) => dimensionKey(dim, t))
  if (dim === 'week' || dim === 'month' || dim === 'year' || dim === 'weekday') return groups.sort((a, b) => a.key.localeCompare(b.key))
  if (dim === 'adherence') {
    const order = ['followed', 'partial', 'broken', 'unrecorded']
    return groups.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
  }
  return groups.sort((a, b) => b.trades - a.trades || a.key.localeCompare(b.key))
}

export interface DistributionBucket {
  label: string
  min: number
  max: number
  count: number
}

/**
 * Win/loss distribution: closed trades with a recorded R, counted by size of the result.
 * Buckets hold magnitudes (0, 1], (1, 2], (2, 3) and ≥ 3 on each side, so a full −1R stop-loss
 * is a "Loss ≤ 1R". A result of exactly 0 has its own "0R" bucket.
 */
export function rDistribution(trades: MetricTrade[]): DistributionBucket[] {
  const edges: [string, number, number][] = [
    ['Loss ≥ 3R', -Infinity, -3],
    ['Loss 2–3R', -3, -2],
    ['Loss 1–2R', -2, -1],
    ['Loss ≤ 1R', -1, 0],
    ['0R', 0, 0],
    ['Win ≤ 1R', 0, 1],
    ['Win 1–2R', 1, 2],
    ['Win 2–3R', 2, 3],
    ['Win ≥ 3R', 3, Infinity],
  ]
  const buckets = edges.map(([label, min, max]) => ({ label, min, max, count: 0 }))
  for (const t of trades.filter(isClosed)) {
    const r = t.result_r
    if (r == null) continue
    let i: number
    if (r === 0) i = 4
    else if (r <= -3) i = 0
    else if (r >= 3) i = 8
    else if (r < 0) i = r < -2 ? 1 : r < -1 ? 2 : 3
    else i = r <= 1 ? 5 : r <= 2 ? 6 : 7
    buckets[i].count += 1
  }
  return buckets
}
