export function formatMoney(value: number | null | undefined, currency = 'USD', opts: { sign?: boolean } = {}): string {
  if (value == null || Number.isNaN(value)) return '—'
  const s = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value))
  if (value < 0) return `−${s}`
  return opts.sign && value > 0 ? `+${s}` : s
}

/**
 * Prices keep the instrument's usual precision, so 1.0850 is not shown as 1.085:
 * 4 decimals for most FX pairs, 3 for JPY pairs, 2 for metals, crypto and indices.
 */
export function formatPrice(value: number | null | undefined, pair?: string | null): string {
  if (value == null || Number.isNaN(value)) return '—'
  const p = (pair ?? '').toUpperCase()
  const fx = /^[A-Z]{6}$/.test(p) && !/^(XAU|XAG|BTC|ETH)/.test(p)
  const min = !p ? 0 : p.includes('JPY') ? 3 : fx ? 4 : 2
  return value.toLocaleString(undefined, { minimumFractionDigits: min, maximumFractionDigits: Math.max(min, 6) })
}

export function formatR(value: number | null | undefined, opts: { sign?: boolean } = { sign: true }): string {
  if (value == null || Number.isNaN(value)) return '—'
  const s = Math.abs(value).toFixed(2)
  if (value < 0) return `−${s}R`
  return opts.sign && value > 0 ? `+${s}R` : `${s}R`
}

export function formatPercent(value: number | null | undefined, dp = 1): string {
  if (value == null || Number.isNaN(value)) return '—'
  return `${(value * 100).toFixed(dp)}%`
}

export function formatRatio(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—'
  if (value === Infinity) return '∞'
  return value.toFixed(2)
}

export function toneOf(value: number | null | undefined): 'positive' | 'negative' | 'neutral' {
  if (value == null || value === 0) return 'neutral'
  return value > 0 ? 'positive' : 'negative'
}
