import { describe, expect, it } from 'vitest'
import { formatPrice } from './format'

describe('formatPrice', () => {
  it('keeps the instrument precision', () => {
    expect(formatPrice(1.085, 'EURUSD')).toBe((1.085).toLocaleString(undefined, { minimumFractionDigits: 4 }))
    expect(formatPrice(1.08456, 'EURUSD')).toBe((1.08456).toLocaleString(undefined, { minimumFractionDigits: 5 }))
    expect(formatPrice(151.2, 'USDJPY')).toBe((151.2).toLocaleString(undefined, { minimumFractionDigits: 3 }))
    expect(formatPrice(2350, 'XAUUSD')).toBe((2350).toLocaleString(undefined, { minimumFractionDigits: 2 }))
    expect(formatPrice(18000.5, 'NAS100')).toBe((18000.5).toLocaleString(undefined, { minimumFractionDigits: 2 }))
    expect(formatPrice(null, 'EURUSD')).toBe('—')
  })
})
