import JSZip from 'jszip'
import { getSupabase, STORAGE_BUCKETS } from '@/lib/supabase/client'

/**
 * Full backup archive (.zip):
 *   manifest.json            format, version, counts, file list with SHA-256
 *   data/<table>.json        every row the user owns, as stored
 *   files/<bucket>/<path>    screenshots, strategy examples, original .pptx files and
 *                            extracted slide images (path without the user-id prefix)
 * Restore never deletes or overwrites: records that already exist are kept, and
 * records that match an existing one by its natural key (same strategy name, same
 * trade client reference, same week…) are linked to it instead of duplicated.
 */

export const BACKUP_FORMAT = 'tradejournal-backup'
export const BACKUP_VERSION = 1

/** Restore order: parents before children. */
export const BACKUP_TABLES = [
  'strategies',
  'imported_files',
  'trades',
  'imported_slides',
  'trade_images',
  'trade_notes',
  'strategy_images',
  'weekly_plans',
  'daily_reviews',
  'trading_calendar',
  'psychology_entries',
  'mistakes',
  'report_preferences',
] as const
export type BackupTable = (typeof BACKUP_TABLES)[number]

export const TABLE_LABELS: Record<BackupTable | 'profiles', string> = {
  profiles: 'Profile settings',
  strategies: 'Strategies',
  imported_files: 'PowerPoint imports',
  trades: 'Trades',
  imported_slides: 'Imported slides',
  trade_images: 'Trade screenshots',
  trade_notes: 'Trade notes',
  strategy_images: 'Strategy examples',
  weekly_plans: 'Weekly plans and reviews',
  daily_reviews: 'Daily plans and reflections',
  trading_calendar: 'Calendar notes',
  psychology_entries: 'Psychology entries',
  mistakes: 'Mistakes',
  report_preferences: 'Report preferences',
}

/** Foreign keys inside the backup: column → table it points to. */
export const REFERENCES: Partial<Record<BackupTable, Record<string, BackupTable>>> = {
  trades: { strategy_id: 'strategies', source_import_id: 'imported_files' },
  imported_slides: { import_id: 'imported_files', trade_id: 'trades' },
  trade_images: { trade_id: 'trades', source_slide_id: 'imported_slides' },
  trade_notes: { trade_id: 'trades' },
  strategy_images: { strategy_id: 'strategies' },
  weekly_plans: { review_best_trade_id: 'trades', review_worst_trade_id: 'trades' },
  psychology_entries: { trade_id: 'trades' },
  mistakes: { trade_id: 'trades' },
}

/** Natural unique keys (besides id) used to match records already in the account. */
const NATURAL_KEYS: Partial<Record<BackupTable, string[]>> = {
  strategies: ['name'],
  imported_files: ['sha256'],
  trades: ['client_ref'],
  imported_slides: ['import_id', 'slide_number'],
  weekly_plans: ['week_start'],
  daily_reviews: ['review_date'],
  trading_calendar: ['calendar_date'],
  report_preferences: ['category'],
}

/** Required (non-null) parent links; anything else may be null. */
const REQUIRED_REFS = new Set(['imported_slides.import_id', 'trade_images.trade_id', 'trade_notes.trade_id', 'strategy_images.strategy_id'])

export type Row = Record<string, unknown> & { id: string }

export interface FileEntry {
  bucket: string
  /** Path inside the bucket without the leading "<user id>/". */
  path: string
  size: number
  sha256: string
}

export interface Manifest {
  format: string
  version: number
  created_at: string
  app: string
  source_user_id: string
  include_files: boolean
  counts: Record<string, number>
  data_sha256: Record<string, string>
  files: FileEntry[]
}

export async function sha256Hex(data: ArrayBuffer | Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data)
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const stripUser = (path: string) => path.split('/').slice(1).join('/')

/** Every storage object referenced by the data, as (bucket, full path). */
export function referencedFiles(tables: Partial<Record<BackupTable, Row[]>>): { bucket: string; path: string }[] {
  const out: { bucket: string; path: string }[] = []
  for (const r of tables.trade_images ?? []) out.push({ bucket: STORAGE_BUCKETS.tradeScreenshots, path: String(r.storage_path) })
  for (const r of tables.strategy_images ?? []) out.push({ bucket: STORAGE_BUCKETS.strategyImages, path: String(r.storage_path) })
  for (const r of tables.imported_files ?? []) out.push({ bucket: STORAGE_BUCKETS.imports, path: String(r.storage_path) })
  for (const r of tables.imported_slides ?? []) for (const img of (r.images as { storage_path?: string }[]) ?? []) if (img?.storage_path) out.push({ bucket: STORAGE_BUCKETS.imports, path: img.storage_path })
  return out
}

/* ---------- Create ---------- */

export interface BackupInput {
  userId: string
  profile: Record<string, unknown> | null
  tables: Record<BackupTable, Row[]>
  /** Downloaded files keyed by `${bucket}/${fullPath}`. */
  files: Map<string, Uint8Array>
  includeFiles: boolean
}

export async function buildBackupZip(input: BackupInput): Promise<{ zip: JSZip; manifest: Manifest }> {
  const zip = new JSZip()
  const data_sha256: Record<string, string> = {}
  const counts: Record<string, number> = {}
  for (const t of BACKUP_TABLES) {
    const json = JSON.stringify(input.tables[t] ?? [], null, 1)
    zip.file(`data/${t}.json`, json)
    data_sha256[t] = await sha256Hex(json)
    counts[t] = (input.tables[t] ?? []).length
  }
  const profileJson = JSON.stringify(input.profile ?? null, null, 1)
  zip.file('data/profiles.json', profileJson)
  data_sha256.profiles = await sha256Hex(profileJson)

  const files: FileEntry[] = []
  if (input.includeFiles) {
    const seen = new Set<string>()
    for (const ref of referencedFiles(input.tables)) {
      const key = `${ref.bucket}/${ref.path}`
      const bytes = input.files.get(key)
      if (!bytes || seen.has(key)) continue
      seen.add(key)
      const rel = stripUser(ref.path)
      zip.file(`files/${ref.bucket}/${rel}`, bytes, { compression: 'STORE' })
      files.push({ bucket: ref.bucket, path: rel, size: bytes.byteLength, sha256: await sha256Hex(bytes) })
    }
  }
  const manifest: Manifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    created_at: new Date().toISOString(),
    app: '20 Point',
    source_user_id: input.userId,
    include_files: input.includeFiles,
    counts,
    data_sha256,
    files,
  }
  zip.file('manifest.json', JSON.stringify(manifest, null, 1))
  return { zip, manifest }
}

async function fetchAll(table: string): Promise<Row[]> {
  const out: Row[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await getSupabase().from(table).select('*').order('id').range(from, from + 999)
    if (error) throw error
    out.push(...((data ?? []) as Row[]))
    if (!data || data.length < 1000) break
  }
  return out
}

export type Progress = (message: string, done?: number, total?: number) => void

/** Reads everything the signed-in user owns and packs it into a backup archive. */
export async function createBackup(userId: string, includeFiles: boolean, progress: Progress): Promise<{ blob: Blob; manifest: Manifest; missing: string[] }> {
  const sb = getSupabase()
  const tables = {} as Record<BackupTable, Row[]>
  for (const [i, t] of BACKUP_TABLES.entries()) {
    progress(`Reading ${TABLE_LABELS[t].toLowerCase()}…`, i, BACKUP_TABLES.length)
    tables[t] = await fetchAll(t)
  }
  const { data: profile, error } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (error) throw error
  const files = new Map<string, Uint8Array>()
  const missing: string[] = []
  if (includeFiles) {
    const refs = referencedFiles(tables)
    for (const [i, ref] of refs.entries()) {
      progress('Downloading files…', i, refs.length)
      const dl = await sb.storage.from(ref.bucket).download(ref.path)
      if (dl.error || !dl.data) {
        missing.push(`${ref.bucket}/${ref.path}`)
        continue
      }
      files.set(`${ref.bucket}/${ref.path}`, new Uint8Array(await dl.data.arrayBuffer()))
    }
  }
  progress('Building the archive…')
  const { zip, manifest } = await buildBackupZip({ userId, profile: profile as Record<string, unknown> | null, tables, files, includeFiles })
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/zip' }, (m) => progress('Compressing…', Math.round(m.percent), 100))
  return { blob, manifest, missing }
}

/* ---------- Validate ---------- */

export interface Validation {
  ok: boolean
  errors: string[]
  warnings: string[]
  manifest: Manifest | null
  tables: Partial<Record<BackupTable, Row[]>>
  profile: Record<string, unknown> | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function validateBackup(zip: JSZip): Promise<Validation> {
  const errors: string[] = []
  const warnings: string[] = []
  const tables: Partial<Record<BackupTable, Row[]>> = {}
  const mf = zip.file('manifest.json')
  if (!mf) return { ok: false, errors: ['This is not a 20 Point backup (manifest.json is missing).'], warnings, manifest: null, tables, profile: null }
  let manifest: Manifest
  try {
    manifest = JSON.parse(await mf.async('string'))
  } catch {
    return { ok: false, errors: ['The backup manifest is damaged.'], warnings, manifest: null, tables, profile: null }
  }
  if (manifest.format !== BACKUP_FORMAT) errors.push('This is not a 20 Point backup.')
  if (typeof manifest.version !== 'number' || manifest.version > BACKUP_VERSION) errors.push(`This backup was made by a newer version of 20 Point (format ${manifest.version}).`)
  if (errors.length) return { ok: false, errors, warnings, manifest, tables, profile: null }

  for (const t of BACKUP_TABLES) {
    const f = zip.file(`data/${t}.json`)
    if (!f) {
      errors.push(`${TABLE_LABELS[t]}: data file is missing.`)
      continue
    }
    const text = await f.async('string')
    if (manifest.data_sha256?.[t] && (await sha256Hex(text)) !== manifest.data_sha256[t]) errors.push(`${TABLE_LABELS[t]}: data has been changed or damaged (checksum mismatch).`)
    try {
      const rows = JSON.parse(text)
      if (!Array.isArray(rows)) throw new Error()
      const bad = rows.filter((r) => !r || typeof r !== 'object' || typeof r.id !== 'string' || !UUID.test(r.id)).length
      if (bad) errors.push(`${TABLE_LABELS[t]}: ${bad} record(s) have no valid id.`)
      if (rows.length !== manifest.counts?.[t]) errors.push(`${TABLE_LABELS[t]}: expected ${manifest.counts?.[t]} records, found ${rows.length}.`)
      tables[t] = rows
    } catch {
      errors.push(`${TABLE_LABELS[t]}: data file is not valid JSON.`)
    }
  }
  let profile: Record<string, unknown> | null = null
  const pf = zip.file('data/profiles.json')
  if (pf) {
    try {
      profile = JSON.parse(await pf.async('string'))
    } catch {
      warnings.push('Profile settings could not be read and will not be restored.')
    }
  }

  // Relationships between records inside the backup.
  const ids = Object.fromEntries(BACKUP_TABLES.map((t) => [t, new Set((tables[t] ?? []).map((r) => r.id))])) as Record<BackupTable, Set<string>>
  for (const [table, refs] of Object.entries(REFERENCES) as [BackupTable, Record<string, BackupTable>][]) {
    for (const [col, target] of Object.entries(refs)) {
      const broken = (tables[table] ?? []).filter((r) => (r[col] == null ? REQUIRED_REFS.has(`${table}.${col}`) : !ids[target].has(String(r[col])))).length
      if (broken) errors.push(`${TABLE_LABELS[table]}: ${broken} record(s) point to ${TABLE_LABELS[target].toLowerCase()} that are not in the backup.`)
    }
  }

  // Files listed in the manifest must be present and intact.
  const listed = new Set<string>()
  for (const f of manifest.files ?? []) {
    const entry = zip.file(`files/${f.bucket}/${f.path}`)
    listed.add(`${f.bucket}/${f.path}`)
    if (!entry) {
      errors.push(`Missing file: ${f.bucket}/${f.path}`)
      continue
    }
    const bytes = await entry.async('uint8array')
    if (bytes.byteLength !== f.size || (await sha256Hex(bytes)) !== f.sha256) errors.push(`Damaged file: ${f.bucket}/${f.path}`)
  }
  const unbacked = referencedFiles(tables).filter((r) => !listed.has(`${r.bucket}/${stripUser(r.path)}`)).length
  if (unbacked) warnings.push(manifest.include_files ? `${unbacked} file(s) referenced by records are not in the archive; those records are restored without their image or file.` : 'This backup was made without files: screenshots and PowerPoint files are not included.')
  return { ok: errors.length === 0, errors, warnings, manifest, tables, profile }
}

/* ---------- Restore ---------- */

export interface RestoreResult {
  inserted: Record<string, number>
  existing: Record<string, number>
  linked: Record<string, number>
  filesUploaded: number
  filesSkipped: number
  failures: string[]
}

const MIME: Record<string, string> = { pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff', emf: 'image/x-emf', wmf: 'image/x-wmf' }
const mimeFor = (path: string) => MIME[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream'

const naturalKey = (t: BackupTable, r: Record<string, unknown>) => {
  // MT5 trades are identified by account and position id.
  if (t === 'trades' && r.external_id != null) return `${r.external_source}|${r.external_account}|${r.external_id}`
  const cols = NATURAL_KEYS[t]
  if (!cols) return null
  const vals = cols.map((c) => r[c])
  if (vals.some((v) => v == null)) return null
  return vals.map((v) => (t === 'strategies' ? String(v).toLowerCase() : String(v))).join('|')
}

/**
 * Pure planning step: decides which backup rows to insert, which already exist, and
 * which map onto an existing record, and rewrites owner, storage paths and links.
 */
export function planRestore(
  tables: Partial<Record<BackupTable, Row[]>>,
  existing: Partial<Record<BackupTable, Row[]>>,
  userId: string,
): { inserts: Record<BackupTable, Row[]>; idMap: Map<string, string>; counts: { existing: Record<string, number>; linked: Record<string, number> } } {
  const idMap = new Map<string, string>()
  const inserts = {} as Record<BackupTable, Row[]>
  const exist: Record<string, number> = {}
  const linked: Record<string, number> = {}
  const remapPath = (p: unknown) => (typeof p === 'string' && p.includes('/') ? `${userId}/${stripUser(p)}` : p)

  for (const t of BACKUP_TABLES) {
    inserts[t] = []
    exist[t] = 0
    linked[t] = 0
    const have = existing[t] ?? []
    const haveIds = new Set(have.map((r) => r.id))
    const byKey = new Map<string, string>()
    for (const r of have) {
      const k = naturalKey(t, r)
      if (k) byKey.set(k, r.id)
    }
    for (const src of tables[t] ?? []) {
      // Rewrite links first so natural keys that include a parent (slides) compare correctly.
      const row: Row = { ...src }
      for (const col of Object.keys(REFERENCES[t] ?? {})) if (row[col] != null) row[col] = idMap.get(String(row[col])) ?? row[col]
      if (haveIds.has(row.id)) {
        idMap.set(src.id, row.id)
        exist[t]++
        continue
      }
      const k = naturalKey(t, row)
      if (k && byKey.has(k)) {
        idMap.set(src.id, byKey.get(k)!)
        linked[t]++
        continue
      }
      idMap.set(src.id, row.id)
      delete row.user_id
      if ('storage_path' in row) row.storage_path = remapPath(row.storage_path)
      if (t === 'imported_slides' && Array.isArray(row.images)) row.images = (row.images as Record<string, unknown>[]).map((i) => ({ ...i, storage_path: remapPath(i.storage_path) }))
      if (k) byKey.set(k, row.id)
      inserts[t].push(row)
    }
  }
  return { inserts, idMap, counts: { existing: exist, linked } }
}

export async function restoreBackup(zip: JSZip, v: Validation, userId: string, opts: { restoreProfile: boolean }, progress: Progress): Promise<RestoreResult> {
  if (!v.ok) throw new Error('The backup did not pass validation, so nothing was restored.')
  const sb = getSupabase()
  const existing: Partial<Record<BackupTable, Row[]>> = {}
  for (const t of BACKUP_TABLES) {
    progress(`Checking existing ${TABLE_LABELS[t].toLowerCase()}…`)
    existing[t] = await fetchAll(t)
  }
  const plan = planRestore(v.tables, existing, userId)
  const result: RestoreResult = { inserted: {}, existing: plan.counts.existing, linked: plan.counts.linked, filesUploaded: 0, filesSkipped: 0, failures: [] }

  // Upload files for the rows that will be inserted, before the rows that point to them.
  const toUpload = referencedFiles(plan.inserts)
  for (const [i, ref] of toUpload.entries()) {
    progress('Uploading files…', i, toUpload.length)
    const entry = zip.file(`files/${ref.bucket}/${stripUser(ref.path)}`)
    if (!entry) {
      result.filesSkipped++
      continue
    }
    const bytes = await entry.async('uint8array')
    const type = mimeFor(ref.path)
    const up = await sb.storage.from(ref.bucket).upload(ref.path, new Blob([bytes as BlobPart], { type }), { contentType: type, upsert: false })
    if (up.error && !/exists|duplicate/i.test(up.error.message)) result.failures.push(`${ref.path}: ${up.error.message}`)
    else result.filesUploaded++
  }

  for (const t of BACKUP_TABLES) {
    const rows = plan.inserts[t]
    result.inserted[t] = 0
    for (let i = 0; i < rows.length; i += 200) {
      progress(`Restoring ${TABLE_LABELS[t].toLowerCase()}…`, i, rows.length)
      const chunk = rows.slice(i, i + 200)
      const { error } = await sb.from(t).insert(chunk)
      if (!error) {
        result.inserted[t] += chunk.length
        continue
      }
      // Fall back to one by one so a single conflicting record doesn't block the rest.
      for (const r of chunk) {
        const one = await sb.from(t).insert(r)
        if (one.error) result.failures.push(`${TABLE_LABELS[t]} ${r.id}: ${one.error.message}`)
        else result.inserted[t]++
      }
    }
  }

  if (opts.restoreProfile && v.profile) {
    const p = v.profile
    const { error } = await sb
      .from('profiles')
      .update({ display_name: p.display_name, base_currency: p.base_currency, timezone: p.timezone, starting_balance: p.starting_balance, theme: p.theme, accent_color: p.accent_color })
      .eq('id', userId)
    if (error) result.failures.push(`Profile settings: ${error.message}`)
  }
  progress('Done')
  return result
}

/* ---------- Cloud copies (private "backups" bucket) ---------- */

export async function saveBackupCopy(userId: string, blob: Blob, name: string): Promise<void> {
  const { error } = await getSupabase().storage.from(STORAGE_BUCKETS.backups).upload(`${userId}/${name}`, blob, { contentType: 'application/zip', upsert: false })
  if (error) throw new Error(/maximum allowed size|Payload too large|exceeded/i.test(error.message) ? 'The backup is larger than your storage plan allows for a single file. Keep the downloaded copy instead.' : error.message)
}

export async function listBackupCopies(userId: string): Promise<{ name: string; size: number; created_at: string }[]> {
  const { data, error } = await getSupabase().storage.from(STORAGE_BUCKETS.backups).list(userId, { sortBy: { column: 'created_at', order: 'desc' }, limit: 100 })
  if (error) throw error
  return (data ?? []).filter((f) => f.name.endsWith('.zip')).map((f) => ({ name: f.name, size: Number(f.metadata?.size ?? 0), created_at: f.created_at ?? '' }))
}

export async function downloadBackupCopy(userId: string, name: string): Promise<Blob> {
  const { data, error } = await getSupabase().storage.from(STORAGE_BUCKETS.backups).download(`${userId}/${name}`)
  if (error) throw error
  return data
}

export async function deleteBackupCopy(userId: string, name: string): Promise<void> {
  const { error } = await getSupabase().storage.from(STORAGE_BUCKETS.backups).remove([`${userId}/${name}`])
  if (error) throw error
}

/** Record counts per table for the archive report. */
export async function liveCounts(): Promise<Record<BackupTable, number>> {
  const sb = getSupabase()
  const out = {} as Record<BackupTable, number>
  await Promise.all(
    BACKUP_TABLES.map(async (t) => {
      const { count, error } = await sb.from(t).select('id', { count: 'exact', head: true })
      if (error) throw error
      out[t] = count ?? 0
    }),
  )
  return out
}
