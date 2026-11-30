import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { dealsToPositions, inZone, normalizeSymbol, positionToTrade, sessionFor, type Mt5Deal } from './mt5Model'
import { decodeText, htmlGrid, parseReport, serverTimeToUtc, xlsxGrid } from './mt5Report'

const H = 3600_000
// Server time is UTC+2: 2026-11-20 10:00:00 server = 08:00 UTC.
const server = (iso: string) => Date.parse(`${iso}Z`)
const deal = (d: Partial<Mt5Deal>): Mt5Deal => ({ ticket: 1, position_id: 500, time_msc: 0, type: 0, entry: 0, symbol: 'EURUSD.m', volume: 1, price: 1.1, sl: 0, tp: 0, commission: 0, swap: 0, fee: 0, profit: 0, ...d })

describe('MT5 mapping', () => {
  it('keeps the instrument name from broker symbols', () => {
    expect(normalizeSymbol('EURUSD.m')).toBe('EURUSD')
    expect(normalizeSymbol('EURUSDm')).toBe('EURUSD')
    expect(normalizeSymbol('GBPJPY+')).toBe('GBPJPY')
    expect(normalizeSymbol('#XAUUSD')).toBe('XAUUSD')
    expect(normalizeSymbol('US30')).toBe('US30')
    expect(normalizeSymbol('eurusd')).toBe('EURUSD')
  })

  it('converts UTC to the user time zone and picks the session', () => {
    expect(inZone(Date.UTC(2026, 10, 20, 23, 30), 'Asia/Tokyo')).toEqual({ date: '2026-11-21', time: '08:30:00' })
    expect(inZone(Date.UTC(2026, 10, 20, 8, 0), 'Not/AZone')).toEqual({ date: '2026-11-20', time: '08:00:00' })
    expect(sessionFor(Date.UTC(2026, 0, 1, 8))).toBe('london')
    expect(sessionFor(Date.UTC(2026, 0, 1, 13))).toBe('london_ny_overlap')
    expect(sessionFor(Date.UTC(2026, 0, 1, 18))).toBe('new_york')
    expect(sessionFor(Date.UTC(2026, 0, 1, 3))).toBe('asian')
    expect(sessionFor(Date.UTC(2026, 0, 1, 22))).toBe('sydney')
  })

  it('builds a closed trade from deals with partial closes', () => {
    const deals = [
      deal({ ticket: 1, time_msc: server('2026-11-20T10:00:00'), entry: 0, type: 0, volume: 1, price: 1.1, sl: 1.095, tp: 1.11, commission: -3.5 }),
      deal({ ticket: 2, time_msc: server('2026-11-20T11:00:00'), entry: 1, type: 1, volume: 0.5, price: 1.105, commission: -1.75, profit: 250 }),
      deal({ ticket: 3, time_msc: server('2026-11-20T12:30:00'), entry: 1, type: 1, volume: 0.5, price: 1.11, commission: -1.75, swap: -0.4, profit: 500 }),
      deal({ ticket: 3, time_msc: server('2026-11-20T12:30:00'), entry: 1, type: 1, volume: 0.5, price: 1.11 }), // duplicate ticket ignored
      deal({ ticket: 9, position_id: 0, type: 2, entry: 0, profit: 10000 }), // balance deal ignored
    ]
    const [p] = dealsToPositions(deals, 2 * 3600)
    expect(p.closed).toBe(true)
    expect(p.openTime).toBe(server('2026-11-20T10:00:00') - 2 * H)
    const t = positionToTrade(p, '1234567', 'UTC')
    expect(t).toMatchObject({
      external_source: 'mt5',
      external_account: '1234567',
      external_id: '500',
      pair: 'EURUSD',
      direction: 'buy',
      trade_date: '2026-11-20',
      entry_time: '08:00:00',
      exit_time: '10:30:00',
      duration_minutes: 150,
      session: 'london',
      entry_price: 1.1,
      exit_price: 1.1075,
      stop_loss: 1.095,
      position_size: 1,
      planned_rr: 2,
      outcome: 'win',
      pnl: 742.6,
      fees: 7,
      result_r: 1.5,
    })
  })

  it('keeps a position open until fully closed, and skips positions without their opening deal', () => {
    const open = dealsToPositions(
      [deal({ ticket: 1, time_msc: server('2026-11-20T10:00:00'), volume: 1 }), deal({ ticket: 2, entry: 1, type: 1, time_msc: server('2026-11-20T11:00:00'), volume: 0.4, price: 1.105, profit: 200 })],
      0,
    )
    const t = positionToTrade(open[0], '1', 'UTC')
    expect(t).toMatchObject({ outcome: 'open', pnl: null, exit_price: null, exit_date: null, result_r: null })
    expect(dealsToPositions([deal({ entry: 1, type: 1 })], 0)).toEqual([])
  })

  it('handles sells, losses and stops at break-even', () => {
    const [p] = dealsToPositions(
      [
        deal({ ticket: 1, type: 1, entry: 0, price: 1.3, sl: 1.302, tp: 1.296, time_msc: server('2026-11-20T15:00:00') }),
        deal({ ticket: 2, type: 0, entry: 1, price: 1.302, profit: -200, commission: -7, time_msc: server('2026-11-20T15:20:00') }),
      ],
      0,
    )
    expect(positionToTrade(p, '1', 'UTC')).toMatchObject({ direction: 'sell', outcome: 'loss', pnl: -207, result_r: -1, planned_rr: 2 })
    // Stop moved to entry: no risk, so no R.
    const be = positionToTrade({ ...p, sl: 1.3 }, '1', 'UTC')
    expect(be.result_r).toBeNull()
    expect(be.planned_rr).toBeNull()
  })

  it('keeps the Edge Function copy of the model identical', () => {
    const a = readFileSync(join(process.cwd(), 'src/features/mt5/mt5Model.ts'), 'utf8')
    const b = readFileSync(join(process.cwd(), 'supabase/functions/mt5-sync/mt5Model.ts'), 'utf8')
    expect(b).toBe(a)
  })
})

// Shaped like MT5's HTML "Trade History Report": UTF-16, colspans and hidden cells.
const REPORT_HTML = `<html><body><table>
<tr><th colspan="13"><div>Trade History Report</div></th></tr>
<tr><th colspan="3">Name:</th><th colspan="10"><b>Test Trader</b></th></tr>
<tr><th colspan="3">Account:</th><th colspan="10"><b>51234567 (USD, Demo-Server, demo, Hedge)</b></th></tr>
<tr><th colspan="13"><div><b>Positions</b></div></th></tr>
<tr><td>Time</td><td>Position</td><td>Symbol</td><td>Type</td><td class="hidden" colspan="8"></td><td>Volume</td><td>Price</td><td>S / L</td><td>T / P</td><td>Time</td><td>Price</td><td>Commission</td><td>Swap</td><td>Profit</td></tr>
<tr><td>2026.11.20 10:00:00</td><td>700001</td><td>EURUSD</td><td>buy</td><td class="hidden" colspan="8"></td><td>1.00</td><td>1.10000</td><td>1.09500</td><td>1.11000</td><td>2026.11.20 12:00:00</td><td>1.11000</td><td>-7.00</td><td>0.00</td><td>1 000.00</td></tr>
<tr><td>2026.11.21 16:30:00</td><td>700002</td><td>XAUUSD.m</td><td>sell</td><td class="hidden" colspan="8"></td><td>0.10</td><td>2650.50</td><td></td><td></td><td>2026.11.21 17:00:00</td><td>2655.50</td><td>0.00</td><td>-1.20</td><td>-50.00</td></tr>
<tr><td>2026.11.21 18:00:00</td><td>700003</td><td>EURUSD</td><td>balance</td><td class="hidden" colspan="8"></td><td>0</td><td>0</td><td></td><td></td><td></td><td></td><td>0</td><td>0</td><td>0</td></tr>
<tr><td colspan="13"></td></tr>
<tr><th colspan="13"><div><b>Orders</b></div></th></tr>
<tr><td>Open Time</td><td>Order</td></tr>
</table></body></html>`

function utf16(s: string): Uint8Array {
  const out = new Uint8Array(2 + s.length * 2)
  out[0] = 0xff
  out[1] = 0xfe
  for (let i = 0; i < s.length; i++) {
    out[2 + i * 2] = s.charCodeAt(i) & 0xff
    out[3 + i * 2] = s.charCodeAt(i) >> 8
  }
  return out
}

describe('MT5 report import', () => {
  it('reads the Positions table of an HTML report', () => {
    const r = parseReport(htmlGrid(decodeText(utf16(REPORT_HTML))), 2)
    expect(r.account).toBe('51234567')
    expect(r.positions).toHaveLength(2)
    expect(r.skipped).toEqual([{ row: 8, reason: 'type "balance" is not a buy or sell' }])
    const [a, b] = r.positions
    expect(a).toMatchObject({ positionId: '700001', direction: 'buy', volume: 1, openPrice: 1.1, sl: 1.095, tp: 1.11, closePrice: 1.11, commission: -7, profit: 1000, closed: true })
    expect(a.openTime).toBe(Date.UTC(2026, 10, 20, 8))
    expect(b).toMatchObject({ symbol: 'XAUUSD.m', sl: null, tp: null, swap: -1.2, profit: -50 })
    const t = positionToTrade(a, r.account!, 'Europe/London')
    expect(t).toMatchObject({ pair: 'EURUSD', entry_time: '08:00:00', pnl: 993, fees: 7, result_r: 2, outcome: 'win' })
    expect(positionToTrade(b, r.account!, 'UTC')).toMatchObject({ pair: 'XAUUSD', outcome: 'loss', pnl: -51.2, result_r: null })
  })

  it('reads the same table from an Excel report', async () => {
    const rows = [
      ['Trade History Report'],
      ['Account:', '', '', '51234567 (USD, Demo-Server, demo, Hedge)'],
      ['Positions'],
      ['Time', 'Position', 'Symbol', 'Type', 'Volume', 'Price', 'S / L', 'T / P', 'Time', 'Price', 'Commission', 'Swap', 'Profit'],
      ['2026.11.20 10:00:00', '700001', 'EURUSD', 'buy', '1', '1.1', '1.095', '1.11', '2026.11.20 12:00:00', '1.11', '-7', '0', '1000'],
      [],
      ['Orders'],
    ]
    const col = (i: number) => String.fromCharCode(65 + i)
    const sheet = `<?xml version="1.0"?><worksheet><sheetData>${rows
      .map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => (v === '' ? '' : `<c r="${col(ci)}${ri + 1}" t="inlineStr"><is><t>${v}</t></is></c>`)).join('')}</row>`)
      .join('')}</sheetData></worksheet>`
    const zip = new JSZip()
    zip.file('xl/worksheets/sheet1.xml', sheet)
    const grid = await xlsxGrid(await zip.generateAsync({ type: 'uint8array' }))
    const r = parseReport(grid, 2)
    expect(r.account).toBe('51234567')
    expect(r.positions).toHaveLength(1)
    expect(r.positions[0]).toMatchObject({ positionId: '700001', sl: 1.095, profit: 1000 })
  })

  it('explains when the file is not a report', () => {
    expect(() => parseReport([['hello']], 2)).toThrow(/No "Positions" table/)
    expect(serverTimeToUtc('2026.11.20 10:00', 3)).toBe(Date.UTC(2026, 10, 20, 7))
    expect(serverTimeToUtc('nonsense', 0)).toBeNull()
  })
})
