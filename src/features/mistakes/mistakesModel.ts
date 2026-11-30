import type { Mistake } from '@/types/domain'

export type MistakeRow = Pick<Mistake, 'id' | 'mistake_date' | 'category' | 'financial_impact' | 'r_impact' | 'is_repeat'>

const round2 = (n: number) => Math.round(n * 100) / 100
const norm = (s: string) => s.trim().toLowerCase()

export interface CategoryStats {
  category: string
  count: number
  /** Sum of recorded financial impact (negative = cost). */
  money: number
  r: number
  repeats: number
  lastDate: string
}

export function byCategory(rows: MistakeRow[]): CategoryStats[] {
  const map = new Map<string, CategoryStats>()
  const first = new Map<string, string>()
  for (const m of rows) {
    const key = norm(m.category)
    const g = map.get(key) ?? { category: m.category.trim(), count: 0, money: 0, r: 0, repeats: 0, lastDate: m.mistake_date }
    g.count += 1
    g.money += m.financial_impact ?? 0
    g.r += m.r_impact ?? 0
    if (m.is_repeat) g.repeats += 1
    if (m.mistake_date > g.lastDate) g.lastDate = m.mistake_date
    // Show the spelling used the first time the category was logged.
    if (!first.has(key) || m.mistake_date < first.get(key)!) {
      first.set(key, m.mistake_date)
      g.category = m.category.trim()
    }
    map.set(key, g)
  }
  return [...map.values()].map((g) => ({ ...g, money: round2(g.money), r: round2(g.r) })).sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
}

/** Categories that happened more than once in the period, or were flagged as a repeat. */
export function recurring(rows: MistakeRow[]): CategoryStats[] {
  return byCategory(rows).filter((c) => c.count > 1 || c.repeats > 0)
}

export function monthlyCounts(rows: MistakeRow[]): { month: string; count: number; r: number }[] {
  const map = new Map<string, { month: string; count: number; r: number }>()
  for (const m of rows) {
    const month = m.mistake_date.slice(0, 7)
    const g = map.get(month) ?? { month, count: 0, r: 0 }
    g.count += 1
    g.r = round2(g.r + (m.r_impact ?? 0))
    map.set(month, g)
  }
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month))
}

export function mistakeTotals(rows: MistakeRow[]) {
  return {
    count: rows.length,
    money: round2(rows.reduce((a, m) => a + (m.financial_impact ?? 0), 0)),
    r: round2(rows.reduce((a, m) => a + (m.r_impact ?? 0), 0)),
    repeatRate: rows.length ? rows.filter((m) => m.is_repeat).length / rows.length : null,
  }
}

/** True when the same category (case-insensitive) was logged on or before this date by another entry. */
export function seenBefore(history: { category: string; mistake_date: string; id?: string }[], category: string, date: string, excludeId?: string): boolean {
  const c = norm(category)
  return !!c && history.some((h) => h.id !== excludeId && norm(h.category) === c && h.mistake_date <= date)
}
