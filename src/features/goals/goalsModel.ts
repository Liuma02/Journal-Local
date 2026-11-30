import type { Trade, WeeklyPlanRecord } from '@/types/domain'

export type GoalTrade = Pick<Trade, 'trade_date' | 'outcome' | 'pnl' | 'result_r' | 'risk_percent' | 'pair' | 'session'>

export type GoalStatus = 'met' | 'on_track' | 'behind' | 'breached' | 'within' | 'no_data'

export interface GoalProgress {
  id: string
  label: string
  /** Display-ready actual value and target. */
  actual: number | null
  target: number
  unit: 'r' | 'money' | 'percent' | 'count'
  /** 0–1 for progress bars (capped at 1). Targets count up; limits show how much of the allowance is used. */
  ratio: number
  kind: 'target' | 'limit'
  status: GoalStatus
  detail?: string
}

const CLOSED = new Set(['win', 'loss', 'breakeven'])
const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Compares a week's trades with that week's plan. Only targets the user actually set
 * are returned, so an empty plan produces no fabricated goals.
 */
export function weeklyProgress(plan: Pick<WeeklyPlanRecord, 'target_r' | 'target_amount' | 'max_weekly_loss' | 'max_daily_loss' | 'max_trades_per_day' | 'risk_per_trade' | 'target_win_rate' | 'focus_pairs' | 'sessions'>, trades: GoalTrade[]): GoalProgress[] {
  const closed = trades.filter((t) => CLOSED.has(t.outcome))
  const netR = round2(closed.reduce((a, t) => a + (t.result_r ?? 0), 0))
  const netPnl = round2(closed.reduce((a, t) => a + (t.pnl ?? 0), 0))
  const out: GoalProgress[] = []
  const up = (actual: number, target: number) => (target > 0 ? Math.max(0, Math.min(1, actual / target)) : actual >= target ? 1 : 0)

  if (plan.target_r != null) {
    out.push({ id: 'target_r', label: 'Weekly target (R)', actual: netR, target: plan.target_r, unit: 'r', kind: 'target', ratio: up(netR, plan.target_r), status: !closed.length ? 'no_data' : netR >= plan.target_r ? 'met' : netR > 0 ? 'on_track' : 'behind' })
  }
  if (plan.target_amount != null) {
    out.push({ id: 'target_amount', label: 'Weekly target (money)', actual: netPnl, target: plan.target_amount, unit: 'money', kind: 'target', ratio: up(netPnl, plan.target_amount), status: !closed.length ? 'no_data' : netPnl >= plan.target_amount ? 'met' : netPnl > 0 ? 'on_track' : 'behind' })
  }
  if (plan.max_weekly_loss != null) {
    const lost = Math.max(0, -netPnl)
    out.push({
      id: 'max_weekly_loss',
      label: 'Maximum weekly loss',
      actual: lost,
      target: plan.max_weekly_loss,
      unit: 'money',
      kind: 'limit',
      ratio: plan.max_weekly_loss > 0 ? Math.min(1, lost / plan.max_weekly_loss) : lost > 0 ? 1 : 0,
      status: !closed.length ? 'no_data' : lost > plan.max_weekly_loss ? 'breached' : 'within',
    })
  }

  const byDay = new Map<string, GoalTrade[]>()
  for (const t of trades) byDay.set(t.trade_date, [...(byDay.get(t.trade_date) ?? []), t])

  if (plan.max_daily_loss != null) {
    let worst = 0
    let breaches = 0
    for (const list of byDay.values()) {
      const dayPnl = list.filter((t) => CLOSED.has(t.outcome)).reduce((a, t) => a + (t.pnl ?? 0), 0)
      const lost = Math.max(0, -dayPnl)
      worst = Math.max(worst, lost)
      if (lost > plan.max_daily_loss) breaches += 1
    }
    out.push({
      id: 'max_daily_loss',
      label: 'Maximum daily loss',
      actual: round2(worst),
      target: plan.max_daily_loss,
      unit: 'money',
      kind: 'limit',
      ratio: plan.max_daily_loss > 0 ? Math.min(1, worst / plan.max_daily_loss) : worst > 0 ? 1 : 0,
      status: !closed.length ? 'no_data' : breaches ? 'breached' : 'within',
      detail: breaches ? `Exceeded on ${breaches} day${breaches === 1 ? '' : 's'}` : 'Worst day shown',
    })
  }
  if (plan.max_trades_per_day != null) {
    const counts = [...byDay.values()].map((l) => l.filter((t) => t.outcome !== 'cancelled').length)
    const most = counts.length ? Math.max(...counts) : 0
    const over = counts.filter((c) => c > plan.max_trades_per_day!).length
    out.push({
      id: 'max_trades_per_day',
      label: 'Maximum trades per day',
      actual: most,
      target: plan.max_trades_per_day,
      unit: 'count',
      kind: 'limit',
      ratio: Math.min(1, most / plan.max_trades_per_day),
      status: !trades.length ? 'no_data' : over ? 'breached' : 'within',
      detail: over ? `Exceeded on ${over} day${over === 1 ? '' : 's'}` : 'Busiest day shown',
    })
  }
  if (plan.risk_per_trade != null) {
    const risks = trades.map((t) => t.risk_percent).filter((x): x is number => x != null)
    const max = risks.length ? Math.max(...risks) : null
    const over = risks.filter((r) => r > plan.risk_per_trade!).length
    out.push({
      id: 'risk_per_trade',
      label: 'Risk per trade',
      actual: max,
      target: plan.risk_per_trade,
      unit: 'percent',
      kind: 'limit',
      ratio: max == null || plan.risk_per_trade <= 0 ? 0 : Math.min(1, max / plan.risk_per_trade),
      status: max == null ? 'no_data' : over ? 'breached' : 'within',
      detail: max == null ? 'No risk % recorded' : over ? `${over} trade${over === 1 ? '' : 's'} above plan` : 'Highest risk taken',
    })
  }
  if (plan.target_win_rate != null) {
    const wins = closed.filter((t) => t.outcome === 'win').length
    const rate = closed.length ? round2((wins / closed.length) * 100) : null
    out.push({
      id: 'target_win_rate',
      label: 'Target win rate',
      actual: rate,
      target: plan.target_win_rate,
      unit: 'percent',
      kind: 'target',
      ratio: rate == null ? 0 : up(rate, plan.target_win_rate),
      status: rate == null ? 'no_data' : rate >= plan.target_win_rate ? 'met' : 'behind',
      detail: closed.length ? `${wins} of ${closed.length} closed trades` : undefined,
    })
  }
  if (plan.focus_pairs.length) {
    const inFocus = trades.filter((t) => plan.focus_pairs.includes(t.pair)).length
    out.push({
      id: 'focus_pairs',
      label: 'Trades in focus pairs',
      actual: trades.length ? round2((inFocus / trades.length) * 100) : null,
      target: 100,
      unit: 'percent',
      kind: 'target',
      ratio: trades.length ? inFocus / trades.length : 0,
      status: !trades.length ? 'no_data' : inFocus === trades.length ? 'met' : 'behind',
      detail: `${inFocus} of ${trades.length} · ${plan.focus_pairs.join(', ')}`,
    })
  }
  if (plan.sessions.length) {
    const inSession = trades.filter((t) => t.session && plan.sessions.includes(t.session)).length
    out.push({
      id: 'sessions',
      label: 'Trades in planned sessions',
      actual: trades.length ? round2((inSession / trades.length) * 100) : null,
      target: 100,
      unit: 'percent',
      kind: 'target',
      ratio: trades.length ? inSession / trades.length : 0,
      status: !trades.length ? 'no_data' : inSession === trades.length ? 'met' : 'behind',
      detail: `${inSession} of ${trades.length}`,
    })
  }
  return out
}

/** Text area content ↔ list (one item per line). */
export function linesToList(text: string): string[] {
  return text
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean)
}
