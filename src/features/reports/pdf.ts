import { jsPDF } from 'jspdf'
import { autoTable } from 'jspdf-autotable'
import { formatCell, toneOfCell, totalsRow } from './format'
import type { Block, ReportDoc } from './reportTypes'

/**
 * A4 PDF: cover block, running header, "Page x of y" footer, stat grids, tables that
 * break across pages with repeated headers, vector charts, text and screenshots that
 * are never split across a page.
 */

const PAGE_W = 210
const PAGE_H = 297
const M = 14
const CONTENT_W = PAGE_W - 2 * M
const TOP = 20
const BOTTOM = PAGE_H - 16
const ACCENT: [number, number, number] = [31, 122, 90]
const POS: [number, number, number] = [31, 138, 91]
const NEG: [number, number, number] = [192, 68, 77]
const MUTED: [number, number, number] = [96, 104, 112]
const INK: [number, number, number] = [20, 24, 28]

/** The built-in PDF fonts use Windows-1252; replace the few symbols outside it. */
export function pdfSafe(s: string): string {
  return s
    .replace(/−/g, '-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/✓/g, '[x]')
    .replace(/✗/g, '[ ]')
    .replace(/∞/g, 'inf')
    .replace(/[   ]/g, ' ')
}

export interface PdfImage {
  dataUrl: string
  width: number
  height: number
}

export async function renderPdf(doc: ReportDoc, loadImage: (url: string) => Promise<PdfImage | null>): Promise<Blob> {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  pdf.setProperties({ title: doc.title, creator: '20 Point', subject: doc.periodLabel })
  let y = TOP

  const ensure = (h: number) => {
    if (y + h > BOTTOM) {
      pdf.addPage()
      y = TOP
    }
  }
  const color = (c: [number, number, number]) => pdf.setTextColor(c[0], c[1], c[2])

  // Cover block (logo on the right when available)
  const logo = doc.logoUrl ? await loadImage(doc.logoUrl) : null
  if (logo) {
    const lh = 24
    const lw = Math.min(40, (logo.width / logo.height) * lh)
    pdf.addImage(logo.dataUrl, 'JPEG', PAGE_W - M - lw, y - 2, lw, (logo.height / logo.width) * lw, undefined, 'FAST')
  }
  pdf.setFillColor(ACCENT[0], ACCENT[1], ACCENT[2])
  pdf.rect(M, y, 3, 22, 'F')
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(20)
  color(INK)
  pdf.text(pdfSafe(doc.title), M + 7, y + 8)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(10.5)
  color(MUTED)
  pdf.text(pdfSafe(doc.periodLabel), M + 7, y + 15)
  pdf.setFontSize(8.5)
  pdf.text(pdfSafe(`${doc.subtitle} Amounts in ${doc.currency}.`), M + 7, y + 20.5, { maxWidth: CONTENT_W - 7 - (logo ? 46 : 0) })
  y += 32

  if (!doc.sections.length) {
    pdf.setFontSize(10)
    pdf.text('This report has no content for the selected period and options.', M, y)
  }

  for (const [si, section] of doc.sections.entries()) {
    ensure(18)
    if (si > 0) y += 3
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(13)
    color(ACCENT)
    pdf.text(pdfSafe(section.title), M, y)
    pdf.setDrawColor(ACCENT[0], ACCENT[1], ACCENT[2])
    pdf.setLineWidth(0.3)
    pdf.line(M, y + 1.8, M + CONTENT_W, y + 1.8)
    y += 7
    for (const block of section.blocks) y = await drawBlock(block)
  }

  async function drawBlock(b: Block): Promise<number> {
    if (b.type === 'kv') {
      const cols = 4
      const cw = CONTENT_W / cols
      const ch = 13
      b.items.forEach((it, i) => {
        if (i % cols === 0) ensure(ch + 1)
        const x = M + (i % cols) * cw
        pdf.setFillColor(244, 246, 247)
        pdf.roundedRect(x + 0.6, y, cw - 1.2, ch - 1.2, 1.5, 1.5, 'F')
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(7)
        color(MUTED)
        pdf.text(pdfSafe(it.label), x + 3, y + 4.2)
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(10.5)
        const tone = it.tone ?? toneOfCell(it.value, it.format)
        color(tone === 'positive' ? POS : tone === 'negative' ? NEG : INK)
        pdf.text(pdfSafe(formatCell(it.value, it.format, doc.currency)), x + 3, y + 9.6, { maxWidth: cw - 5 })
        if (i % cols === cols - 1 || i === b.items.length - 1) y += ch
      })
      return y + 3
    }

    if (b.type === 'table') {
      if (!b.rows.length) {
        ensure(8)
        pdf.setFont('helvetica', 'italic')
        pdf.setFontSize(9)
        color(MUTED)
        pdf.text(pdfSafe(b.emptyText ?? 'No data.'), M, y + 3)
        return y + 8
      }
      ensure(16)
      const totals = totalsRow(b.columns, b.rows)
      const fmtRow = (r: Record<string, unknown>) => b.columns.map((c) => pdfSafe(formatCell((r[c.key] ?? null) as never, c.format, doc.currency, c.pairKey ? (r[c.pairKey] as never) : undefined)))
      autoTable(pdf, {
        startY: y,
        margin: { left: M, right: M, top: TOP, bottom: PAGE_H - BOTTOM },
        head: [b.columns.map((c) => pdfSafe(c.label))],
        body: b.rows.map(fmtRow),
        foot: totals ? [b.columns.map((c, i) => (totals[c.key] == null ? (i === 0 ? 'Total' : '') : pdfSafe(formatCell(totals[c.key], c.format, doc.currency))))] : undefined,
        showFoot: 'lastPage',
        rowPageBreak: 'avoid',
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: b.columns.length > 10 ? 6.6 : 8, cellPadding: 1.4, textColor: INK, lineColor: [221, 225, 228], lineWidth: 0.15, overflow: 'linebreak', valign: 'top' },
        headStyles: { fillColor: ACCENT, textColor: [255, 255, 255], fontStyle: 'bold' },
        footStyles: { fillColor: [236, 240, 241], textColor: INK, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [249, 250, 251] },
        columnStyles: Object.fromEntries(b.columns.map((c, i) => [i, { halign: c.format && c.format !== 'text' && c.format !== 'date' ? 'right' : 'left' }])),
        didParseCell: (data) => {
          if (data.section !== 'body') return
          const col = b.columns[data.column.index]
          const tone = toneOfCell((b.rows[data.row.index]?.[col.key] ?? null) as never, col.format)
          if (tone) data.cell.styles.textColor = tone === 'positive' ? POS : NEG
        },
      })
      return ((pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY ?? y) + 5
    }

    if (b.type === 'chart') {
      const h = 62
      ensure(h + 8)
      drawChart(b, M, y, CONTENT_W, h)
      return y + h + 6
    }

    if (b.type === 'text') {
      for (const it of b.items) {
        if (it.heading) {
          ensure(10)
          pdf.setFont('helvetica', 'bold')
          pdf.setFontSize(9.5)
          color(INK)
          pdf.text(pdfSafe(it.heading), M, y + 3)
          y += 5.5
        }
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(8.8)
        color([55, 62, 68])
        const lines: string[] = pdf.splitTextToSize(pdfSafe(it.body || '—'), CONTENT_W)
        for (const line of lines) {
          ensure(4.4)
          pdf.text(line, M, y + 3)
          y += 4.2
        }
        y += 2.5
      }
      return y + 1
    }

    // images
    for (const it of b.items) {
      const img = it.dataUrl && it.width && it.height ? { dataUrl: it.dataUrl, width: it.width, height: it.height } : it.url ? await loadImage(it.url) : null
      if (!img) {
        ensure(8)
        pdf.setFontSize(8.5)
        color(MUTED)
        pdf.text(pdfSafe(`[Image unavailable] ${it.caption}`), M, y + 3)
        y += 7
        continue
      }
      const maxH = 118
      let w = CONTENT_W
      let h = (img.height / img.width) * w
      if (h > maxH) {
        h = maxH
        w = (img.width / img.height) * h
      }
      ensure(h + 9)
      pdf.addImage(img.dataUrl, 'JPEG', M + (CONTENT_W - w) / 2, y, w, h, undefined, 'FAST')
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(8)
      color(MUTED)
      pdf.text(pdfSafe(it.caption), M, y + h + 4.2, { maxWidth: CONTENT_W })
      y += h + 9
    }
    return y
  }

  function drawChart(b: Extract<Block, { type: 'chart' }>, x: number, top: number, w: number, h: number) {
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(8.5)
    color(INK)
    pdf.text(pdfSafe(b.title), x, top + 3)
    const plotX = x + 16
    const plotY = top + 7
    const plotW = w - 18
    const plotH = h - 18
    const vals = b.values.length ? b.values : [0]
    const max = Math.max(0, ...vals)
    const min = Math.min(0, ...vals)
    const span = max - min || 1
    const yOf = (v: number) => plotY + plotH - ((v - min) / span) * plotH
    pdf.setDrawColor(226, 230, 233)
    pdf.setLineWidth(0.15)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(6.5)
    color(MUTED)
    for (let i = 0; i <= 4; i++) {
      const v = min + (span * i) / 4
      const yy = yOf(v)
      pdf.line(plotX, yy, plotX + plotW, yy)
      const label = b.unit === 'r' ? `${v.toFixed(1)}R` : b.unit === 'money' ? v.toFixed(0) : v.toFixed(v % 1 ? 1 : 0)
      pdf.text(pdfSafe(label), plotX - 1.5, yy + 1, { align: 'right' })
    }
    pdf.setDrawColor(150, 156, 160)
    pdf.line(plotX, yOf(0), plotX + plotW, yOf(0))
    const n = vals.length
    const step = plotW / Math.max(1, n)
    const every = Math.max(1, Math.ceil(n / 14))
    if (b.kind === 'bar') {
      vals.forEach((v, i) => {
        const bw = Math.min(14, step * 0.7)
        const bx = plotX + i * step + (step - bw) / 2
        const c = b.unit === 'count' ? ACCENT : v >= 0 ? POS : NEG
        pdf.setFillColor(c[0], c[1], c[2])
        const y0 = yOf(Math.max(0, v))
        pdf.rect(bx, y0, bw, Math.max(0.3, Math.abs(yOf(v) - yOf(0))), 'F')
      })
    } else {
      pdf.setDrawColor(ACCENT[0], ACCENT[1], ACCENT[2])
      pdf.setLineWidth(0.6)
      for (let i = 1; i < n; i++) pdf.line(plotX + (i - 0.5) * step, yOf(vals[i - 1]), plotX + (i + 0.5) * step, yOf(vals[i]))
    }
    pdf.setFontSize(6)
    color(MUTED)
    b.labels.forEach((l, i) => {
      if (i % every) return
      pdf.text(pdfSafe(l.length > 12 ? `${l.slice(0, 11)}…`.replace('…', '.') : l), plotX + i * step + step / 2, plotY + plotH + 4, { align: 'center' })
    })
  }

  // Running header and footer on every page.
  const pages = pdf.getNumberOfPages()
  for (let p = 1; p <= pages; p++) {
    pdf.setPage(p)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7.5)
    color(MUTED)
    if (p > 1) {
      pdf.text(pdfSafe(`20 Point · ${doc.title}`), M, 10)
      pdf.text(pdfSafe(doc.periodLabel), PAGE_W - M, 10, { align: 'right' })
      pdf.setDrawColor(221, 225, 228)
      pdf.line(M, 12, PAGE_W - M, 12)
    }
    pdf.text(pdfSafe(`Generated ${new Date(doc.generatedAt).toLocaleString()}`), M, PAGE_H - 8)
    pdf.text(`Page ${p} of ${pages}`, PAGE_W - M, PAGE_H - 8, { align: 'right' })
  }
  return pdf.output('blob')
}
