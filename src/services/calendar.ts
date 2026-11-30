import { getSupabase } from '@/lib/supabase/client'
import { withSignedUrls } from '@/services/screenshots'
import { DEFAULT_FILTERS, listTrades } from '@/services/trades'
import type { Trade, TradeImage, TradeNote } from '@/types/domain'

export interface DayDetail {
  trades: Trade[]
  images: Record<string, TradeImage[]>
  notes: Record<string, TradeNote[]>
}

/** Everything recorded for one date: its trades with their screenshots and notes. */
export async function getDayDetail(date: string): Promise<DayDetail> {
  const { rows } = await listTrades({ ...DEFAULT_FILTERS, from: date, to: date, sort: 'date_asc' }, 0, 500)
  const ids = rows.map((t) => t.id)
  const images: Record<string, TradeImage[]> = {}
  const notes: Record<string, TradeNote[]> = {}
  if (ids.length) {
    const sb = getSupabase()
    const [img, nts] = await Promise.all([
      sb.from('trade_images').select('*').in('trade_id', ids).order('position'),
      sb.from('trade_notes').select('*').in('trade_id', ids).order('created_at'),
    ])
    if (img.error) throw img.error
    if (nts.error) throw nts.error
    const signed = await withSignedUrls((img.data ?? []) as TradeImage[])
    for (const i of signed) (images[i.trade_id] ??= []).push(i)
    for (const n of (nts.data ?? []) as TradeNote[]) (notes[n.trade_id] ??= []).push(n)
  }
  return { trades: rows, images, notes }
}
