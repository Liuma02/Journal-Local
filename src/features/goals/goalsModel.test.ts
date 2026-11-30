import { describe, expect, it } from 'vitest'
import { linesToList, weeklyProgress, type GoalTrade } from './goalsModel'

const empty = { target_r: null, target_amount: null, max_weekly_loss: null, max_daily_loss: null, max_trades_per_day: null, risk_per_trade: null, target_win_rate: null, focus_pairs: [], sessions: [] }
const t = (trade_date: string, outcome: GoalTrade['outcome'], pnl: number | null, result_r: number | null, extra: Partial<GoalTrade> = {}): GoalTrade => ({
  trade_date,
  outcome,
  pnl,
  result_r,
  risk_percent: null,
  pair: 'EURUSD',
  session: 'london',
  ...extra,
})

describe('weeklyProgress', () => {
  it('returns nothing for an empty plan (no invented goals)', () => {
    expect(weeklyProgress(empty, [t('2026-11-23', 'win', 100, 1)])).toEqual([])
  })

  it('tracks targets and limits from the week’s trades', () => {
    const trades = [
      t('2026-11-23', 'win', 300, 3, { risk_percent: 1 }),
      t('2026-11-24', 'loss', -150, -1.5, { risk_percent: 1.5, pair: 'GBPJPY', session: 'new_york' }),
      t('2026-11-24', 'loss', -100, -1, { risk_percent: 1 }),
      t('2026-11-24', 'cancelled', null, null),
    ]
    const g = Object.fromEntries(
      weeklyProgress({ ...empty, target_r: 4, target_amount: 50, max_weekly_loss: 500, max_daily_loss: 200, max_trades_per_day: 2, risk_per_trade: 1, target_win_rate: 50, focus_pairs: ['EURUSD'], sessions: ['london'] }, trades).map((x) => [x.id, x]),
    )
    expect(g.target_r).toMatchObject({ actual: 0.5, status: 'on_track', ratio: 0.125 })
    expect(g.target_amount).toMatchObject({ actual: 50, status: 'met', ratio: 1 })
    expect(g.max_weekly_loss).toMatchObject({ actual: 0, status: 'within' })
    expect(g.max_daily_loss).toMatchObject({ actual: 250, status: 'breached', detail: 'Exceeded on 1 day' })
    // Cancelled trades don't count toward the trades-per-day limit.
    expect(g.max_trades_per_day).toMatchObject({ actual: 2, status: 'within' })
    expect(g.risk_per_trade).toMatchObject({ actual: 1.5, status: 'breached' })
    expect(g.target_win_rate).toMatchObject({ actual: 33.33, status: 'behind' })
    expect(g.focus_pairs).toMatchObject({ actual: 75, status: 'behind' })
    expect(g.sessions).toMatchObject({ status: 'behind', detail: '3 of 4' })
  })

  it('reports no data rather than zero when nothing is closed', () => {
    const [g] = weeklyProgress({ ...empty, target_r: 3 }, [t('2026-11-23', 'open', null, null)])
    expect(g.status).toBe('no_data')
  })

  it('splits lists on lines and commas', () => {
    expect(linesToList('EURUSD, gbpusd\n\nXAUUSD')).toEqual(['EURUSD', 'gbpusd', 'XAUUSD'])
  })
})
