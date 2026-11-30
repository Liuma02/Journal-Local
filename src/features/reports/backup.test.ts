import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { BACKUP_TABLES, buildBackupZip, planRestore, validateBackup, type BackupTable, type Row } from './backup'

const U = '11111111-1111-4111-8111-111111111111'
const NEW = '22222222-2222-4222-8222-222222222222'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

function sample(): Record<BackupTable, Row[]> {
  const t = Object.fromEntries(BACKUP_TABLES.map((k) => [k, []])) as unknown as Record<BackupTable, Row[]>
  t.strategies = [{ id: id(1), user_id: U, name: 'Break & retest' }]
  t.imported_files = [{ id: id(2), user_id: U, sha256: 'abc', storage_path: `${U}/${id(2)}/original.pptx` }]
  t.trades = [
    { id: id(3), user_id: U, strategy_id: id(1), source_import_id: id(2), client_ref: 'ref-1', pair: 'EURUSD' },
    { id: id(4), user_id: U, strategy_id: null, source_import_id: null, client_ref: null, pair: 'GBPUSD' },
  ]
  t.imported_slides = [{ id: id(5), user_id: U, import_id: id(2), trade_id: id(3), slide_number: 1, images: [{ storage_path: `${U}/${id(2)}/slides/001-1.png` }] }]
  t.trade_images = [{ id: id(6), user_id: U, trade_id: id(3), source_slide_id: id(5), storage_path: `${U}/${id(3)}/a.png` }]
  t.trade_notes = [{ id: id(7), user_id: U, trade_id: id(4), body: 'note' }]
  t.weekly_plans = [{ id: id(8), user_id: U, week_start: '2026-11-23', review_best_trade_id: id(3), review_worst_trade_id: null }]
  t.mistakes = [{ id: id(9), user_id: U, trade_id: id(4), category: 'Early' }]
  return t
}

function files() {
  return new Map<string, Uint8Array>([
    [`imports/${U}/${id(2)}/original.pptx`, new Uint8Array([80, 75, 3, 4, 1, 2, 3])],
    [`imports/${U}/${id(2)}/slides/001-1.png`, new Uint8Array([137, 80, 78, 71, 9])],
    [`trade-screenshots/${U}/${id(3)}/a.png`, new Uint8Array([137, 80, 78, 71, 7])],
  ])
}

async function roundTrip(zip: JSZip) {
  return JSZip.loadAsync(await zip.generateAsync({ type: 'uint8array' }))
}

describe('backup archive', () => {
  it('packs data and files and validates cleanly', async () => {
    const { zip, manifest } = await buildBackupZip({ userId: U, profile: { id: U, base_currency: 'USD' }, tables: sample(), files: files(), includeFiles: true })
    expect(manifest.counts.trades).toBe(2)
    expect(manifest.files.map((f) => `${f.bucket}/${f.path}`).sort()).toEqual([`imports/${id(2)}/original.pptx`, `imports/${id(2)}/slides/001-1.png`, `trade-screenshots/${id(3)}/a.png`])
    const v = await validateBackup(await roundTrip(zip))
    expect(v.errors).toEqual([])
    expect(v.ok).toBe(true)
    expect(v.tables.trades).toHaveLength(2)
  })

  it('detects tampered data, damaged files and broken relationships', async () => {
    const { zip } = await buildBackupZip({ userId: U, profile: null, tables: sample(), files: files(), includeFiles: true })
    const loaded = await roundTrip(zip)
    loaded.file('data/trades.json', JSON.stringify([{ id: id(3), pair: 'EURUSD' }]))
    loaded.file(`files/trade-screenshots/${id(3)}/a.png`, new Uint8Array([1, 2, 3]))
    const v = await validateBackup(loaded)
    expect(v.ok).toBe(false)
    expect(v.errors.join('\n')).toMatch(/checksum mismatch/)
    expect(v.errors.join('\n')).toMatch(/expected 2 records, found 1/)
    expect(v.errors.join('\n')).toMatch(/Damaged file/)
    expect(v.errors.join('\n')).toMatch(/point to trades that are not in the backup/)
  })

  it('rejects files that are not backups', async () => {
    const z = new JSZip()
    z.file('hello.txt', 'hi')
    expect((await validateBackup(await roundTrip(z))).errors[0]).toMatch(/not a 20 Point backup/)
  })

  it('warns when the archive was made without files', async () => {
    const { zip } = await buildBackupZip({ userId: U, profile: null, tables: sample(), files: new Map(), includeFiles: false })
    const v = await validateBackup(await roundTrip(zip))
    expect(v.ok).toBe(true)
    expect(v.warnings[0]).toMatch(/without files/)
  })
})

describe('restore planning', () => {
  it('restores into an empty account with the new owner and storage paths', () => {
    const { inserts } = planRestore(sample(), {}, NEW)
    expect(inserts.trades).toHaveLength(2)
    expect(inserts.trades[0].user_id).toBeUndefined()
    expect(inserts.trade_images[0].storage_path).toBe(`${NEW}/${id(3)}/a.png`)
    expect((inserts.imported_slides[0].images as { storage_path: string }[])[0].storage_path).toBe(`${NEW}/${id(2)}/slides/001-1.png`)
    expect(inserts.imported_files[0].storage_path).toBe(`${NEW}/${id(2)}/original.pptx`)
  })

  it('never duplicates: existing ids are kept and natural keys link to existing records', () => {
    const existingStrategy = id(100)
    const { inserts, counts } = planRestore(
      sample(),
      {
        strategies: [{ id: existingStrategy, name: 'break & RETEST' }],
        trades: [{ id: id(4), client_ref: null }],
        weekly_plans: [{ id: id(200), week_start: '2026-11-23' }],
      },
      U,
    )
    expect(inserts.strategies).toHaveLength(0)
    expect(counts.linked.strategies).toBe(1)
    // The trade from the backup now points at the strategy that already exists.
    expect(inserts.trades.map((t) => t.id)).toEqual([id(3)])
    expect(inserts.trades[0].strategy_id).toBe(existingStrategy)
    expect(counts.existing.trades).toBe(1)
    expect(inserts.weekly_plans).toHaveLength(0)
    // Children of an existing trade still restore, pointing at it.
    expect(inserts.trade_notes[0].trade_id).toBe(id(4))
  })

  it('maps slides of an import that already exists', () => {
    const existingImport = id(300)
    const existingSlide = id(301)
    const { inserts } = planRestore(sample(), { imported_files: [{ id: existingImport, sha256: 'abc' }], imported_slides: [{ id: existingSlide, import_id: existingImport, slide_number: 1 }] }, U)
    expect(inserts.imported_files).toHaveLength(0)
    expect(inserts.imported_slides).toHaveLength(0)
    expect(inserts.trades.find((t) => t.id === id(3))?.source_import_id).toBe(existingImport)
    expect(inserts.trade_images[0].source_slide_id).toBe(existingSlide)
  })
})
