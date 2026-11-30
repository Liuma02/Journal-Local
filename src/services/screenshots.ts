import { getSupabase, STORAGE_BUCKETS } from '@/lib/supabase/client'
import type { ScreenshotStage, TradeImage } from '@/types/domain'

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024
export const IMAGE_ACCEPT = '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp'
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

/** Identifies PNG / JPEG / WEBP from the first bytes, so a renamed file can't slip through. */
export function sniffImageType(bytes: Uint8Array): (typeof IMAGE_TYPES)[number] | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  )
    return 'image/webp'
  return null
}

async function readHead(file: Blob, n = 16): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, n).arrayBuffer())
}

/** Returns the verified MIME type, or throws a user-facing message. */
export async function validateImageFile(file: File): Promise<(typeof IMAGE_TYPES)[number]> {
  if (file.size === 0) throw new Error(`${file.name} is empty.`)
  if (file.size > MAX_IMAGE_BYTES) throw new Error(`${file.name} is larger than 15 MB.`)
  const type = sniffImageType(await readHead(file))
  if (!type) throw new Error(`${file.name} isn't a PNG, JPG or WEBP image.`)
  return type
}

async function dimensions(file: Blob): Promise<{ width: number | null; height: number | null }> {
  try {
    const bmp = await createImageBitmap(file)
    const out = { width: bmp.width, height: bmp.height }
    bmp.close()
    return out
  } catch {
    return { width: null, height: null }
  }
}

function toImage(r: Record<string, unknown>): TradeImage {
  return { ...(r as unknown as TradeImage), size_bytes: Number(r.size_bytes) }
}

export async function listTradeImages(tradeId: string): Promise<TradeImage[]> {
  const sb = getSupabase()
  const { data, error } = await sb.from('trade_images').select('*').eq('trade_id', tradeId).order('position').order('created_at')
  if (error) throw error
  const rows = (data ?? []).map(toImage)
  return withSignedUrls(rows)
}

/** Private bucket: images are only ever shown through short-lived signed URLs. */
export async function withSignedUrls<T extends { storage_path: string; url?: string }>(rows: T[], bucket: string = STORAGE_BUCKETS.tradeScreenshots): Promise<T[]> {
  if (!rows.length) return rows
  const { data, error } = await getSupabase().storage.from(bucket).createSignedUrls(rows.map((r) => r.storage_path), 60 * 60)
  if (error) throw error
  const byPath = new Map((data ?? []).map((d) => [d.path, d.signedUrl]))
  return rows.map((r) => ({ ...r, url: byPath.get(r.storage_path) ?? undefined }))
}

export interface UploadOptions {
  userId: string
  tradeId: string
  stage: ScreenshotStage
  position: number
  caption?: string | null
  sourceSlideId?: string | null
  /** Already-verified MIME type (skips sniffing, e.g. for converted import images). */
  mimeType?: (typeof IMAGE_TYPES)[number]
}

export async function uploadTradeImage(file: Blob & { name?: string }, opts: UploadOptions): Promise<TradeImage> {
  const mime = opts.mimeType ?? (await validateImageFile(file as File))
  if (file.size > MAX_IMAGE_BYTES) throw new Error('Image is larger than 15 MB.')
  const sb = getSupabase()
  const path = `${opts.userId}/${opts.tradeId}/${crypto.randomUUID()}.${EXT[mime]}`
  const up = await sb.storage.from(STORAGE_BUCKETS.tradeScreenshots).upload(path, file, { contentType: mime, upsert: false })
  if (up.error) throw up.error
  const { width, height } = await dimensions(file)
  const { data, error } = await sb
    .from('trade_images')
    .insert({
      trade_id: opts.tradeId,
      storage_path: path,
      stage: opts.stage,
      position: opts.position,
      caption: opts.caption?.trim() || null,
      mime_type: mime,
      size_bytes: file.size,
      width,
      height,
      source_slide_id: opts.sourceSlideId ?? null,
    })
    .select('*')
    .single()
  if (error) {
    // Don't leave an orphaned file behind if the row couldn't be written.
    await sb.storage.from(STORAGE_BUCKETS.tradeScreenshots).remove([path])
    throw error
  }
  return toImage(data)
}

export async function updateTradeImage(id: string, patch: { caption?: string | null; stage?: ScreenshotStage }): Promise<void> {
  const { error } = await getSupabase().from('trade_images').update(patch).eq('id', id)
  if (error) throw error
}

/** Persists a new order: position = index in `ids`. */
export async function reorderTradeImages(ids: string[]): Promise<void> {
  const sb = getSupabase()
  const results = await Promise.all(ids.map((id, position) => sb.from('trade_images').update({ position }).eq('id', id)))
  const failed = results.find((r) => r.error)
  if (failed?.error) throw failed.error
}

export async function deleteTradeImage(img: Pick<TradeImage, 'id' | 'storage_path'>): Promise<void> {
  const sb = getSupabase()
  const { error } = await sb.from('trade_images').delete().eq('id', img.id)
  if (error) throw error
  await sb.storage.from(STORAGE_BUCKETS.tradeScreenshots).remove([img.storage_path])
}
