import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { buildReport, CATEGORY_INFO } from './builders'
import { formatCell, totalsRow } from './format'
import { pdfSafe, renderPdf } from './pdf'
import { renderPptx } from './pptx'
import type { ReportData } from './reportData'
import { REPORT_CATEGORIES, type ReportDoc, type ReportOptions } from './reportTypes'
import { colName, excelDate, renderXlsx } from './xlsx'
import type { Trade } from '@/types/domain'

const trade = (id: string, trade_date: string, outcome: Trade['outcome'], pnl: number | null, result_r: number | null, extra: Partial<Trade> = {}): Trade => ({
  id,
  user_id: 'u',
  client_ref: null,
  external_source: null,
  external_account: null,
  external_id: null,
  strategy_id: 's1',
  trade_date,
  entry_time: '09:00:00',
  exit_date: null,
  exit_time: null,
  duration_minutes: null,
  pair: 'EURUSD',
  session: 'london',
  direction: 'buy',
  entry_price: 1.085,
  stop_loss: 1.082,
  take_profit: 1.091,
  position_size: 1,
  risk_percent: 1,
  risk_amount: 100,
  planned_rr: 2,
  outcome,
  exit_price: null,
  pnl,
  fees: null,
  result_r,
  emotional_state: null,
  rule_adherence: 'followed',
  analysis: 'Clean retest',
  lessons: null,
  tags: [],
  source_import_id: null,
  created_at: '',
  updated_at: '',
  ...extra,
})

const data: ReportData = {
  range: { from: '2026-11-01', to: '2026-11-30' },
  trades: [trade('a', '2026-11-02', 'win', 200, 2), trade('b', '2026-11-03', 'loss', -100, -1, { pair: 'GBPUSD', rule_adherence: 'broken' }), trade('c', '2026-11-04', 'open', null, null)],
  strategies: [{ id: 's1', name: 'Break & retest', description: 'Trend continuation', sessions: ['london'], pairs: ['EURUSD'], entry_conditions: 'Retest', exit_conditions: null, risk_rules: '1%', checklist: ['Trend'], notes: null, is_archived: false, created_at: '', updated_at: '' }],
  notes: { a: [{ id: 'n', trade_id: 'a', body: 'Good patience', created_at: '2026-11-02T10:00:00Z', updated_at: '' }] },
  images: {},
  strategyImages: {},
  plans: [],
  days: [],
  calendar: [],
  psychology: [],
  mistakes: [{ id: 'm', mistake_date: '2026-11-03', trade_id: 'b', category: 'Entered too early', description: null, cause: null, financial_impact: -100, r_impact: -1, corrective_action: null, is_repeat: false, created_at: '', updated_at: '' }],
  startingBalance: 10000,
}
const opts: ReportOptions = { from: '2026-11-01', to: '2026-11-30', exclude: [], includeScreenshots: false, includeNotes: true, combine: ['trade', 'mistake'] }

describe('report builders', () => {
  it('builds every category without throwing and respects exclusions', () => {
    for (const c of REPORT_CATEGORIES) {
      const doc = buildReport(c, data, opts, 'USD')
      expect(doc.title).toBeTruthy()
      if (c !== 'backup' && c !== 'complete') expect(CATEGORY_INFO[c].sections.length).toBeGreaterThan(0)
    }
    const doc = buildReport('trade', data, { ...opts, exclude: ['details'] }, 'USD')
    expect(doc.sections.map((s) => s.id)).toEqual(['summary', 'trades'])
  })

  it('computes trade report figures from the trades and excludes open results', () => {
    const doc = buildReport('trade', data, opts, 'USD')
    const kv = doc.sections[0].blocks[0]
    expect(kv.type === 'kv' && kv.items.find((i) => i.label === 'Net P/L')?.value).toBe(100)
    const table = doc.sections[1].blocks[0]
    expect(table.type === 'table' && table.rows.map((r) => r.pnl)).toEqual([200, -100, null])
    expect(table.type === 'table' && totalsRow(table.columns, table.rows)?.pnl).toBe(100)
    const details = doc.sections[2].blocks[0]
    expect(details.type === 'text' && details.items[0].body).toContain('Note')
  })

  it('combines categories in the complete journal', () => {
    const doc = buildReport('complete', data, opts, 'USD')
    expect(doc.sections[0].id).toBe('trade:summary')
    expect(doc.sections.some((s) => s.id.startsWith('mistake:'))).toBe(true)
  })
})

describe('formatting', () => {
  it('formats cells', () => {
    expect(formatCell(-12.5, 'money', 'USD')).toMatch(/^−\$12\.50$/)
    expect(formatCell(2, 'r', 'USD')).toBe('+2.00R')
    expect(formatCell(0.456, 'percent', 'USD')).toBe('45.6%')
    expect(formatCell(null, 'money', 'USD')).toBe('—')
    expect(pdfSafe('−1R ≥ 3 ✓')).toBe('-1R >= 3 [x]')
  })
  it('handles Excel helpers', () => {
    expect(colName(0)).toBe('A')
    expect(colName(26)).toBe('AA')
    expect(excelDate('2026-11-26')).toBe(46352)
  })
})

describe('renderers', () => {
  const doc: ReportDoc = buildReport('monthly', data, opts, 'USD')

  it('writes an Excel workbook with typed cells, formulas and a summary sheet', async () => {
    const blob = await renderXlsx(doc)
    const zip = await JSZip.loadAsync(await blob.arrayBuffer())
    const wb = await zip.file('xl/workbook.xml')!.async('string')
    expect(wb).toContain('name="Summary"')
    const names = Object.keys(zip.files).filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f))
    expect(names.length).toBeGreaterThan(3)
    const sheets = await Promise.all(names.map((n) => zip.file(n)!.async('string')))
    const trades = sheets.find((s) => s.includes('GBPUSD') && s.includes('<f>SUM('))!
    expect(trades).toBeTruthy()
    expect(trades).toMatch(/<v>-100<\/v>/)
    expect(trades).toContain('state="frozen"')
    expect(trades).toContain('<autoFilter')
  })

  it('writes a multi-page-capable PDF', async () => {
    const blob = await renderPdf(doc, async () => null)
    const text = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()))
    expect(text.startsWith('%PDF-')).toBe(true)
    expect(text).toContain('/Type /Page')
  })

  it('writes an editable PowerPoint file with native charts', async () => {
    const blob = await renderPptx(doc, async () => null)
    const zip = await JSZip.loadAsync(await blob.arrayBuffer())
    const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    expect(slides.length).toBeGreaterThan(5)
    expect(Object.keys(zip.files).some((f) => f.startsWith('ppt/charts/chart'))).toBe(true)
  })
})
