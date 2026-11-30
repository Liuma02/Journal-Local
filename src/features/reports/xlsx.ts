import JSZip from 'jszip'
import type { Block, CellFormat, CellValue, ReportDoc } from './reportTypes'

/**
 * Minimal Office Open XML spreadsheet writer. One "Summary" sheet with the report's
 * key figures, then one sheet per table with typed cells, number formats, an
 * auto-filter, a frozen header row and SUM formulas in a totals row.
 */

// oxlint-disable-next-line no-control-regex -- strips characters that are invalid in XML
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')

export function colName(i: number): string {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/** Excel serial date for an ISO date (1900 date system). */
export function excelDate(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000)
}

// Style indexes into cellXfs below.
const STYLE: Record<CellFormat | 'header' | 'bold' | 'title', number> = { text: 0, header: 1, number: 2, money: 3, r: 4, percent: 5, date: 6, price: 7, bold: 8, title: 9 }

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4"><numFmt numFmtId="164" formatCode="#,##0.00;[Red]-#,##0.00"/><numFmt numFmtId="165" formatCode="0.00&quot;R&quot;;[Red]-0.00&quot;R&quot;"/><numFmt numFmtId="166" formatCode="yyyy-mm-dd"/><numFmt numFmtId="167" formatCode="0.00000"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F7A5A"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

type Cell = { v: CellValue; f?: CellFormat; style?: keyof typeof STYLE; formula?: string }

function cellXml(ref: string, c: Cell): string {
  const s = STYLE[c.style ?? c.f ?? 'text']
  if (c.formula) return `<c r="${ref}" s="${s}"><f>${esc(c.formula)}</f></c>`
  if (c.v == null || c.v === '') return `<c r="${ref}" s="${s}"/>`
  if (typeof c.v === 'number' && Number.isFinite(c.v)) return `<c r="${ref}" s="${s}"><v>${c.v}</v></c>`
  if (c.f === 'date' && typeof c.v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.v)) return `<c r="${ref}" s="${s}"><v>${excelDate(c.v)}</v></c>`
  return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(String(c.v))}</t></is></c>`
}

interface Sheet {
  name: string
  rows: Cell[][]
  widths: number[]
  /** 1-based header row to freeze below and filter on. */
  headerRow?: number
  filterCols?: number
}

function sheetXml(sheet: Sheet): string {
  const rows = sheet.rows.map((r, i) => `<row r="${i + 1}">${r.map((c, j) => cellXml(`${colName(j)}${i + 1}`, c)).join('')}</row>`).join('')
  const cols = sheet.widths.length ? `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''
  const freeze = sheet.headerRow ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.headerRow}" topLeftCell="A${sheet.headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : ''
  const lastDataRow = sheet.rows.length
  const filter = sheet.headerRow && sheet.filterCols ? `<autoFilter ref="A${sheet.headerRow}:${colName(sheet.filterCols - 1)}${Math.max(sheet.headerRow, lastDataRow)}"/>` : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${freeze}${cols}<sheetData>${rows}</sheetData>${filter}</worksheet>`
}

function uniqueSheetName(name: string, used: Set<string>): string {
  const base = (name.replace(/[[\]:*?/\\]/g, ' ').trim() || 'Sheet').slice(0, 28)
  let n = base
  for (let i = 2; used.has(n.toLowerCase()); i++) n = `${base.slice(0, 26)} ${i}`
  used.add(n.toLowerCase())
  return n
}

function tableSheet(block: Extract<Block, { type: 'table' }>, name: string): Sheet {
  const header: Cell[] = block.columns.map((c) => ({ v: c.label, style: 'header' }))
  const body: Cell[][] = block.rows.map((r) => block.columns.map((c) => ({ v: r[c.key] ?? null, f: c.format })))
  const rows = [header, ...body]
  if (block.columns.some((c) => c.total) && body.length) {
    rows.push(
      block.columns.map((c, j) =>
        c.total ? { v: null, f: c.format, formula: `SUM(${colName(j)}2:${colName(j)}${body.length + 1})` } : j === 0 ? { v: 'Total', style: 'bold' as const } : { v: null },
      ),
    )
  }
  const widths = block.columns.map((c) => {
    const longest = Math.max(c.label.length, ...block.rows.slice(0, 200).map((r) => String(r[c.key] ?? '').split('\n')[0].length))
    return Math.min(60, Math.max(8, longest + 2))
  })
  return { name, rows, widths, headerRow: 1, filterCols: block.columns.length }
}

export function buildWorkbookSheets(doc: ReportDoc): Sheet[] {
  const used = new Set<string>()
  const summary: Cell[][] = [[{ v: doc.title, style: 'title' }], [{ v: doc.periodLabel }], [{ v: `Generated ${new Date(doc.generatedAt).toLocaleString()} · amounts in ${doc.currency}` }], []]
  const sheets: Sheet[] = []
  for (const s of doc.sections) {
    for (const b of s.blocks) {
      if (b.type === 'kv') {
        summary.push([{ v: s.title, style: 'header' }, { v: '', style: 'header' }])
        for (const it of b.items) summary.push([{ v: it.label }, { v: it.value, f: it.format }])
        summary.push([])
      } else if (b.type === 'table') {
        sheets.push(tableSheet(b, uniqueSheetName(b.name || s.title, used)))
      } else if (b.type === 'chart') {
        // Chart data as a small table; Excel users can chart it natively.
        sheets.push(
          tableSheet(
            { type: 'table', name: b.title, columns: [{ key: 'label', label: 'Label' }, { key: 'value', label: b.unit === 'r' ? 'R' : b.unit === 'money' ? 'Amount' : 'Value', format: b.unit === 'r' ? 'r' : b.unit === 'money' ? 'money' : 'number' }], rows: b.labels.map((l, i) => ({ label: l, value: b.values[i] })) },
            uniqueSheetName(`${b.title}`, used),
          ),
        )
      } else if (b.type === 'text' && b.items.length) {
        summary.push([{ v: s.title, style: 'header' }, { v: '', style: 'header' }])
        for (const it of b.items) summary.push([{ v: it.heading ?? '' }, { v: it.body }])
        summary.push([])
      }
    }
  }
  used.add('summary')
  return [{ name: 'Summary', rows: summary, widths: [34, 90] }, ...sheets]
}

export async function renderXlsx(doc: ReportDoc): Promise<Blob> {
  const sheets = buildWorkbookSheets(doc)
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
  )
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
  )
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(doc.title)}</dc:title><dc:creator>20 Point</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${doc.generatedAt}</dcterms:created></cp:coreProperties>`,
  )
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${
      sheets.some((s) => s.filterCols)
        ? `<definedNames>${sheets
            .map((s, i) => (s.filterCols && s.headerRow ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(s.name.replace(/'/g, "''"))}'!$A$${s.headerRow}:$${colName(s.filterCols - 1)}$${Math.max(s.headerRow, s.rows.length)}</definedName>` : ''))
            .join('')}</definedNames>`
        : ''
    }</workbook>`,
  )
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  )
  zip.file('xl/styles.xml', STYLES_XML)
  sheets.forEach((s, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
