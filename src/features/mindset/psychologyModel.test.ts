import { describe, expect, it } from 'vitest'
import { disciplineScore, emotionAverages, emotionOutcomes, flagCounts, flagOutcomes, linkEntries, type PsyEntry, type PsyTrade } from './psychologyModel'
import { byCategory, mistakeTotals, monthlyCounts, recurring, seenBefore, type MistakeRow } from '@/features/mistakes/mistakesModel'

const e = (id: string, entry_date: string, over: Partial<PsyEntry> = {}): PsyEntry => ({
  id,
  entry_date,
  trade_id: null,
  confidence: null,
  fear: null,
  greed: null,
  patience: null,
  frustration: null,
  discipline: null,
  overtrading: false,
  revenge_trading: false,
  fomo: false,
  ...over,
})
const t = (id: string, trade_date: string, outcome: PsyTrade['outcome'], result_r: number | null): PsyTrade => ({ id, trade_date, outcome, result_r, pnl: null, rule_adherence: null })

describe('psychology model', () => {
  const trades = [t('a', '2026-11-02', 'win', 2), t('b', '2026-11-02', 'loss', -1), t('c', '2026-11-03', 'loss', -1), t('d', '2026-11-04', 'win', 3)]
  const entries = [
    e('1', '2026-11-02', { confidence: 8, discipline: 9 }), // daily entry → trades a and b
    e('2', '2026-11-03', { trade_id: 'c', confidence: 2, frustration: 9, discipline: 3, revenge_trading: true }),
    e('3', '2026-11-04', { trade_id: 'd', confidence: 7, discipline: 8 }),
  ]

  it('averages ratings and scores discipline', () => {
    const a = emotionAverages(entries)
    expect(a.confidence).toEqual({ avg: 5.67, n: 3 })
    expect(a.fear).toEqual({ avg: null, n: 0 })
    expect(disciplineScore(entries)).toBe(67)
    expect(disciplineScore([e('x', '2026-11-01')])).toBeNull()
    expect(flagCounts(entries)).toEqual({ overtrading: 0, revenge_trading: 1, fomo: 0 })
  })

  it('links daily entries to that day’s trades and trade entries to their trade', () => {
    const pairs = linkEntries(entries, trades).map((p) => `${p.entry.id}:${p.trade.id}`)
    expect(pairs).toEqual(['1:a', '1:b', '2:c', '3:d'])
  })

  it('compares results across emotion levels', () => {
    const o = emotionOutcomes(entries, trades)
    expect(o.confidence.high).toEqual({ trades: 3, winRate: 2 / 3, avgR: 1.33 })
    expect(o.confidence.low).toEqual({ trades: 1, winRate: 0, avgR: -1 })
    expect(o.confidence.mid.trades).toBe(0)
  })

  it('compares flagged and unflagged trades', () => {
    const f = flagOutcomes(entries, trades)
    expect(f.revenge_trading.flagged).toEqual({ trades: 1, winRate: 0, avgR: -1 })
    expect(f.revenge_trading.clear).toEqual({ trades: 3, winRate: 2 / 3, avgR: 1.33 })
  })
})

describe('mistakes model', () => {
  const m = (id: string, mistake_date: string, category: string, financial_impact: number | null, r_impact: number | null, is_repeat = false): MistakeRow => ({ id, mistake_date, category, financial_impact, r_impact, is_repeat })
  const rows = [m('1', '2026-10-02', 'Entered too early', -100, -1), m('2', '2026-11-05', 'entered too early ', -50, -0.5, true), m('3', '2026-11-06', 'Oversized position', -200, -2), m('4', '2026-11-07', 'Ignored news', null, null)]

  it('groups categories case-insensitively with totals', () => {
    expect(byCategory(rows)[0]).toEqual({ category: 'Entered too early', count: 2, money: -150, r: -1.5, repeats: 1, lastDate: '2026-11-05' })
    expect(recurring(rows).map((c) => c.category)).toEqual(['Entered too early'])
    expect(mistakeTotals(rows)).toEqual({ count: 4, money: -350, r: -3.5, repeatRate: 0.25 })
    expect(monthlyCounts(rows)).toEqual([
      { month: '2026-10', count: 1, r: -1 },
      { month: '2026-11', count: 3, r: -2.5 },
    ])
  })

  it('detects categories seen before', () => {
    expect(seenBefore(rows, 'ENTERED TOO EARLY', '2026-11-30')).toBe(true)
    expect(seenBefore(rows, 'Oversized position', '2026-11-01')).toBe(false)
    expect(seenBefore(rows, 'Oversized position', '2026-11-06', '3')).toBe(false)
    expect(seenBefore(rows, '', '2026-11-06')).toBe(false)
  })
})
