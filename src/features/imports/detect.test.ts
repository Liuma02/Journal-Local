import { describe, expect, it } from 'vitest'
import { detectDate, detectTrade } from './detect'

describe('detectTrade', () => {
  it('reads a typical journal slide', () => {
    const { values } = detectTrade('EUR/USD Short — 14/03/2025 09:32 London\nTP hit +2.5R\nRR 1:3')
    expect(values).toMatchObject({
      pair: 'EURUSD',
      direction: 'sell',
      trade_date: '2025-03-14',
      entry_time: '09:32',
      result_r: '2.5',
      planned_rr: '3',
      outcome: 'win',
      session: 'london',
    })
  })

  it('infers outcome from a negative R and handles the minus sign', () => {
    const { values } = detectTrade('GBPJPY buy −1R')
    expect(values).toMatchObject({ pair: 'GBPJPY', direction: 'buy', result_r: '-1', outcome: 'loss' })
  })

  it('leaves direction blank when both appear', () => {
    expect(detectTrade('Planned to buy but sold early').values.direction).toBeUndefined()
  })

  it('detects indices and gold', () => {
    expect(detectTrade('XAU/USD long').values.pair).toBe('XAUUSD')
    expect(detectTrade('NAS100 short').values.pair).toBe('NAS100')
  })

  it('maps instrument nicknames', () => {
    expect(detectTrade('Daily chart\nNas').values.pair).toBe('NAS100')
    expect(detectTrade('Spooz 4H').values.pair).toBe('SPX500')
    expect(detectTrade('gold buy').values.pair).toBe('XAUUSD')
  })

  it('finds nothing in unrelated text', () => {
    expect(detectTrade('Weekly review and mindset notes').found).toEqual([])
  })
})

describe('detectDate', () => {
  it('handles common formats', () => {
    expect(detectDate('2025-03-14')).toBe('2025-03-14')
    expect(detectDate('14.03.25')).toBe('2025-03-14')
    expect(detectDate('3rd March 2025')).toBe('2025-03-03')
    expect(detectDate('March 3, 2025')).toBe('2025-03-03')
    expect(detectDate('12/31/2025')).toBe('2025-12-31') // not day-first → month-first fallback
    expect(detectDate('31/02/2025')).toBeNull()
  })

  it('handles journal-style dates with odd commas and missing years', () => {
    expect(detectDate('June 01,2023')).toBe('2023-06-01')
    expect(detectDate('Sunday July 14TH ,2023 Price Action Logs')).toBe('2023-07-14')
    expect(detectDate('Tuesday June 20th 2023 Chart Log')).toBe('2023-06-20')
    expect(detectDate('Wednesday 27th September Trade Log', 2023)).toBe('2023-09-27')
    expect(detectDate('Week 33, September 12th Chart Logs', 2023)).toBe('2023-09-12')
    expect(detectDate('Wednesday 27th September Trade Log')).toBeNull()
    expect(detectDate('Market 15 minutes after open', 2023)).toBeNull()
  })
})
