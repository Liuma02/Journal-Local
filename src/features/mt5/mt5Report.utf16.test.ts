import JSZip from 'jszip'
import { expect, it } from 'vitest'
import { parseReport, xlsxGrid } from './mt5Report'

const utf16 = (s: string) => {
  const out = new Uint8Array(2 + s.length * 2)
  out.set([0xff, 0xfe])
  for (let i = 0; i < s.length; i++) out.set([s.charCodeAt(i) & 255, s.charCodeAt(i) >> 8], 2 + i * 2)
  return out
}
const utf8 = (s: string) => new TextEncoder().encode(s)

const header = ['Time', 'Position', 'Symbol', 'Type', 'Volume', 'Price', 'S / L', 'T / P', 'Time', 'Price', 'Commission', 'Swap', 'Profit']
const trade = ['2026.11.26 17:02:36', '1001', 'NDX100', 'sell', '0.2', '26238.43', '26256.67', '26167.49', '2026.11.26 17:56:04', '26256.76', '0.00', '0.00', '-36.66']

it.each([
  ['UTF-16 (MT5)', utf16],
  ['UTF-8 (Excel)', utf8],
])('reads xlsx parts stored as %s', async (_name, encode) => {
  const strings = [...new Set(['Positions', ...header, ...trade])]
  const row = (r: number, cells: string[]) =>
    `<row r="${r}">${cells.map((c, i) => `<c r="${String.fromCharCode(65 + i)}${r}" t="s"><v>${strings.indexOf(c)}</v></c>`).join('')}</row>`
  const zip = new JSZip()
  zip.file('xl/sharedStrings.xml', encode(`<?xml version="1.0"?><sst>${strings.map((s) => `<si><t>${s}</t></si>`).join('')}</sst>`))
  zip.file('xl/worksheets/sheet1.xml', encode(`<?xml version="1.0"?><worksheet><sheetData>${row(1, ['Positions'])}${row(2, header)}${row(3, trade)}</sheetData></worksheet>`))
  const report = parseReport(await xlsxGrid(await zip.generateAsync({ type: 'uint8array' })), 2)
  expect(report.skipped).toEqual([])
  expect(report.positions).toHaveLength(1)
  expect(report.positions[0]).toMatchObject({ positionId: '1001', symbol: 'NDX100', direction: 'sell', profit: -36.66 })
})
