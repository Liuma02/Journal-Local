import { getSupabase, STORAGE_BUCKETS } from '@/lib/supabase/client'
import { listMistakes, listPsychology, listStrategiesFull } from '@/services/journalExtras'
import { listCalendarNotes, listDailyPlans, toWeeklyPlan } from '@/services/planning'
import { withSignedUrls } from '@/services/screenshots'
import { DEFAULT_FILTERS, listTrades } from '@/services/trades'
import type { CalendarDayNote, DailyPlan, Mistake, PsychologyEntry, Strategy, StrategyImage, Trade, TradeImage, TradeNote, WeeklyPlanRecord } from '@/types/domain'
import { parseISODate, startOfWeek, toISODate, type DateRange } from '@/utils/dates'

export interface ReportData {
  range: DateRange
  trades: Trade[]
  strategies: Strategy[]
  notes: Record<string, TradeNote[]>
  images: Record<string, TradeImage[]>
  strategyImages: Record<string, StrategyImage[]>
  plans: WeeklyPlanRecord[]
  days: DailyPlan[]
  calendar: CalendarDayNote[]
  psychology: PsychologyEntry[]
  mistakes: Mistake[]
  startingBalance: number | null
}

async function allTrades(range: DateRange): Promise<Trade[]> {
  const out: Trade[] = []
  for (let page = 0; ; page++) {
    const { rows, total } = await listTrades({ ...DEFAULT_FILTERS, from: range.from, to: range.to, sort: 'date_asc' }, page, 1000)
    out.push(...rows)
    if (out.length >= total || rows.length === 0) break
  }
  return out
}

async function inChunks<T>(ids: string[], fetch: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += 150) out.push(...(await fetch(ids.slice(i, i + 150))))
  return out
}

/** Loads everything a report for this range can show. Screenshots are only signed when needed. */
export async function loadReportData(range: DateRange, opts: { screenshots: boolean; strategyImages?: boolean; startingBalance?: number | null }): Promise<ReportData> {
  const sb = getSupabase()
  const weekFrom = toISODate(startOfWeek(parseISODate(range.from)))
  const [trades, strategies, plans, days, calendar, psychology, mistakes] = await Promise.all([
    allTrades(range),
    listStrategiesFull(),
    sb
      .from('weekly_plans')
      .select('*')
      .gte('week_start', weekFrom)
      .lte('week_start', range.to)
      .order('week_start')
      .then(({ data, error }) => {
        if (error) throw error
        return (data ?? []).map(toWeeklyPlan)
      }),
    listDailyPlans(range),
    listCalendarNotes(range),
    listPsychology(range),
    listMistakes(range),
  ])
  const ids = trades.map((t) => t.id)
  const notes: Record<string, TradeNote[]> = {}
  const images: Record<string, TradeImage[]> = {}
  const noteRows = await inChunks(ids, async (chunk) => {
    const { data, error } = await sb.from('trade_notes').select('*').in('trade_id', chunk).order('created_at')
    if (error) throw error
    return (data ?? []) as TradeNote[]
  })
  for (const n of noteRows) (notes[n.trade_id] ??= []).push(n)
  if (opts.screenshots) {
    const imgRows = await inChunks(ids, async (chunk) => {
      const { data, error } = await sb.from('trade_images').select('*').in('trade_id', chunk).order('position')
      if (error) throw error
      return withSignedUrls((data ?? []) as TradeImage[])
    })
    for (const i of imgRows) (images[i.trade_id] ??= []).push(i)
  }
  const strategyImages: Record<string, StrategyImage[]> = {}
  if (opts.strategyImages && strategies.length) {
    const { data, error } = await sb.from('strategy_images').select('*').order('position')
    if (error) throw error
    for (const i of await withSignedUrls((data ?? []) as StrategyImage[], STORAGE_BUCKETS.strategyImages)) (strategyImages[i.strategy_id] ??= []).push(i)
  }
  return { range, trades, strategies, notes, images, strategyImages, plans, days, calendar, psychology, mistakes: mistakes, startingBalance: opts.startingBalance ?? null }
}

/**
 * Downloads an image and re-encodes it as a JPEG data URL (max 1600 px), which PDF and
 * PowerPoint can embed. Returns null when the image can't be read.
 */
export async function imageToDataUrl(url: string, maxSide = 1600): Promise<{ dataUrl: string; width: number; height: number } | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const bmp = await createImageBitmap(await res.blob())
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * scale))
    const h = Math.max(1, Math.round(bmp.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close()
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.85), width: w, height: h }
  } catch {
    return null
  }
}
