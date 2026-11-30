import { BEHAVIOUR_FLAGS, EMOTIONS, type BehaviourFlag, type Emotion, type PsychologyEntry, type TradeSummaryRow } from '@/types/domain'

export type PsyEntry = Pick<PsychologyEntry, 'id' | 'entry_date' | 'trade_id' | Emotion | BehaviourFlag>
export type PsyTrade = Pick<TradeSummaryRow, 'id' | 'trade_date' | 'outcome' | 'result_r' | 'pnl' | 'rule_adherence'>

const CLOSED = new Set(['win', 'loss', 'breakeven'])
const round2 = (n: number) => Math.round(n * 100) / 100
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

/** Average of each 0–10 scale over the entries that recorded it. */
export function emotionAverages(entries: PsyEntry[]): Record<Emotion, { avg: number | null; n: number }> {
  return Object.fromEntries(
    EMOTIONS.map((e) => {
      const xs = entries.map((x) => x[e]).filter((v): v is number => v != null)
      const m = mean(xs)
      return [e, { avg: m == null ? null : round2(m), n: xs.length }]
    }),
  ) as Record<Emotion, { avg: number | null; n: number }>
}

/**
 * Discipline score 0–100: the mean self-rated discipline (0–10) × 10.
 * Shown alongside the rule-adherence score from trades, which is measured independently.
 */
export function disciplineScore(entries: PsyEntry[]): number | null {
  const m = emotionAverages(entries).discipline.avg
  return m == null ? null : Math.round(m * 10)
}

export function flagCounts(entries: PsyEntry[]): Record<BehaviourFlag, number> {
  return Object.fromEntries(BEHAVIOUR_FLAGS.map((f) => [f, entries.filter((e) => e[f]).length])) as Record<BehaviourFlag, number>
}

/**
 * Pairs each entry with the trades it describes: the linked trade when there is one,
 * otherwise every trade on the entry's date (a daily journal entry covers that day).
 */
export function linkEntries(entries: PsyEntry[], trades: PsyTrade[]): { entry: PsyEntry; trade: PsyTrade }[] {
  const byId = new Map(trades.map((t) => [t.id, t]))
  const byDate = new Map<string, PsyTrade[]>()
  for (const t of trades) byDate.set(t.trade_date, [...(byDate.get(t.trade_date) ?? []), t])
  const out: { entry: PsyEntry; trade: PsyTrade }[] = []
  for (const e of entries) {
    const linked = e.trade_id ? [byId.get(e.trade_id)].filter((t): t is PsyTrade => !!t) : (byDate.get(e.entry_date) ?? [])
    for (const t of linked) out.push({ entry: e, trade: t })
  }
  return out
}

export interface OutcomeStats {
  trades: number
  winRate: number | null
  avgR: number | null
}

function stats(trades: PsyTrade[]): OutcomeStats {
  // A trade can be described by several entries; count it once per group.
  const unique = [...new Map(trades.map((t) => [t.id, t])).values()].filter((t) => CLOSED.has(t.outcome))
  const rs = unique.map((t) => t.result_r).filter((r): r is number => r != null)
  const m = mean(rs)
  return {
    trades: unique.length,
    winRate: unique.length ? unique.filter((t) => t.outcome === 'win').length / unique.length : null,
    avgR: m == null ? null : round2(m),
  }
}

export const LEVELS = [
  { id: 'low', label: 'Low (0–3)', min: 0, max: 3 },
  { id: 'mid', label: 'Medium (4–6)', min: 4, max: 6 },
  { id: 'high', label: 'High (7–10)', min: 7, max: 10 },
] as const

/** For each emotion, trade results when it was rated low, medium or high. */
export function emotionOutcomes(entries: PsyEntry[], trades: PsyTrade[]): Record<Emotion, Record<(typeof LEVELS)[number]['id'], OutcomeStats>> {
  const pairs = linkEntries(entries, trades)
  return Object.fromEntries(
    EMOTIONS.map((e) => [
      e,
      Object.fromEntries(LEVELS.map((l) => [l.id, stats(pairs.filter((p) => p.entry[e] != null && p.entry[e]! >= l.min && p.entry[e]! <= l.max).map((p) => p.trade))])),
    ]),
  ) as Record<Emotion, Record<(typeof LEVELS)[number]['id'], OutcomeStats>>
}

/** Trade results when a behaviour flag was recorded vs when it wasn't. */
export function flagOutcomes(entries: PsyEntry[], trades: PsyTrade[]): Record<BehaviourFlag, { flagged: OutcomeStats; clear: OutcomeStats }> {
  const pairs = linkEntries(entries, trades)
  return Object.fromEntries(
    BEHAVIOUR_FLAGS.map((f) => {
      const flaggedIds = new Set(pairs.filter((p) => p.entry[f]).map((p) => p.trade.id))
      const described = [...new Map(pairs.map((p) => [p.trade.id, p.trade])).values()]
      return [f, { flagged: stats(described.filter((t) => flaggedIds.has(t.id))), clear: stats(described.filter((t) => !flaggedIds.has(t.id))) }]
    }),
  ) as Record<BehaviourFlag, { flagged: OutcomeStats; clear: OutcomeStats }>
}
