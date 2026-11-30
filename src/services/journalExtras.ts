import { getSupabase, STORAGE_BUCKETS } from '@/lib/supabase/client'
import { MAX_IMAGE_BYTES, validateImageFile, withSignedUrls } from '@/services/screenshots'
import type { Mistake, MistakeInput, PsychologyEntry, PsychologyInput, Strategy, StrategyImage, StrategyInput } from '@/types/domain'
import type { DateRange } from '@/utils/dates'

const num = (v: unknown) => (v == null ? null : Number(v))

/* ---------- Psychology ---------- */

export async function listPsychology(range: DateRange): Promise<PsychologyEntry[]> {
  const { data, error } = await getSupabase()
    .from('psychology_entries')
    .select('*')
    .gte('entry_date', range.from)
    .lte('entry_date', range.to)
    .order('entry_date', { ascending: false })
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as PsychologyEntry[]
}

export async function savePsychology(input: PsychologyInput, id?: string): Promise<PsychologyEntry> {
  const sb = getSupabase()
  const q = id ? sb.from('psychology_entries').update(input).eq('id', id) : sb.from('psychology_entries').insert(input)
  const { data, error } = await q.select('*').single()
  if (error) throw error
  return data as PsychologyEntry
}

export async function deletePsychology(id: string): Promise<void> {
  const { error } = await getSupabase().from('psychology_entries').delete().eq('id', id)
  if (error) throw error
}

/* ---------- Strategies ---------- */

function toStrategy(r: Record<string, unknown>): Strategy {
  const list = Array.isArray(r.checklist) ? (r.checklist as unknown[]) : []
  return {
    ...(r as unknown as Strategy),
    sessions: (r.sessions as Strategy['sessions']) ?? [],
    pairs: (r.pairs as string[]) ?? [],
    checklist: list.map((c) => (typeof c === 'string' ? c : String((c as { text?: string })?.text ?? ''))).filter(Boolean),
  }
}

export async function listStrategiesFull(): Promise<Strategy[]> {
  const { data, error } = await getSupabase().from('strategies').select('*').order('is_archived').order('name')
  if (error) throw error
  return (data ?? []).map(toStrategy)
}

export async function getStrategy(id: string): Promise<Strategy | null> {
  const { data, error } = await getSupabase().from('strategies').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data ? toStrategy(data) : null
}

export async function saveStrategy(input: StrategyInput, id?: string): Promise<Strategy> {
  const sb = getSupabase()
  const q = id ? sb.from('strategies').update(input).eq('id', id) : sb.from('strategies').insert(input)
  const { data, error } = await q.select('*').single()
  if (error) {
    if (error.code === '23505') throw new Error(`You already have a strategy called "${input.name}".`)
    throw error
  }
  return toStrategy(data)
}

/** Deleting a strategy keeps its trades (their strategy is cleared) and removes its example images. */
export async function deleteStrategy(id: string): Promise<void> {
  const sb = getSupabase()
  const imgs = await sb.from('strategy_images').select('storage_path').eq('strategy_id', id)
  if (imgs.error) throw imgs.error
  const { error } = await sb.from('strategies').delete().eq('id', id)
  if (error) throw error
  const paths = (imgs.data ?? []).map((i) => i.storage_path as string)
  if (paths.length) await sb.storage.from(STORAGE_BUCKETS.strategyImages).remove(paths)
}

export async function listStrategyImages(strategyId: string): Promise<StrategyImage[]> {
  const { data, error } = await getSupabase().from('strategy_images').select('*').eq('strategy_id', strategyId).order('position').order('created_at')
  if (error) throw error
  return withSignedUrls(
    (data ?? []).map((r) => ({ ...(r as StrategyImage), size_bytes: Number(r.size_bytes) })),
    STORAGE_BUCKETS.strategyImages,
  )
}

export async function uploadStrategyImage(file: File, userId: string, strategyId: string, position: number): Promise<void> {
  const mime = await validateImageFile(file)
  if (file.size > MAX_IMAGE_BYTES) throw new Error('Image is larger than 15 MB.')
  const sb = getSupabase()
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[mime]
  const path = `${userId}/${strategyId}/${crypto.randomUUID()}.${ext}`
  const up = await sb.storage.from(STORAGE_BUCKETS.strategyImages).upload(path, file, { contentType: mime, upsert: false })
  if (up.error) throw up.error
  const { error } = await sb.from('strategy_images').insert({ strategy_id: strategyId, storage_path: path, position, mime_type: mime, size_bytes: file.size })
  if (error) {
    // Don't leave an orphaned file behind.
    await sb.storage.from(STORAGE_BUCKETS.strategyImages).remove([path])
    throw error
  }
}

export async function updateStrategyImageCaption(id: string, caption: string): Promise<void> {
  const { error } = await getSupabase().from('strategy_images').update({ caption: caption.trim() || null }).eq('id', id)
  if (error) throw error
}

export async function deleteStrategyImage(img: Pick<StrategyImage, 'id' | 'storage_path'>): Promise<void> {
  const sb = getSupabase()
  const { error } = await sb.from('strategy_images').delete().eq('id', img.id)
  if (error) throw error
  await sb.storage.from(STORAGE_BUCKETS.strategyImages).remove([img.storage_path])
}

/* ---------- Mistakes ---------- */

function toMistake(r: Record<string, unknown>): Mistake {
  return { ...(r as unknown as Mistake), financial_impact: num(r.financial_impact), r_impact: num(r.r_impact) }
}

export async function listMistakes(range: DateRange): Promise<Mistake[]> {
  const { data, error } = await getSupabase()
    .from('mistakes')
    .select('*')
    .gte('mistake_date', range.from)
    .lte('mistake_date', range.to)
    .order('mistake_date', { ascending: false })
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map(toMistake)
}

/** Every category the user has used, with the earliest date, so a new entry can be flagged as a repeat. */
export async function listMistakeHistory(): Promise<{ id: string; category: string; mistake_date: string }[]> {
  const { data, error } = await getSupabase().from('mistakes').select('id, category, mistake_date').order('mistake_date')
  if (error) throw error
  return (data ?? []) as { id: string; category: string; mistake_date: string }[]
}

export async function saveMistake(input: MistakeInput, id?: string): Promise<Mistake> {
  const sb = getSupabase()
  const q = id ? sb.from('mistakes').update(input).eq('id', id) : sb.from('mistakes').insert(input)
  const { data, error } = await q.select('*').single()
  if (error) throw error
  return toMistake(data)
}

export async function deleteMistake(id: string): Promise<void> {
  const { error } = await getSupabase().from('mistakes').delete().eq('id', id)
  if (error) throw error
}
