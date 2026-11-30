/**
 * Date helpers. Trade dates are stored as calendar dates (YYYY-MM-DD) in the
 * trader's own timezone, so all range maths here works on local calendar dates.
 * Weeks start on Monday.
 */
export type RangePreset = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'custom'

export interface DateRange {
  from: string
  to: string
}

export function toISODate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function startOfWeek(d: Date): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const offset = (r.getDay() + 6) % 7 // Monday = 0
  r.setDate(r.getDate() - offset)
  return r
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  r.setDate(r.getDate() + n)
  return r
}

export function rangeForPreset(preset: Exclude<RangePreset, 'custom'>, today = new Date()): DateRange {
  const y = today.getFullYear()
  const m = today.getMonth()
  switch (preset) {
    case 'day':
      return { from: toISODate(today), to: toISODate(today) }
    case 'week': {
      const s = startOfWeek(today)
      return { from: toISODate(s), to: toISODate(addDays(s, 6)) }
    }
    case 'month':
      return { from: toISODate(new Date(y, m, 1)), to: toISODate(new Date(y, m + 1, 0)) }
    case 'quarter': {
      const q = Math.floor(m / 3) * 3
      return { from: toISODate(new Date(y, q, 1)), to: toISODate(new Date(y, q + 3, 0)) }
    }
    case 'year':
      return { from: `${y}-01-01`, to: `${y}-12-31` }
  }
}

export function isValidRange(r: DateRange): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(r.from) && /^\d{4}-\d{2}-\d{2}$/.test(r.to) && r.from <= r.to
}

export function formatDateShort(iso: string): string {
  return parseISODate(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export function formatDateLong(iso: string): string {
  return parseISODate(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}
