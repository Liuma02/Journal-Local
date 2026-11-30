import { formatPrice } from '@/utils/format'
import type { CellFormat, CellValue } from './reportTypes'

/** Display text for a report cell (preview, PDF and PowerPoint; Excel keeps raw values). */
export function formatCell(v: CellValue, format: CellFormat | undefined, currency: string, pair?: CellValue): string {
  if (v == null || v === '') return '—'
  if (typeof v === 'string') {
    if (format === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      const [y, m, d] = v.split('-').map(Number)
      return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    }
    return v
  }
  switch (format) {
    case 'money': {
      const s = new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(v))
      return v < 0 ? `−${s}` : v > 0 ? `+${s}` : s
    }
    case 'r':
      return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}R`
    case 'percent':
      return `${(v * 100).toFixed(1)}%`
    case 'price':
      return formatPrice(v, typeof pair === 'string' ? pair : null)
    case 'number':
      return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100)
    default:
      return String(v)
  }
}

export function toneOfCell(v: CellValue, format: CellFormat | undefined): 'positive' | 'negative' | undefined {
  if (typeof v !== 'number' || (format !== 'money' && format !== 'r')) return undefined
  return v > 0 ? 'positive' : v < 0 ? 'negative' : undefined
}

/** Totals row for columns marked `total` (SUM of numeric values). */
export function totalsRow(columns: { key: string; total?: boolean }[], rows: Record<string, CellValue>[]): Record<string, CellValue> | null {
  if (!columns.some((c) => c.total) || !rows.length) return null
  return Object.fromEntries(
    columns.map((c, i) => [c.key, c.total ? Math.round(rows.reduce((a, r) => a + (typeof r[c.key] === 'number' ? (r[c.key] as number) : 0), 0) * 100) / 100 : i === 0 ? 'Total' : null]),
  )
}

export function safeFileName(s: string): string {
  return s.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim()
}
