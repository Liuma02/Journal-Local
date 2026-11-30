import { getSupabase, STORAGE_BUCKETS } from '@/lib/supabase/client'
import { withSignedUrls } from '@/services/screenshots'
import type { ScreenshotStage, SlideImageRef, TradeDirection, TradeImage, TradeOutcome } from '@/types/domain'

export interface GalleryTrade {
  id: string
  pair: string
  trade_date: string
  direction: TradeDirection
  outcome: TradeOutcome
}

interface GalleryItemBase {
  id: string
  storage_path: string
  caption: string | null
  created_at: string
  /** Short-lived signed URL; missing when the file can't be read. */
  url?: string
}
/** A picture uploaded to a trade. */
export interface TradePicture extends GalleryItemBase {
  source: 'trade'
  stage: ScreenshotStage
  trade: GalleryTrade | null
}
/** A picture extracted from an imported PowerPoint slide. */
export interface SlidePicture extends GalleryItemBase {
  source: 'import'
  importId: string
  slideNumber: number
}
export type GalleryItem = TradePicture | SlidePicture

export type GalleryFilter = ScreenshotStage | 'trade' | 'import'

interface SlideRow {
  id: string
  import_id: string
  slide_number: number
  title: string | null
  images: SlideImageRef[]
  created_at: string
}

const PAGE = 1000

async function allRows<T>(load: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await load(from, from + PAGE - 1)
    if (error) throw error
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < PAGE) return out
  }
}

/** Slides in deck order reversed, so the last slides of a journal deck come first. */
export function slidePictures(rows: SlideRow[], attachedSlideIds: Set<string>): SlidePicture[] {
  return rows
    .filter((s) => !attachedSlideIds.has(s.id))
    .flatMap((s) =>
      s.images.map((img, k) => ({
        source: 'import' as const,
        id: `${s.id}:${k}`,
        storage_path: img.storage_path,
        caption: s.title,
        created_at: s.created_at,
        importId: s.import_id,
        slideNumber: s.slide_number,
      })),
    )
}

/**
 * Newest pictures first: those uploaded to trades, and those extracted from PowerPoint
 * imports. Skipped slides are left out, and so is a slide once its pictures have been
 * saved to a trade, so nothing is listed twice. Read-only.
 */
export async function fetchGallery({ limit, filter }: { limit: number; filter?: GalleryFilter }): Promise<GalleryItem[]> {
  const sb = getSupabase()
  const items: GalleryItem[] = []

  if (filter !== 'import') {
    let q = sb.from('trade_images').select('*, trade:trades(id, pair, trade_date, direction, outcome)')
    if (filter && filter !== 'trade') q = q.eq('stage', filter)
    const { data, error } = await q.order('created_at', { ascending: false }).order('id').limit(limit)
    if (error) throw error
    for (const r of (data ?? []) as unknown as (TradeImage & { trade: GalleryTrade | null })[]) {
      items.push({ source: 'trade', id: r.id, storage_path: r.storage_path, caption: r.caption, created_at: r.created_at, stage: r.stage, trade: r.trade })
    }
  }

  if (!filter || filter === 'import') {
    const [slides, attached] = await Promise.all([
      allRows<SlideRow>((from, to) =>
        sb.from('imported_slides').select('id, import_id, slide_number, title, images, created_at').neq('status', 'skipped').order('created_at', { ascending: false }).order('slide_number', { ascending: false }).order('id').range(from, to),
      ),
      allRows<{ source_slide_id: string }>((from, to) => sb.from('trade_images').select('source_slide_id').not('source_slide_id', 'is', null).order('id').range(from, to)),
    ])
    items.push(...slidePictures(slides, new Set(attached.map((a) => a.source_slide_id))))
  }

  // Stable sort: slides of one import share a timestamp and keep their order.
  const shown = items.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, limit)
  const [tradeUrls, slideUrls] = await Promise.all([
    withSignedUrls(shown.filter((i) => i.source === 'trade')),
    withSignedUrls(shown.filter((i) => i.source === 'import'), STORAGE_BUCKETS.imports),
  ])
  const byId = new Map<string, GalleryItem>([...tradeUrls, ...slideUrls].map((i) => [i.id, i]))
  return shown.map((i) => byId.get(i.id) ?? i)
}
