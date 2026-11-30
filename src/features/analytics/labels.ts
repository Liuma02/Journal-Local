import { ADHERENCE_LABELS, SESSION_LABELS, type StrategyOption, type TradeSummaryRow } from '@/types/domain'
import { parseISODate } from '@/utils/dates'
import { WEEKDAY_NAMES, type Dimension } from './metrics'

export interface AnalyticsFilters {
  pair: string
  session: string
  strategyId: string
  direction: string
  adherence: string
}
export const NO_FILTERS: AnalyticsFilters = { pair: '', session: '', strategyId: '', direction: '', adherence: '' }

export function applyFilters(rows: TradeSummaryRow[], f: AnalyticsFilters): TradeSummaryRow[] {
  return rows.filter(
    (t) =>
      (!f.pair || t.pair === f.pair) &&
      (!f.session || (t.session ?? 'unassigned') === f.session) &&
      (!f.strategyId || (t.strategy_id ?? 'none') === f.strategyId) &&
      (!f.direction || t.direction === f.direction) &&
      (!f.adherence || (t.rule_adherence ?? 'unrecorded') === f.adherence),
  )
}

/** Human label for a breakdown key. */
export function labelFor(dim: Dimension, key: string, strategies: StrategyOption[]): string {
  switch (dim) {
    case 'session':
      return key === 'unassigned' ? 'No session' : (SESSION_LABELS[key as keyof typeof SESSION_LABELS] ?? key)
    case 'strategy':
      return key === 'none' ? 'No strategy' : (strategies.find((s) => s.id === key)?.name ?? 'Deleted strategy')
    case 'month':
      return parseISODate(`${key}-01`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
    case 'direction':
      return key === 'buy' ? 'Buy' : 'Sell'
    case 'weekday':
      return WEEKDAY_NAMES[Number(key)] ?? key
    case 'adherence':
      return key === 'unrecorded' ? 'Not recorded' : ADHERENCE_LABELS[key as keyof typeof ADHERENCE_LABELS]
    default:
      return key
  }
}

