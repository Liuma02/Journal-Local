import PptxGenJS from 'pptxgenjs'
import { formatCell, toneOfCell, totalsRow } from './format'
import type { Block, ReportDoc } from './reportTypes'

/**
 * 16:9 editable PowerPoint: a title slide, a divider per section, stat slides with
 * text boxes, tables split across slides, native (editable) charts, text slides and
 * one screenshot per slide.
 */

const ACCENT = '1F7A5A'
const INK = '14181C'
const MUTED = '5F6870'
const POS = '1F8A5B'
const NEG = 'C0444D'
const W = 13.333
const FONT = 'Calibri'

export async function renderPptx(doc: ReportDoc, loadImage: (url: string) => Promise<{ dataUrl: string; width: number; height: number } | null>): Promise<Blob> {
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.title = doc.title
  pptx.company = '20 Point'
  pptx.defineSlideMaster({
    title: 'CONTENT',
    background: { color: 'FFFFFF' },
    objects: [
      { rect: { x: 0, y: 0, w: W, h: 0.12, fill: { color: ACCENT } } },
      { text: { text: `20 Point · ${doc.title} · ${doc.periodLabel}`, options: { x: 0.5, y: 7.05, w: 9, h: 0.3, fontSize: 9, color: MUTED, fontFace: FONT } } },
    ],
    slideNumber: { x: 12.3, y: 7.05, w: 0.6, h: 0.3, fontSize: 9, color: MUTED, fontFace: FONT },
  })

  const title = pptx.addSlide()
  title.background = { color: '0F1A17' }
  title.addShape('rect', { x: 0.6, y: 2.55, w: 0.12, h: 1.9, fill: { color: '3FB68B' } })
  title.addText(doc.title, { x: 0.95, y: 2.4, w: 11.5, h: 1, fontSize: 40, bold: true, color: 'FFFFFF', fontFace: FONT })
  title.addText(doc.periodLabel, { x: 0.95, y: 3.35, w: 11.5, h: 0.6, fontSize: 20, color: 'A9D9C5', fontFace: FONT })
  title.addText(`${doc.subtitle}\nAmounts in ${doc.currency} · generated ${new Date(doc.generatedAt).toLocaleString()}`, { x: 0.95, y: 4.0, w: 11.5, h: 0.8, fontSize: 12, color: 'C9D1D6', fontFace: FONT })

  const logo = doc.logoUrl ? await loadImage(doc.logoUrl) : null
  if (logo) {
    const h = 2.2
    const w = (logo.width / logo.height) * h
    title.addShape('roundRect', { x: W - w - 1.0, y: 0.55, w: w + 0.5, h: h + 0.5, fill: { color: 'FFFFFF' }, rectRadius: 0.12, line: { color: 'FFFFFF' } })
    title.addImage({ data: logo.dataUrl, x: W - w - 0.75, y: 0.8, w, h })
  }

  const heading = (s: PptxGenJS.Slide, text: string) => s.addText(text, { x: 0.5, y: 0.3, w: 12.3, h: 0.6, fontSize: 24, bold: true, color: INK, fontFace: FONT })

  for (const section of doc.sections) {
    let first = true
    const slideTitle = () => {
      const t = first ? section.title : `${section.title} (continued)`
      first = false
      return t
    }
    for (const b of section.blocks) await addBlock(b, slideTitle)
  }

  async function addBlock(b: Block, slideTitle: () => string) {
    if (b.type === 'kv') {
      const s = pptx.addSlide({ masterName: 'CONTENT' })
      heading(s, slideTitle())
      const cols = 4
      const cw = 3.0
      const ch = 1.15
      b.items.slice(0, 16).forEach((it, i) => {
        const x = 0.5 + (i % cols) * (cw + 0.1)
        const y = 1.15 + Math.floor(i / cols) * (ch + 0.12)
        const tone = it.tone ?? toneOfCell(it.value, it.format)
        s.addShape('roundRect', { x, y, w: cw, h: ch, fill: { color: 'F2F5F4' }, line: { color: 'E1E6E4' }, rectRadius: 0.08 })
        s.addText(
          [
            { text: it.label, options: { fontSize: 11, color: MUTED, breakLine: true } },
            { text: formatCell(it.value, it.format, doc.currency), options: { fontSize: 22, bold: true, color: tone === 'positive' ? POS : tone === 'negative' ? NEG : INK } },
          ],
          { x: x + 0.15, y, w: cw - 0.3, h: ch, fontFace: FONT, valign: 'middle' },
        )
      })
      return
    }
    if (b.type === 'table') {
      const totals = totalsRow(b.columns, b.rows)
      const rows = b.rows.map((r) => b.columns.map((c) => ({ text: formatCell(r[c.key] ?? null, c.format, doc.currency, c.pairKey ? r[c.pairKey] : undefined), color: toneOfCell(r[c.key] ?? null, c.format) })))
      if (totals) rows.push(b.columns.map((c, i) => ({ text: totals[c.key] == null ? (i === 0 ? 'Total' : '') : formatCell(totals[c.key], c.format, doc.currency), color: undefined })))
      const perSlide = b.columns.length > 10 ? 14 : 12
      const chunks = rows.length ? Array.from({ length: Math.ceil(rows.length / perSlide) }, (_, i) => rows.slice(i * perSlide, (i + 1) * perSlide)) : [[]]
      for (const chunk of chunks) {
        const s = pptx.addSlide({ masterName: 'CONTENT' })
        heading(s, `${slideTitle()}${b.name && !/^(Trades|Days)$/.test(b.name) ? ` · ${b.name}` : ''}`)
        if (!chunk.length) {
          s.addText(b.emptyText ?? 'No data.', { x: 0.5, y: 1.3, w: 12, h: 0.5, fontSize: 14, color: MUTED, italic: true, fontFace: FONT })
          continue
        }
        const fs = b.columns.length > 10 ? 8 : 11
        const header = b.columns.map((c) => ({ text: c.label, options: { bold: true, color: 'FFFFFF', fill: { color: ACCENT }, fontSize: fs } }))
        const body = chunk.map((r, ri) =>
          r.map((cell, ci) => ({
            text: cell.text,
            options: {
              fontSize: fs,
              color: cell.color === 'positive' ? POS : cell.color === 'negative' ? NEG : INK,
              bold: totals != null && chunk === chunks[chunks.length - 1] && ri === chunk.length - 1,
              align: (b.columns[ci].format && b.columns[ci].format !== 'text' && b.columns[ci].format !== 'date' ? 'right' : 'left') as 'right' | 'left',
              fill: { color: ri % 2 ? 'F7F9F8' : 'FFFFFF' },
            },
          })),
        )
        s.addTable([header, ...body], { x: 0.5, y: 1.1, w: 12.3, fontFace: FONT, border: { type: 'solid', pt: 0.5, color: 'DDE3E1' }, valign: 'middle', autoPage: false })
      }
      return
    }
    if (b.type === 'chart') {
      const s = pptx.addSlide({ masterName: 'CONTENT' })
      heading(s, slideTitle())
      const data = [{ name: b.title, labels: b.labels.length ? b.labels : ['—'], values: b.values.length ? b.values : [0] }]
      const common = {
        x: 0.5,
        y: 1.1,
        w: 12.3,
        h: 5.7,
        showTitle: true,
        title: b.title,
        titleFontSize: 13,
        titleColor: INK,
        catAxisLabelFontSize: 10,
        valAxisLabelFontSize: 10,
        valAxisLabelFormatCode: b.unit === 'r' ? '0.0"R"' : b.unit === 'money' ? '#,##0' : '0',
        showLegend: false,
        valGridLine: { color: 'E6EAE8', size: 0.5 },
      }
      if (b.kind === 'line') s.addChart(pptx.ChartType.line, data, { ...common, chartColors: [ACCENT], lineSize: 2, lineDataSymbol: 'none' })
      else s.addChart(pptx.ChartType.bar, data, { ...common, barDir: 'col', chartColors: [b.unit === 'count' ? ACCENT : POS], invertedColors: [NEG], barGapWidthPct: 60 })
      return
    }
    if (b.type === 'text') {
      // Roughly 1,400 characters per slide keeps text readable at 13 pt.
      let buf: PptxGenJS.TextProps[] = []
      let size = 0
      const flush = () => {
        if (!buf.length) return
        const s = pptx.addSlide({ masterName: 'CONTENT' })
        heading(s, slideTitle())
        s.addText(buf, { x: 0.5, y: 1.05, w: 12.3, h: 5.85, fontFace: FONT, valign: 'top', fontSize: 13, color: INK, paraSpaceAfter: 4 })
        buf = []
        size = 0
      }
      for (const it of b.items) {
        const len = (it.heading?.length ?? 0) + it.body.length
        if (size + len > 1400) flush()
        if (it.heading) buf.push({ text: it.heading, options: { bold: true, color: ACCENT, breakLine: true } })
        buf.push({ text: it.body.length > 2600 ? `${it.body.slice(0, 2600)}…` : it.body || '—', options: { breakLine: true } })
        size += len
      }
      flush()
      return
    }
    for (const it of b.items) {
      const s = pptx.addSlide({ masterName: 'CONTENT' })
      heading(s, slideTitle())
      const img = it.dataUrl && it.width && it.height ? { dataUrl: it.dataUrl, width: it.width, height: it.height } : it.url ? await loadImage(it.url) : null
      if (img) {
        const maxW = 12.3
        const maxH = 5.2
        let w = maxW
        let h = (img.height / img.width) * w
        if (h > maxH) {
          h = maxH
          w = (img.width / img.height) * h
        }
        s.addImage({ data: img.dataUrl, x: 0.5 + (maxW - w) / 2, y: 1.05, w, h })
      } else {
        s.addText('Image unavailable', { x: 0.5, y: 3, w: 12.3, h: 0.5, align: 'center', color: MUTED, fontFace: FONT })
      }
      s.addText(it.caption, { x: 0.5, y: 6.4, w: 12.3, h: 0.45, fontSize: 12, color: MUTED, fontFace: FONT })
    }
  }

  return (await pptx.write({ outputType: 'blob' })) as Blob
}
