import { getSupabase, STORAGE_BUCKETS } from '@/lib/supabase/client'
import { MAX_PPTX_BYTES, parsePptx, PptxError, sniffPackage, type ParsedPresentation } from '@/features/imports/pptx'
import { MAX_IMAGE_BYTES, sniffImageType, uploadTradeImage, withSignedUrls } from '@/services/screenshots'
import { createTrade } from '@/services/trades'
import type { ImportedFile, ImportedSlide, ScreenshotStage, SlideImageRef, TradeInput } from '@/types/domain'

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/tiff': 'tif',
  'image/x-emf': 'emf',
  'image/x-wmf': 'wmf',
  'image/webp': 'webp',
}

export class DuplicateImportError extends Error {
  importId: string
  importName: string
  constructor(importId: string, importName: string) {
    super(`You already imported this presentation as "${importName}".`)
    this.importId = importId
    this.importName = importName
  }
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function toImport(r: Record<string, unknown>): ImportedFile {
  return { ...(r as unknown as ImportedFile), size_bytes: Number(r.size_bytes), slide_aspect: r.slide_aspect == null ? null : Number(r.slide_aspect) }
}

/** Validates the file name/size/signature before anything is uploaded. */
export async function checkPptxFile(file: File): Promise<Uint8Array> {
  if (!/\.pptx$/i.test(file.name)) {
    throw new PptxError(/\.ppt$/i.test(file.name) ? 'Older .ppt files are not supported. Open it in PowerPoint and save it as .pptx first.' : 'Choose a PowerPoint .pptx file.')
  }
  if (file.size === 0) throw new PptxError('The file is empty.')
  if (file.size > MAX_PPTX_BYTES) throw new PptxError('The file is larger than 200 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (sniffPackage(bytes.subarray(0, 8)) === 'unknown') throw new PptxError("This file isn't a valid .pptx presentation.")
  return bytes
}

export type ImportProgress = (step: string, done?: number, total?: number) => void

/**
 * Upload → validate → extract. The original .pptx is stored byte-for-byte and never
 * modified; extracted slide images are stored as separate copies next to it.
 */
export async function startImport(file: File, userId: string, progress: ImportProgress): Promise<string> {
  progress('Checking the file')
  const bytes = await checkPptxFile(file)
  const hash = await sha256(bytes)
  const sb = getSupabase()

  const dup = await sb.from('imported_files').select('id, original_name').eq('sha256', hash).maybeSingle()
  if (dup.error) throw dup.error
  if (dup.data) throw new DuplicateImportError(dup.data.id as string, dup.data.original_name as string)

  progress('Reading slides')
  const parsed = await parsePptx(bytes)

  const id = crypto.randomUUID()
  const storagePath = `${userId}/${id}/original.pptx`
  progress('Uploading the original presentation')
  const up = await sb.storage.from(STORAGE_BUCKETS.imports).upload(storagePath, new Blob([bytes as BlobPart], { type: PPTX_MIME }), { contentType: PPTX_MIME, upsert: false })
  if (up.error) throw up.error

  const ins = await sb.from('imported_files').insert({
    id,
    original_name: file.name.slice(0, 255),
    storage_path: storagePath,
    size_bytes: file.size,
    sha256: hash,
    slide_count: parsed.slides.length,
    slide_aspect: Math.round(parsed.aspect * 10000) / 10000,
    status: 'processing',
  })
  if (ins.error) {
    await sb.storage.from(STORAGE_BUCKETS.imports).remove([storagePath])
    if (ins.error.code === '23505') throw new PptxError('This presentation has already been imported.')
    throw ins.error
  }

  await extractInto(id, userId, parsed, progress)
  return id
}

/** Re-runs extraction from the stored original (for imports that failed part-way). */
export async function retryImport(imp: ImportedFile, userId: string, progress: ImportProgress): Promise<void> {
  const sb = getSupabase()
  progress('Downloading the original presentation')
  const dl = await sb.storage.from(STORAGE_BUCKETS.imports).download(imp.storage_path)
  if (dl.error) throw dl.error
  progress('Reading slides')
  let parsed: ParsedPresentation
  try {
    parsed = await parsePptx(dl.data)
  } catch (e) {
    await sb.from('imported_files').update({ status: 'failed', error_message: e instanceof Error ? e.message : String(e) }).eq('id', imp.id)
    throw e
  }
  const del = await sb.from('imported_slides').delete().eq('import_id', imp.id).eq('status', 'pending')
  if (del.error) throw del.error
  await sb.from('imported_files').update({ status: 'processing', error_message: null, slide_count: parsed.slides.length, slide_aspect: Math.round(parsed.aspect * 10000) / 10000 }).eq('id', imp.id)
  await extractInto(imp.id, userId, parsed, progress)
}

async function extractInto(importId: string, userId: string, parsed: ParsedPresentation, progress: ImportProgress) {
  const sb = getSupabase()
  try {
    const existing = await sb.from('imported_slides').select('slide_number').eq('import_id', importId)
    if (existing.error) throw existing.error
    const done = new Set((existing.data ?? []).map((r) => r.slide_number as number))
    const totalImages = parsed.slides.reduce((n, s) => n + s.images.length, 0)
    let uploaded = 0
    const rows: Record<string, unknown>[] = []

    for (const slide of parsed.slides) {
      if (done.has(slide.number)) continue
      const images: SlideImageRef[] = []
      for (const [k, img] of slide.images.entries()) {
        progress('Extracting screenshots', uploaded, totalImages)
        const path = `${userId}/${importId}/slides/${String(slide.number).padStart(3, '0')}-${k + 1}.${EXT_BY_MIME[img.mime] ?? 'bin'}`
        const blob = new Blob([img.data as BlobPart], { type: img.mime })
        const up = await sb.storage.from(STORAGE_BUCKETS.imports).upload(path, blob, { contentType: img.mime, upsert: true })
        if (up.error) throw up.error
        const dims = await imageSize(blob)
        images.push({ storage_path: path, mime_type: img.mime, width: dims?.width ?? null, height: dims?.height ?? null, box: img.box, name: img.name })
        uploaded++
      }
      rows.push({
        import_id: importId,
        slide_number: slide.number,
        title: slide.title || null,
        body_text: slide.body || null,
        notes_text: slide.notes || null,
        images,
        status: 'pending',
      })
    }
    progress('Saving slides', uploaded, totalImages)
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await sb.from('imported_slides').insert(rows.slice(i, i + 100))
      if (error) throw error
    }
    const warn = parsed.warnings.length ? parsed.warnings.slice(0, 20).join('\n') : null
    const fin = await sb.from('imported_files').update({ status: 'ready', error_message: warn }).eq('id', importId)
    if (fin.error) throw fin.error
  } catch (e) {
    await sb.from('imported_files').update({ status: 'failed', error_message: e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e) }).eq('id', importId)
    throw e
  }
}

async function imageSize(blob: Blob): Promise<{ width: number; height: number } | null> {
  try {
    const bmp = await createImageBitmap(blob)
    const out = { width: bmp.width, height: bmp.height }
    bmp.close()
    return out
  } catch {
    return null
  }
}

export interface ImportListItem extends ImportedFile {
  reviewed: number
}

export async function listImports(): Promise<ImportListItem[]> {
  const { data, error } = await getSupabase().from('imported_files').select('*, imported_slides(status)').order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map((r) => {
    const slides = (r.imported_slides as { status: string }[] | null) ?? []
    const { imported_slides: _omit, ...rest } = r as Record<string, unknown>
    void _omit
    return { ...toImport(rest), reviewed: slides.filter((s) => s.status !== 'pending').length }
  })
}

export interface SlideWithUrls extends ImportedSlide {
  images: (SlideImageRef & { url?: string })[]
}

export async function getImport(id: string): Promise<{ file: ImportedFile; slides: SlideWithUrls[] } | null> {
  const sb = getSupabase()
  const f = await sb.from('imported_files').select('*').eq('id', id).maybeSingle()
  if (f.error) throw f.error
  if (!f.data) return null
  const s = await sb.from('imported_slides').select('*').eq('import_id', id).order('slide_number')
  if (s.error) throw s.error
  const slides = (s.data ?? []) as ImportedSlide[]
  const refs = slides.flatMap((sl) => sl.images)
  const signed = await withSignedUrls(refs.map((r): SlideImageRef & { url?: string } => ({ ...r })), STORAGE_BUCKETS.imports)
  const urlByPath = new Map(signed.map((r) => [r.storage_path, r.url]))
  return {
    file: toImport(f.data),
    slides: slides.map((sl) => ({ ...sl, images: sl.images.map((img) => ({ ...img, url: urlByPath.get(img.storage_path) })) })),
  }
}

export async function originalDownloadUrl(file: ImportedFile): Promise<string> {
  const { data, error } = await getSupabase().storage.from(STORAGE_BUCKETS.imports).createSignedUrl(file.storage_path, 120, { download: file.original_name })
  if (error) throw error
  return data.signedUrl
}

/** Removes the import record, its original file and extracted images. Trades created from it are kept. */
export async function deleteImport(id: string): Promise<void> {
  const sb = getSupabase()
  const data = await getImport(id)
  if (!data) return
  const paths = [data.file.storage_path, ...data.slides.flatMap((s) => s.images.map((i) => i.storage_path))]
  const { error } = await sb.from('imported_files').delete().eq('id', id)
  if (error) throw error
  for (let i = 0; i < paths.length; i += 100) await sb.storage.from(STORAGE_BUCKETS.imports).remove(paths.slice(i, i + 100))
}

/* ---------- Review → journal records ---------- */

export interface ImageChoice {
  ref: SlideImageRef
  stage: ScreenshotStage
  caption: string
}

export interface TradeDraft {
  /** Stable per draft, so retrying a failed save never creates the same trade twice. */
  clientRef: string
  input: Omit<TradeInput, 'client_ref' | 'source_import_id'>
  images: ImageChoice[]
}

export type SlideDecision =
  | { kind: 'skip' }
  | { kind: 'new'; drafts: TradeDraft[] }
  | { kind: 'existing'; tradeId: string; images: ImageChoice[] }

export interface CommitResult {
  tradeIds: string[]
  /** Screenshots actually uploaded to trades by this save. */
  attached: number
  warnings: string[]
}

/** Converts an extracted image into PNG/JPEG/WEBP for the screenshots bucket. */
async function toScreenshotBlob(blob: Blob, mime: string): Promise<{ blob: Blob; mime: 'image/png' | 'image/jpeg' | 'image/webp' } | null> {
  if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp') {
    const sniffed = sniffImageType(new Uint8Array(await blob.slice(0, 16).arrayBuffer()))
    if (sniffed) return { blob, mime: sniffed }
  }
  try {
    const bmp = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bmp.width
    canvas.height = bmp.height
    canvas.getContext('2d')!.drawImage(bmp, 0, 0)
    bmp.close()
    const png = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'))
    return png ? { blob: png, mime: 'image/png' } : null
  } catch {
    return null
  }
}

async function attachImages(userId: string, tradeId: string, slideId: string, choices: ImageChoice[], start: number, warnings: string[]): Promise<number> {
  const sb = getSupabase()
  let position = start
  for (const c of choices) {
    const dl = await sb.storage.from(STORAGE_BUCKETS.imports).download(c.ref.storage_path)
    if (dl.error) {
      warnings.push(`${c.ref.name}: could not be read from storage.`)
      continue
    }
    const converted = await toScreenshotBlob(dl.data, c.ref.mime_type)
    if (!converted) {
      warnings.push(`${c.ref.name}: this image format (${c.ref.mime_type}) can't be converted in the browser, so it stays only in the import.`)
      continue
    }
    if (converted.blob.size > MAX_IMAGE_BYTES) {
      warnings.push(`${c.ref.name}: larger than 15 MB after conversion, so it stays only in the import.`)
      continue
    }
    await uploadTradeImage(converted.blob, { userId, tradeId, stage: c.stage, position: position++, caption: c.caption, sourceSlideId: slideId, mimeType: converted.mime })
  }
  return position - start
}

export async function commitSlide(importId: string, slide: ImportedSlide, decision: SlideDecision, userId: string): Promise<CommitResult> {
  const sb = getSupabase()
  const warnings: string[] = []
  const tradeIds: string[] = []
  let attached = 0

  // A slide's screenshots are attached to a trade once. This covers a retried save (the
  // trade already exists through its clientRef) and a reopened slide saved to the same trade again.
  async function attachOnce(tradeId: string, images: ImageChoice[]) {
    if (!images.length) return
    const onTrade = await sb.from('trade_images').select('source_slide_id').eq('trade_id', tradeId)
    if (onTrade.error) throw onTrade.error
    if (onTrade.data.some((r) => r.source_slide_id === slide.id)) {
      warnings.push(`Slide ${slide.slide_number}'s screenshots are already on this trade, so they weren't added again.`)
      return
    }
    attached += await attachImages(userId, tradeId, slide.id, images, onTrade.data.length, warnings)
  }

  if (decision.kind === 'new') {
    for (const d of decision.drafts) {
      const trade = await createTrade({ ...d.input, client_ref: d.clientRef, source_import_id: importId })
      tradeIds.push(trade.id)
      await attachOnce(trade.id, d.images)
    }
  } else if (decision.kind === 'existing') {
    tradeIds.push(decision.tradeId)
    await attachOnce(decision.tradeId, decision.images)
  }

  const upd = await sb
    .from('imported_slides')
    .update(decision.kind === 'skip' ? { status: 'skipped', trade_id: null } : { status: 'linked', trade_id: tradeIds[0] ?? null })
    .eq('id', slide.id)
  if (upd.error) throw upd.error

  const pending = await sb.from('imported_slides').select('id', { count: 'exact', head: true }).eq('import_id', importId).eq('status', 'pending')
  if (!pending.error && pending.count === 0) await sb.from('imported_files').update({ status: 'imported' }).eq('id', importId)
  return { tradeIds, warnings, attached }
}

/** Puts a reviewed slide back into the queue (the trades it created are kept). */
export async function reopenSlide(importId: string, slideId: string): Promise<void> {
  const sb = getSupabase()
  const { error } = await sb.from('imported_slides').update({ status: 'pending', trade_id: null }).eq('id', slideId)
  if (error) throw error
  await sb.from('imported_files').update({ status: 'ready' }).eq('id', importId).eq('status', 'imported')
}

/** Marks several pending slides as skipped in one go (e.g. title and section slides). */
export async function skipSlides(importId: string, slideIds: string[]): Promise<void> {
  if (!slideIds.length) return
  const sb = getSupabase()
  for (let i = 0; i < slideIds.length; i += 200) {
    const { error } = await sb.from('imported_slides').update({ status: 'skipped', trade_id: null }).in('id', slideIds.slice(i, i + 200)).eq('status', 'pending')
    if (error) throw error
  }
  const pending = await sb.from('imported_slides').select('id', { count: 'exact', head: true }).eq('import_id', importId).eq('status', 'pending')
  if (!pending.error && pending.count === 0) await sb.from('imported_files').update({ status: 'imported' }).eq('id', importId)
}
