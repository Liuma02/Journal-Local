import { describe, expect, it } from 'vitest'
import { durationMinutes, emptyTradeForm, formatDuration, normalisePair, parseDecimal, parseTags, plannedRiskReward, resultInR, validateTradeForm } from './tradeForm'

const base = () => ({ ...emptyTradeForm('2026-11-24'), pair: 'EUR/USD' })

describe('trade form helpers', () => {
  it('normalises pairs', () => {
    expect(normalisePair('eur/usd')).toBe('EURUSD')
    expect(normalisePair(' GBP-JPY ')).toBe('GBPJPY')
  })

  it('parses decimals with either separator', () => {
    expect(parseDecimal('1.08450')).toBe(1.0845)
    expect(parseDecimal('1,0845')).toBe(1.0845)
    expect(parseDecimal('1,234.50')).toBe(1234.5)
    expect(parseDecimal('−120')).toBe(-120)
    expect(parseDecimal('abc')).toBeNaN()
    expect(parseDecimal('')).toBeNaN()
  })

  it('computes planned R:R only for valid levels', () => {
    expect(plannedRiskReward('buy', 1.1, 1.095, 1.11)).toBe(2)
    expect(plannedRiskReward('sell', 1.1, 1.105, 1.085)).toBe(3)
    expect(plannedRiskReward('buy', 1.1, 1.105, 1.11)).toBeNull() // stop above entry on a buy
  })

  it('computes duration across days and rejects negative spans', () => {
    expect(durationMinutes('2026-11-24', '09:15', '', '10:45')).toBe(90)
    expect(durationMinutes('2026-11-24', '22:00', '2026-11-25', '01:30')).toBe(210)
    expect(durationMinutes('2026-11-24', '10:00', '', '09:00')).toBeNull()
    expect(formatDuration(210)).toBe('3h 30m')
    expect(formatDuration(1500)).toBe('1d 1h')
  })

  it('computes R from P/L and risk', () => {
    expect(resultInR(250, 100)).toBe(2.5)
    expect(resultInR(-100, 0)).toBeNull()
  })

  it('dedupes tags', () => {
    expect(parseTags('A+ setup, news,  A+ setup ,,')).toEqual(['A+ setup', 'news'])
  })
})

describe('validateTradeForm', () => {
  it('accepts a minimal trade and derives R:R and duration', () => {
    const { input, errors } = validateTradeForm({
      ...base(),
      entry_price: '1.10000',
      stop_loss: '1.09500',
      take_profit: '1.11000',
      entry_time: '09:00',
      exit_time: '10:30',
    })
    expect(errors).toEqual({})
    expect(input).toMatchObject({ pair: 'EURUSD', planned_rr: 2, duration_minutes: 90, outcome: 'open', tags: [] })
  })

  it('keeps a typed R:R over the derived one', () => {
    const { input } = validateTradeForm({ ...base(), entry_price: '1.1', stop_loss: '1.095', take_profit: '1.11', planned_rr: '1.5' })
    expect(input?.planned_rr).toBe(1.5)
  })

  it('requires date and pair', () => {
    const { input, errors } = validateTradeForm({ ...base(), trade_date: '', pair: '' })
    expect(input).toBeNull()
    expect(errors.trade_date).toBeTruthy()
    expect(errors.pair).toBeTruthy()
  })

  it('enforces stop/target sides for the direction', () => {
    const { errors } = validateTradeForm({ ...base(), direction: 'sell', entry_price: '1.1', stop_loss: '1.09', take_profit: '1.12' })
    expect(errors.stop_loss).toMatch(/above entry/)
    expect(errors.take_profit).toMatch(/below entry/)
  })

  it('rejects P/L that contradicts the outcome (mirrors the DB check)', () => {
    expect(validateTradeForm({ ...base(), outcome: 'win', pnl: '-10' }).errors.pnl).toBeTruthy()
    expect(validateTradeForm({ ...base(), outcome: 'loss', pnl: '10' }).errors.pnl).toBeTruthy()
    expect(validateTradeForm({ ...base(), outcome: 'loss', pnl: '-10', result_r: '-1' }).errors).toEqual({})
  })

  it('enforces numeric precision from the schema', () => {
    expect(validateTradeForm({ ...base(), entry_price: '1.1234567' }).errors.entry_price).toMatch(/6 decimal/)
    expect(validateTradeForm({ ...base(), position_size: '0.12345' }).errors.position_size).toMatch(/4 decimal/)
    expect(validateTradeForm({ ...base(), pnl: '10.555' }).errors.pnl).toMatch(/2 decimal/)
    expect(validateTradeForm({ ...base(), risk_percent: '150' }).errors.risk_percent).toBeTruthy()
    expect(validateTradeForm({ ...base(), entry_price: '0' }).errors.entry_price).toBeTruthy()
  })

  it('rejects an exit date before the trade date', () => {
    expect(validateTradeForm({ ...base(), exit_date: '2026-11-20' }).errors.exit_date).toBeTruthy()
  })
})
