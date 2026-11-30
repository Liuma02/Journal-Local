import type { RuleAdherence, TradeOutcome } from '@/types/domain'
import { addDays, parseISODate, startOfWeek, toISODate } from '@/utils/dates'

/** Minimum trade fields the calendar needs. */
export interface CalendarTrade {
  trade_date: string
  outcome: TradeOutcome
  pnl: number | null
  result_r: number | null
  rule_adherence: RuleAdherence | null
}

export interface DayStats {
  date: string
  /** Every trade dated that day, including open and cancelled ones. */
  trades: number
  wins: number
  losses: number
  breakevens: number
  open: number
  /** Sum over closed trades only (open trades have no realised result). */
  pnl: number
  r: number
  /**
   * Rule-adherence score 0–100 over trades that recorded adherence:
   * followed = 100, partly followed = 50, broken = 0. null when none recorded.
   */
  adherence: number | null
  /** 'win' | 'loss' | 'flat' from the day's net P/L (R when no P/L was recorded); null without closed trades. */
  result: 'win' | 'loss' | 'flat' | null
}

const ADHERENCE_SCORE: Record<RuleAdherence, number> = { followed: 100, partial: 50, broken: 0 }
const round2 = (n: number) => Math.round(n * 100) / 100

export function adherenceScore(values: (RuleAdherence | null)[]): number | null {
  const scored = values.filter((v): v is RuleAdherence => v != null)
  if (!scored.length) return null
  return Math.round(scored.reduce((a, v) => a + ADHERENCE_SCORE[v], 0) / scored.length)
}

export function aggregateDays(trades: CalendarTrade[]): Map<string, DayStats> {
  const byDay = new Map<string, CalendarTrade[]>()
  for (const t of trades) byDay.set(t.trade_date, [...(byDay.get(t.trade_date) ?? []), t])
  const out = new Map<string, DayStats>()
  for (const [date, list] of byDay) {
    const closed = list.filter((t) => t.outcome === 'win' || t.outcome === 'loss' || t.outcome === 'breakeven')
    const pnl = round2(closed.reduce((a, t) => a + (t.pnl ?? 0), 0))
    const r = round2(closed.reduce((a, t) => a + (t.result_r ?? 0), 0))
    const hasPnl = closed.some((t) => t.pnl != null)
    const basis = hasPnl ? pnl : r
    out.set(date, {
      date,
      trades: list.length,
      wins: closed.filter((t) => t.outcome === 'win').length,
      losses: closed.filter((t) => t.outcome === 'loss').length,
      breakevens: closed.filter((t) => t.outcome === 'breakeven').length,
      open: list.filter((t) => t.outcome === 'open').length,
      pnl,
      r,
      adherence: adherenceScore(list.map((t) => t.rule_adherence)),
      result: closed.length ? (basis > 0 ? 'win' : basis < 0 ? 'loss' : 'flat') : null,
    })
  }
  return out
}

export interface PeriodTotals {
  trades: number
  tradingDays: number
  greenDays: number
  redDays: number
  pnl: number
  r: number
  adherence: number | null
}

export function totalsFor(days: DayStats[], adherenceValues: (RuleAdherence | null)[]): PeriodTotals {
  return {
    trades: days.reduce((a, d) => a + d.trades, 0),
    tradingDays: days.filter((d) => d.trades > 0).length,
    greenDays: days.filter((d) => d.result === 'win').length,
    redDays: days.filter((d) => d.result === 'loss').length,
    pnl: round2(days.reduce((a, d) => a + d.pnl, 0)),
    r: round2(days.reduce((a, d) => a + d.r, 0)),
    adherence: adherenceScore(adherenceValues),
  }
}

/**
 * Month grid of whole Monday–Sunday weeks covering the month.
 * Each cell carries its ISO date and whether it belongs to the displayed month.
 */
export function monthGrid(year: number, month0: number): { date: string; inMonth: boolean }[][] {
  const first = new Date(year, month0, 1)
  const last = new Date(year, month0 + 1, 0)
  let cursor = startOfWeek(first)
  const weeks: { date: string; inMonth: boolean }[][] = []
  while (cursor <= last) {
    const week = []
    for (let i = 0; i < 7; i++) {
      const d = addDays(cursor, i)
      week.push({ date: toISODate(d), inMonth: d.getMonth() === month0 })
    }
    weeks.push(week)
    cursor = addDays(cursor, 7)
  }
  return weeks
}

export function weekDates(anyDate: string): string[] {
  const start = startOfWeek(parseISODate(anyDate))
  return Array.from({ length: 7 }, (_, i) => toISODate(addDays(start, i)))
}

export type CalendarView = 'month' | 'week' | 'day'

/** Range of dates a view needs data for (the month view includes the leading/trailing days shown). */
export function viewRange(view: CalendarView, date: string): { from: string; to: string } {
  if (view === 'day') return { from: date, to: date }
  if (view === 'week') {
    const w = weekDates(date)
    return { from: w[0], to: w[6] }
  }
  const d = parseISODate(date)
  const grid = monthGrid(d.getFullYear(), d.getMonth())
  return { from: grid[0][0].date, to: grid[grid.length - 1][6].date }
}

/** Moves the anchor date by one view-sized step. */
export function shiftDate(view: CalendarView, date: string, dir: -1 | 1): string {
  const d = parseISODate(date)
  if (view === 'day') return toISODate(addDays(d, dir))
  if (view === 'week') return toISODate(addDays(d, 7 * dir))
  return toISODate(new Date(d.getFullYear(), d.getMonth() + dir, 1))
}
