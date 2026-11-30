import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { parsePptx, PptxError } from './pptx'

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9])

const rels = (items: [string, string, string, string?][]) =>
  `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items
    .map(([id, type, target, mode]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"${mode ? ` TargetMode="${mode}"` : ''}/>`)
    .join('')}</Relationships>`

const text = (t: string, ph?: string) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="2" name="t"/><p:cNvSpPr/><p:nvPr>${ph ? `<p:ph type="${ph}"/>` : ''}</p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/>${t
    .split('\n')
    .map((l) => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`)
    .join('')}</p:txBody></p:sp>`

const pic = (rid: string, x: number, y: number, w: number, h: number) =>
  `<p:pic><p:nvPicPr><p:cNvPr id="3" name="p"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm></p:spPr></p:pic>`

const slide = (body: string, attrs = '') => `<?xml version="1.0"?><p:sld ${NS}${attrs}><p:cSld><p:spTree>${body}</p:spTree></p:cSld></p:sld>`

async function buildDeck(): Promise<Uint8Array> {
  const z = new JSZip()
  z.file('[Content_Types].xml', '<Types/>')
  // Slide order in sldIdLst deliberately differs from file names.
  z.file('ppt/presentation.xml', `<?xml version="1.0"?><p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId3"/><p:sldId id="257" r:id="rId2"/><p:sldId id="258" r:id="rId4"/></p:sldIdLst><p:sldSz cx="12000000" cy="6000000"/></p:presentation>`)
  z.file('ppt/_rels/presentation.xml.rels', rels([['rId2', 'slide', 'slides/slide1.xml'], ['rId3', 'slide', 'slides/slide2.xml'], ['rId4', 'slide', 'slides/slide3.xml']]))

  // First in order: two screenshots side by side, one inside a scaled group, plus notes.
  z.file(
    'ppt/slides/slide2.xml',
    slide(
      text('EURUSD Long', 'title') +
        text('Entry on London open\n+2R') +
        pic('rIdA', 0, 0, 6000000, 3000000) +
        `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="9" name="g"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="6000000" y="3000000"/><a:ext cx="6000000" cy="3000000"/><a:chOff x="0" y="0"/><a:chExt cx="12000000" cy="6000000"/></a:xfrm></p:grpSpPr>${pic('rIdB', 0, 0, 12000000, 6000000)}</p:grpSp>` +
        pic('rIdA', 0, 0, 10, 10) + // duplicate reference to the same media → kept once
        text('3', 'sldNum'),
    ),
  )
  z.file('ppt/slides/_rels/slide2.xml.rels', rels([['rIdA', 'image', '../media/image1.png'], ['rIdB', 'image', '../media/image2.jpeg'], ['rIdN', 'notesSlide', '../notesSlides/notesSlide1.xml']]))
  z.file('ppt/notesSlides/notesSlide1.xml', `<?xml version="1.0"?><p:notes ${NS}><p:cSld><p:spTree>${text('Should have waited for retest', 'body')}${text('3', 'sldNum')}</p:spTree></p:cSld></p:notes>`)

  // Second: hidden, linked image + unsupported svg + table text.
  z.file(
    'ppt/slides/slide1.xml',
    slide(
      pic('rIdL', 0, 0, 100, 100) +
        pic('rIdS', 0, 0, 100, 100) +
        `<p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:txBody><a:p><a:r><a:t>Pair</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>GBPJPY</a:t></a:r></a:p></a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`,
      ' show="0"',
    ),
  )
  z.file('ppt/slides/_rels/slide1.xml.rels', rels([['rIdL', 'image', 'https://example.com/x.png', 'External'], ['rIdS', 'image', '../media/image3.svg']]))
  z.file('ppt/media/image3.svg', '<svg/>')

  // Third: referenced but missing from the package.
  z.file('ppt/media/image1.png', PNG)
  z.file('ppt/media/image2.jpeg', JPG)
  return z.generateAsync({ type: 'uint8array' })
}

describe('parsePptx', () => {
  it('extracts slides in presentation order with text, notes and positioned images', async () => {
    const deck = await parsePptx(await buildDeck())
    expect(deck.aspect).toBe(2)
    expect(deck.slides.map((s) => s.number)).toEqual([1, 2])

    const [first, second] = deck.slides
    expect(first.title).toBe('EURUSD Long')
    expect(first.body).toBe('Entry on London open\n+2R')
    expect(first.notes).toBe('Should have waited for retest')
    expect(first.hidden).toBe(false)
    expect(first.images.map((i) => [i.name, i.mime])).toEqual([
      ['image1.png', 'image/png'],
      ['image2.jpeg', 'image/jpeg'],
    ])
    expect(first.images[0].box).toEqual({ x: 0, y: 0, w: 0.5, h: 0.5 })
    // Group transform: child fills its group, which occupies the bottom-right quarter.
    expect(first.images[1].box).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 })
    expect(Array.from(first.images[0].data)).toEqual(Array.from(PNG))

    expect(second.hidden).toBe(true)
    expect(second.body).toBe('Pair | GBPJPY')
    expect(second.images).toEqual([])
    expect(deck.warnings.some((w) => /linked/.test(w))).toBe(true)
    expect(deck.warnings.some((w) => /image3\.svg/.test(w))).toBe(true)
    expect(deck.warnings.some((w) => /Slide 3 is missing/.test(w))).toBe(true)
  })

  it('rejects non-pptx input with a clear message', async () => {
    await expect(parsePptx(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow(PptxError)
    await expect(parsePptx(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]))).rejects.toThrow(/older \.ppt/)
    await expect(parsePptx(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]))).rejects.toThrow(/damaged/)
    const z = new JSZip()
    z.file('word/document.xml', '<x/>')
    await expect(parsePptx(await z.generateAsync({ type: 'uint8array' }))).rejects.toThrow(/doesn't contain a PowerPoint/)
  })

  it('reports a presentation with no slides', async () => {
    const z = new JSZip()
    z.file('ppt/presentation.xml', `<p:presentation ${NS}><p:sldIdLst/></p:presentation>`)
    await expect(parsePptx(await z.generateAsync({ type: 'uint8array' }))).rejects.toThrow(/no slides/)
  })
})
