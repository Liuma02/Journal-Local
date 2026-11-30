import { getSupabase } from '@/lib/supabase/client'
import type { DailyReview, TradeSummaryRow, WeeklyPlan } from '@/types/domain'
import type { DateRange } from '@/utils/dates'

const TRADE_SUMMARY_COLUMNS =
  'id, trade_date, entry_time, pair, session, direction, outcome, pnl, result_r, planned_rr, rule_adherence, strategy_id'

const num = (v: unknown) => (v == null ? null : Number(v))

function toTradeRow(r: Record<string, unknown>): TradeSummaryRow {
  return {
    ...(r as unknown as TradeSummaryRow),
    pnl: num(r.pnl),
    result_r: num(r.result_r),
    planned_rr: num(r.planned_rr),
  }
}

/** All trades in an inclusive date range. RLS restricts rows to the signed-in user. */
export async function fetchTradesInRange(range: DateRange): Promise<TradeSummaryRow[]> {
  const rows: TradeSummaryRow[] = []
  const pageSize = 1000
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await getSupabase()
      .from('trades')
      .select(TRADE_SUMMARY_COLUMNS)
      .gte('trade_date', range.from)
      .lte('trade_date', range.to)
      .order('trade_date', { ascending: true })
      .order('entry_time', { ascending: true, nullsFirst: true })
      .range(from, from + pageSize - 1)
    if (error) throw error
    rows.push(...(data ?? []).map(toTradeRow))
    if (!data || data.length < pageSize) break
  }
  return rows
}

export async function fetchRecentTrades(limit = 6): Promise<TradeSummaryRow[]> {
  const { data, error } = await getSupabase()
    .from('trades')
    .select(TRADE_SUMMARY_COLUMNS)
    .order('trade_date', { ascending: false })
    .order('entry_time', { ascending: false, nullsFirst: false })
    .limit(limit)
  if (error) throw error
  return (data ?? []).map(toTradeRow)
}

export async function fetchWeeklyPlan(weekStart: string): Promise<WeeklyPlan | null> {
  const { data, error } = await getSupabase()
    .from('weekly_plans')
    .select('id, week_start, target_r, target_amount, max_weekly_loss, max_daily_loss, max_trades_per_day, risk_per_trade, target_win_rate, objective')
    .eq('week_start', weekStart)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const r = data as Record<string, unknown>
  return {
    ...(r as unknown as WeeklyPlan),
    target_r: num(r.target_r),
    target_amount: num(r.target_amount),
    max_weekly_loss: num(r.max_weekly_loss),
    max_daily_loss: num(r.max_daily_loss),
    risk_per_trade: num(r.risk_per_trade),
    target_win_rate: num(r.target_win_rate),
  }
}

export async function fetchRecentReflections(limit = 4): Promise<DailyReview[]> {
  const { data, error } = await getSupabase()
    .from('daily_reviews')
    .select('id, review_date, reflection, objectives, updated_at')
    .not('reflection', 'is', null)
    .order('review_date', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data ?? []) as DailyReview[]
}
