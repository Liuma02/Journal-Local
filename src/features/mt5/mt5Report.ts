import JSZip from 'jszip'
import type { Mt5Position } from './mt5Model'

/**
 * Reads the MT5 "Trade History Report" (History tab → right-click → Report → HTML or
 * Open XML). Only the "Positions" table is used: one row per closed position, with
 * the position id that the live EA also uses, so the two never duplicate each other.
 */

export interface Mt5Report {
  account: string | null
  accountInfo: string | null
  positions: Mt5Position[]
  skipped: { row: number; reason: string }[]
}

type Grid = string[][]

/** Report files are UTF-16 (HTML) or a ZIP (XLSX). */
export async function readReportFile(file: File): Promise<Grid> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return xlsxGrid(bytes)
  return htmlGrid(decodeText(bytes))
}

export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  // UTF-16 without a BOM: every other byte of ASCII text is zero.
  if (bytes.length > 4 && bytes[1] === 0 && bytes[3] === 0) return new TextDecoder('utf-16le').decode(bytes)
  return new TextDecoder('utf-8').decode(bytes)
}

/** Table rows with cells placed at their absolute column (colspans expanded). */
export function htmlGrid(html: string): Grid {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const grid: Grid = []
  for (const tr of Array.from(doc.querySelectorAll('tr'))) {
    const row: string[] = []
    for (const cell of Array.from(tr.children)) {
      if (cell.tagName !== 'TD' && cell.tagName !== 'TH') continue
      const span = Math.max(1, Math.min(50, Number(cell.getAttribute('colspan')) || 1))
      row.push((cell.textContent ?? '').replace(/ /g, ' ').trim())
      for (let i = 1; i < span; i++) row.push('')
    }
    grid.push(row)
  }
  return grid
}

const colIndex = (ref: string) => {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A'
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

export async function xlsxGrid(bytes: Uint8Array): Promise<Grid> {
  const zip = await JSZip.loadAsync(bytes)
  const parser = new DOMParser()
  const shared: string[] = []
  // MT5 writes these parts as UTF-16, Excel as UTF-8.
  const ssBytes = await zip.file('xl/sharedStrings.xml')?.async('uint8array')
  const ss = ssBytes && decodeText(ssBytes)
  if (ss) {
    const d = parser.parseFromString(ss, 'application/xml')
    for (const si of Array.from(d.getElementsByTagName('si'))) shared.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''))
  }
  const sheetPath = Object.keys(zip.files).filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/.test(p)).sort()[0]
  if (!sheetPath) throw new Error('This Excel file has no worksheet.')
  const d = parser.parseFromString(decodeText(await zip.file(sheetPath)!.async('uint8array')), 'application/xml')
  const grid: Grid = []
  for (const r of Array.from(d.getElementsByTagName('row'))) {
    const row: string[] = []
    for (const c of Array.from(r.getElementsByTagName('c'))) {
      const idx = colIndex(c.getAttribute('r') ?? '')
      const type = c.getAttribute('t')
      const v = c.getElementsByTagName('v')[0]?.textContent ?? ''
      let text: string
      if (type === 's') text = shared[Number(v)] ?? ''
      else if (type === 'inlineStr') text = Array.from(c.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('')
      else text = v
      while (row.length < idx) row.push('')
      row[idx] = text.trim()
    }
    grid.push(row)
  }
  return grid
}

/** "1 234.56" / "-12.30" / "" → number or null. */
export function num(s: string | undefined): number | null {
  if (s == null) return null
  const t = s.replace(/[\s ]/g, '')
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/**
 * "2026.11.20 10:15:32" (broker server time) → UTC ms. Excel date serials are also accepted.
 * `serverOffsetHours` is the broker's offset from UTC (often +2, or +3 in summer).
 */
export function serverTimeToUtc(s: string, serverOffsetHours: number): number | null {
  const m = /^(\d{4})[.\-/](\d{2})[.\-/](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s.trim())
  let ms: number
  if (m) ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0))
  else {
    const serial = num(s)
    if (serial == null || serial < 20000 || serial > 80000) return null
    ms = Math.round((serial - 25569) * 86400000)
  }
  return ms - serverOffsetHours * 3600000
}

const norm = (s: string) => s.toLowerCase().replace(/[\s/]/g, '')

export function parseReport(grid: Grid, serverOffsetHours: number): Mt5Report {
  let account: string | null = null
  let accountInfo: string | null = null
  for (const row of grid) {
    const i = row.findIndex((c) => /^account:?$/i.test(c))
    if (i >= 0) {
      const value = row.slice(i + 1).find((c) => c)
      if (value) {
        accountInfo = value
        account = /^\s*(\d{1,20})/.exec(value)?.[1] ?? null
      }
      break
    }
  }

  const start = grid.findIndex((row) => row.some((c) => /^positions$/i.test(c)))
  if (start < 0) throw new Error('No "Positions" table found. In MT5 open the History tab, right-click, choose Report, and save it as HTML or Open XML (Excel).')
  const header = grid[start + 1] ?? []
  const cols: Record<string, number[]> = {}
  header.forEach((c, i) => {
    if (c) (cols[norm(c)] ??= []).push(i)
  })
  const need = ['time', 'position', 'symbol', 'type', 'volume', 'price']
  const missing = need.filter((k) => !cols[k])
  if (missing.length) throw new Error(`The Positions table is missing columns: ${missing.join(', ')}.`)
  const col = {
    openTime: cols.time[0],
    closeTime: cols.time[1],
    position: cols.position[0],
    symbol: cols.symbol[0],
    type: cols.type[0],
    volume: cols.volume[0],
    openPrice: cols.price[0],
    closePrice: cols.price[1],
    sl: cols.sl?.[0],
    tp: cols.tp?.[0],
    commission: cols.commission?.[0],
    swap: cols.swap?.[0],
    profit: cols.profit?.[0],
  }

  const positions: Mt5Position[] = []
  const skipped: Mt5Report['skipped'] = []
  for (let r = start + 2; r < grid.length; r++) {
    const row = grid[r]
    const filled = row.filter((c) => c)
    // The table ends at the next section title (Orders, Deals…) or a blank row.
    if (filled.length <= 1) {
      if (filled.length === 1 && /^[A-Za-z][A-Za-z ]+$/.test(filled[0])) break
      continue
    }
    const at = (i: number | undefined) => (i == null ? '' : (row[i] ?? ''))
    const type = at(col.type).toLowerCase()
    if (type !== 'buy' && type !== 'sell') {
      // Summary rows below the table have no position type.
      if (!/^\d/.test(at(col.position))) break
      skipped.push({ row: r + 1, reason: `type "${at(col.type)}" is not a buy or sell` })
      continue
    }
    const pid = at(col.position).replace(/\D/g, '')
    const openTime = serverTimeToUtc(at(col.openTime), serverOffsetHours)
    const closeTime = col.closeTime != null ? serverTimeToUtc(at(col.closeTime), serverOffsetHours) : null
    const volume = num(at(col.volume).split('/')[0])
    const openPrice = num(at(col.openPrice))
    const closePrice = num(at(col.closePrice))
    if (!pid || openTime == null || volume == null || openPrice == null) {
      skipped.push({ row: r + 1, reason: 'missing position id, time, volume or price' })
      continue
    }
    positions.push({
      positionId: pid,
      symbol: at(col.symbol),
      direction: type,
      volume,
      openTime,
      openPrice,
      sl: num(at(col.sl)) || null,
      tp: num(at(col.tp)) || null,
      closed: closeTime != null && closePrice != null,
      closeTime,
      closePrice,
      commission: num(at(col.commission)) ?? 0,
      swap: num(at(col.swap)) ?? 0,
      fee: 0,
      profit: num(at(col.profit)) ?? 0,
    })
  }
  return { account, accountInfo, positions, skipped }
}
