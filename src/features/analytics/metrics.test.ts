import { describe, expect, it } from 'vitest'
import { breakdown, consecutiveStreaks, dailyPerformance, equityCurve, isoWeekKey, maxDrawdown, rDistribution, sessionPerformance, summarise, weekdayIndex, type BreakdownTrade, type MetricTrade } from './metrics'

const t = (over: Partial<MetricTrade>): MetricTrade => ({
  trade_date: '2026-11-02',
  entry_time: '09:00',
  outcome: 'win',
  pnl: 0,
  result_r: 0,
  planned_rr: null,
  session: 'london',
  ...over,
})

const sample: MetricTrade[] = [
  t({ trade_date: '2026-11-02', entry_time: '08:00', outcome: 'win', pnl: 200, result_r: 2, planned_rr: 2 }),
  t({ trade_date: '2026-11-02', entry_time: '14:00', outcome: 'loss', pnl: -100, result_r: -1, planned_rr: 3, session: 'new_york' }),
  t({ trade_date: '2026-11-03', outcome: 'loss', pnl: -100, result_r: -1, planned_rr: 2 }),
  t({ trade_date: '2026-11-04', outcome: 'breakeven', pnl: 0, result_r: 0 }),
  t({ trade_date: '2026-11-05', outcome: 'win', pnl: 300, result_r: 3, session: 'new_york' }),
  t({ trade_date: '2026-11-06', outcome: 'open', pnl: null, result_r: null, planned_rr: 1 }),
  t({ trade_date: '2026-11-06', outcome: 'cancelled', pnl: null, result_r: null }),
]

describe('summarise', () => {
  it('returns empty-safe values for no trades', () => {
    const s = summarise([])
    expect(s.totalTrades).toBe(0)
    expect(s.winRate).toBeNull()
    expect(s.profitFactor).toBeNull()
    expect(s.expectancyR).toBeNull()
    expect(s.netPnl).toBe(0)
    expect(s.maxDrawdown).toBe(0)
  })

  it('counts trades and excludes open/cancelled from closed statistics', () => {
    const s = summarise(sample)
    expect(s.totalTrades).toBe(7)
    expect(s.closedTrades).toBe(5)
    expect(s.openTrades).toBe(1)
    expect(s.wins).toBe(2)
    expect(s.losses).toBe(2)
    expect(s.breakevens).toBe(1)
    expect(s.winRate).toBeCloseTo(0.4)
    expect(s.lossRate).toBeCloseTo(0.4)
  })

  it('keeps money and R separate', () => {
    const s = summarise(sample)
    expect(s.netPnl).toBe(300)
    expect(s.grossProfit).toBe(500)
    expect(s.grossLoss).toBe(-200)
    expect(s.totalR).toBe(3)
  })

  it('computes profit factor, averages and expectancy', () => {
    const s = summarise(sample)
    expect(s.profitFactor).toBeCloseTo(2.5)
    expect(s.averageWin).toBe(250)
    expect(s.averageLoss).toBe(-100)
    expect(s.averageWinR).toBe(2.5)
    expect(s.averageLossR).toBe(-1)
    expect(s.averagePlannedRR).toBe(2) // (2+3+2+1)/4 — includes the open trade's plan
    expect(s.averageRealisedR).toBeCloseTo(0.6) // 3R over 5 closed trades
    expect(s.expectancyR).toBeCloseTo(0.4 * 2.5 - 0.4 * 1) // 0.6
  })

  it('reports infinite profit factor when there are no losses', () => {
    expect(summarise([t({ pnl: 50 })]).profitFactor).toBe(Infinity)
  })

  it('orders trades by date and time regardless of input order', () => {
    const s = summarise([...sample].reverse())
    expect(s.maxDrawdown).toBe(200)
    expect(s.maxConsecutiveLosses).toBe(2)
  })
})

describe('maxDrawdown', () => {
  it('measures peak-to-trough from zero', () => {
    expect(maxDrawdown([100, -50, -80, 200, -30], null).amount).toBe(130)
  })
  it('counts an initial losing run', () => {
    expect(maxDrawdown([-40, -10, 30], null).amount).toBe(50)
  })
  it('returns percentage of peak balance when a starting balance is known', () => {
    const r = maxDrawdown([1000, -2200], 10000)
    expect(r.amount).toBe(2200)
    expect(r.pct).toBeCloseTo(0.2)
  })
})

describe('consecutiveStreaks', () => {
  it('resets streaks on breakeven', () => {
    const outcomes = ['win', 'win', 'breakeven', 'win', 'loss', 'loss', 'loss', 'win'] as const
    expect(consecutiveStreaks(outcomes.map((outcome) => ({ outcome })))).toEqual({ wins: 2, losses: 3 })
  })
})

describe('grouping', () => {
  it('builds a cumulative equity curve from closed trades only', () => {
    const c = equityCurve(sample)
    expect(c).toHaveLength(5)
    expect(c.map((p) => p.equity)).toEqual([200, 100, 0, 0, 300])
    expect(c.at(-1)?.equityR).toBe(3)
  })
  it('groups daily performance in date order', () => {
    const d = dailyPerformance(sample)
    expect(d.map((x) => x.key)).toEqual(['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'])
    expect(d[0]).toMatchObject({ trades: 2, pnl: 100, r: 1, wins: 1, losses: 1 })
  })
  it('groups by session, with unassigned trades kept', () => {
    const s = sessionPerformance([...sample, t({ session: null, pnl: 10, result_r: 0.1 })])
    const byKey = Object.fromEntries(s.map((x) => [x.key, x]))
    expect(byKey.london.trades).toBe(3)
    expect(byKey.new_york.pnl).toBe(200)
    expect(byKey.unassigned.trades).toBe(1)
  })
})

describe('analytics breakdowns', () => {
  const bt = (trade_date: string, outcome: 'win' | 'loss' | 'breakeven' | 'open', pnl: number | null, result_r: number | null, extra: Record<string, unknown> = {}) =>
    ({ trade_date, entry_time: null, outcome, pnl, result_r, planned_rr: null, session: 'london', pair: 'EURUSD', direction: 'buy', rule_adherence: 'followed', strategy_id: 's1', ...extra }) as BreakdownTrade

  const trades = [
    bt('2026-11-02', 'win', 200, 2),
    bt('2026-11-03', 'loss', -100, -1, { pair: 'GBPUSD', direction: 'sell', rule_adherence: 'broken' }),
    bt('2026-11-09', 'win', 100, 1, { session: null, strategy_id: null }),
    bt('2026-12-01', 'breakeven', 0, 0),
    bt('2026-12-02', 'open', null, null),
  ]

  it('groups by pair with profit factor and average R', () => {
    const g = Object.fromEntries(breakdown(trades, 'pair').map((x) => [x.key, x]))
    expect(g.EURUSD).toMatchObject({ trades: 3, wins: 2, losses: 0, pnl: 300, r: 3, avgR: 1, profitFactor: Infinity })
    expect(g.GBPUSD).toMatchObject({ trades: 1, losses: 1, pnl: -100, profitFactor: 0, winRate: 0 })
  })

  it('orders time and weekday dimensions and labels missing values', () => {
    expect(breakdown(trades, 'month').map((g) => g.key)).toEqual(['2026-11', '2026-12'])
    expect(breakdown(trades, 'weekday').map((g) => g.key)).toEqual(['0', '1']) // Mondays and Tuesdays
    expect(breakdown(trades, 'session').map((g) => g.key)).toContain('unassigned')
    expect(breakdown(trades, 'strategy').map((g) => g.key)).toContain('none')
    expect(breakdown(trades, 'adherence').map((g) => g.key)).toEqual(['followed', 'broken'])
    expect(breakdown(trades, 'direction').find((g) => g.key === 'sell')?.trades).toBe(1)
  })

  it('computes ISO weeks and weekdays', () => {
    expect(isoWeekKey('2026-11-26')).toBe('2026-W48')
    expect(isoWeekKey('2027-01-01')).toBe('2026-W53')
    expect(isoWeekKey('2024-12-30')).toBe('2025-W01')
    expect(weekdayIndex('2026-11-23')).toBe(0)
    expect(weekdayIndex('2026-11-29')).toBe(6)
  })

  it('buckets realised R for the distribution chart', () => {
    const d = rDistribution([...trades, bt('2026-11-04', 'loss', -300, -3.5), bt('2026-11-05', 'win', 400, 4)])
    expect(Object.fromEntries(d.map((b) => [b.label, b.count]))).toMatchObject({ 'Loss ≥ 3R': 1, 'Loss ≤ 1R': 1, '0R': 1, 'Win ≤ 1R': 1, 'Win 1–2R': 1, 'Win ≥ 3R': 1 })
    expect(d.reduce((a, b) => a + b.count, 0)).toBe(6)
  })
})
