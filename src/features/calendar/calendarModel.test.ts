import { describe, expect, it } from 'vitest'
import { adherenceScore, aggregateDays, monthGrid, shiftDate, totalsFor, viewRange, weekDates, type CalendarTrade } from './calendarModel'

const t = (trade_date: string, outcome: CalendarTrade['outcome'], pnl: number | null, result_r: number | null, rule_adherence: CalendarTrade['rule_adherence'] = null): CalendarTrade => ({
  trade_date,
  outcome,
  pnl,
  result_r,
  rule_adherence,
})

describe('calendar model', () => {
  it('aggregates trades per day from real trade dates', () => {
    const days = aggregateDays([
      t('2026-11-02', 'win', 200, 2, 'followed'),
      t('2026-11-02', 'loss', -100, -1, 'partial'),
      t('2026-11-02', 'open', null, null, null),
      t('2026-11-03', 'loss', -50, -0.5, 'broken'),
      t('2026-11-04', 'breakeven', 0, 0),
    ])
    expect(days.get('2026-11-02')).toMatchObject({ trades: 3, wins: 1, losses: 1, open: 1, pnl: 100, r: 1, adherence: 75, result: 'win' })
    expect(days.get('2026-11-03')).toMatchObject({ trades: 1, pnl: -50, result: 'loss', adherence: 0 })
    expect(days.get('2026-11-04')).toMatchObject({ result: 'flat', adherence: null })
    expect(days.has('2026-11-05')).toBe(false)
  })

  it('uses R for the day result when no P/L was recorded, and ignores open-only days', () => {
    const days = aggregateDays([t('2026-11-02', 'win', null, 1.5), t('2026-11-03', 'open', null, null)])
    expect(days.get('2026-11-02')?.result).toBe('win')
    expect(days.get('2026-11-03')?.result).toBeNull()
  })

  it('scores rule adherence', () => {
    expect(adherenceScore(['followed', 'broken', null])).toBe(50)
    expect(adherenceScore([null])).toBeNull()
  })

  it('totals a period', () => {
    const trades = [t('2026-11-02', 'win', 200, 2, 'followed'), t('2026-11-03', 'loss', -50, -0.5, 'followed')]
    expect(totalsFor([...aggregateDays(trades).values()], trades.map((x) => x.rule_adherence))).toEqual({ trades: 2, tradingDays: 2, greenDays: 1, redDays: 1, pnl: 150, r: 1.5, adherence: 100 })
  })

  it('builds Monday-first month grids', () => {
    const grid = monthGrid(2026, 10) // November 2026 starts on a Sunday
    expect(grid[0][0]).toEqual({ date: '2026-10-26', inMonth: false })
    expect(grid[0][6]).toEqual({ date: '2026-11-01', inMonth: true })
    expect(grid[grid.length - 1][6].date).toBe('2026-12-06')
    expect(grid.flat().filter((c) => c.inMonth)).toHaveLength(30)
  })

  it('computes view ranges and navigation', () => {
    expect(weekDates('2026-11-26')).toEqual(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'])
    expect(viewRange('week', '2026-11-26')).toEqual({ from: '2026-11-23', to: '2026-11-29' })
    expect(viewRange('day', '2026-11-26')).toEqual({ from: '2026-11-26', to: '2026-11-26' })
    expect(viewRange('month', '2026-11-26')).toEqual({ from: '2026-10-26', to: '2026-12-06' })
    expect(shiftDate('month', '2026-01-31', 1)).toBe('2026-02-01')
    expect(shiftDate('week', '2026-11-26', -1)).toBe('2026-11-19')
    expect(shiftDate('day', '2026-12-31', 1)).toBe('2027-01-01')
  })
})
