import { describe, expect, it } from 'vitest'
import { isValidRange, rangeForPreset, startOfWeek, toISODate } from './dates'

// Thursday 26 November 2026
const today = new Date(2026, 10, 26)

describe('date ranges', () => {
  it('starts weeks on Monday', () => {
    expect(toISODate(startOfWeek(today))).toBe('2026-11-23')
    expect(toISODate(startOfWeek(new Date(2026, 10, 29)))).toBe('2026-11-23') // Sunday
    expect(toISODate(startOfWeek(new Date(2026, 10, 30)))).toBe('2026-11-30') // Monday
  })
  it('builds preset ranges', () => {
    expect(rangeForPreset('day', today)).toEqual({ from: '2026-11-26', to: '2026-11-26' })
    expect(rangeForPreset('week', today)).toEqual({ from: '2026-11-23', to: '2026-11-29' })
    expect(rangeForPreset('month', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(rangeForPreset('quarter', today)).toEqual({ from: '2026-10-01', to: '2026-12-31' })
    expect(rangeForPreset('year', today)).toEqual({ from: '2026-01-01', to: '2026-12-31' })
    expect(rangeForPreset('month', new Date(2028, 1, 10))).toEqual({ from: '2028-02-01', to: '2028-02-29' })
  })
  it('validates custom ranges', () => {
    expect(isValidRange({ from: '2026-01-01', to: '2026-02-01' })).toBe(true)
    expect(isValidRange({ from: '2026-03-01', to: '2026-02-01' })).toBe(false)
    expect(isValidRange({ from: '', to: '2026-02-01' })).toBe(false)
  })
})
