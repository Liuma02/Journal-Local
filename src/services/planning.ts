import { getSupabase } from '@/lib/supabase/client'
import type { CalendarDayNote, ChecklistItem, DailyPlan, DailyPlanInput, WeeklyPlanInput, WeeklyPlanRecord } from '@/types/domain'
import type { DateRange } from '@/utils/dates'

const num = (v: unknown) => (v == null ? null : Number(v))

export function toWeeklyPlan(r: Record<string, unknown>): WeeklyPlanRecord {
  return {
    ...(r as unknown as WeeklyPlanRecord),
    target_r: num(r.target_r),
    target_amount: num(r.target_amount),
    max_weekly_loss: num(r.max_weekly_loss),
    max_daily_loss: num(r.max_daily_loss),
    risk_per_trade: num(r.risk_per_trade),
    target_win_rate: num(r.target_win_rate),
    sessions: (r.sessions as WeeklyPlanRecord['sessions']) ?? [],
    focus_pairs: (r.focus_pairs as string[]) ?? [],
  }
}

export async function getWeeklyPlan(weekStart: string): Promise<WeeklyPlanRecord | null> {
  const { data, error } = await getSupabase().from('weekly_plans').select('*').eq('week_start', weekStart).maybeSingle()
  if (error) throw error
  return data ? toWeeklyPlan(data) : null
}

/** Weeks that have a plan, newest first (for the history list and "copy last week's targets"). */
export async function listWeeklyPlans(limit = 60): Promise<WeeklyPlanRecord[]> {
  const { data, error } = await getSupabase().from('weekly_plans').select('*').order('week_start', { ascending: false }).limit(limit)
  if (error) throw error
  return (data ?? []).map(toWeeklyPlan)
}

/**
 * Saves one week's row. Each week is its own row keyed by (user, week_start), so editing
 * this week or a future week never changes the plans and reviews of earlier weeks.
 */
export async function saveWeeklyPlan(input: Partial<WeeklyPlanInput> & { week_start: string }): Promise<WeeklyPlanRecord> {
  const { data, error } = await getSupabase().from('weekly_plans').upsert(input, { onConflict: 'user_id,week_start' }).select('*').single()
  if (error) throw error
  return toWeeklyPlan(data)
}

function toDailyPlan(r: Record<string, unknown>): DailyPlan {
  const list = Array.isArray(r.checklist) ? (r.checklist as unknown[]) : []
  return {
    ...(r as unknown as DailyPlan),
    checklist: list
      .map((c) => (typeof c === 'string' ? { text: c, done: false } : (c as ChecklistItem)))
      .filter((c) => c && typeof c.text === 'string'),
  }
}

export async function getDailyPlan(date: string): Promise<DailyPlan | null> {
  const { data, error } = await getSupabase().from('daily_reviews').select('*').eq('review_date', date).maybeSingle()
  if (error) throw error
  return data ? toDailyPlan(data) : null
}

export async function listDailyPlans(range: DateRange): Promise<DailyPlan[]> {
  const { data, error } = await getSupabase()
    .from('daily_reviews')
    .select('*')
    .gte('review_date', range.from)
    .lte('review_date', range.to)
    .order('review_date')
  if (error) throw error
  return (data ?? []).map(toDailyPlan)
}

export async function saveDailyPlan(input: Partial<DailyPlanInput> & { review_date: string }): Promise<DailyPlan> {
  const { data, error } = await getSupabase().from('daily_reviews').upsert(input, { onConflict: 'user_id,review_date' }).select('*').single()
  if (error) throw error
  return toDailyPlan(data)
}

export async function listCalendarNotes(range: DateRange): Promise<CalendarDayNote[]> {
  const { data, error } = await getSupabase()
    .from('trading_calendar')
    .select('id, calendar_date, is_trading_day, note, rule_adherence_score')
    .gte('calendar_date', range.from)
    .lte('calendar_date', range.to)
  if (error) throw error
  return (data ?? []) as CalendarDayNote[]
}

export async function saveCalendarNote(input: Omit<CalendarDayNote, 'id'>): Promise<CalendarDayNote> {
  const { data, error } = await getSupabase()
    .from('trading_calendar')
    .upsert(input, { onConflict: 'user_id,calendar_date' })
    .select('id, calendar_date, is_trading_day, note, rule_adherence_score')
    .single()
  if (error) throw error
  return data as CalendarDayNote
}
