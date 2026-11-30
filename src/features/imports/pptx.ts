import JSZip from 'jszip'

/**
 * Client-side .pptx reader. A .pptx is a zip of XML parts (ECMA-376 / OOXML):
 *   ppt/presentation.xml           slide size + ordered slide list (sldIdLst)
 *   ppt/_rels/presentation.xml.rels  rId → slides/slideN.xml
 *   ppt/slides/slideN.xml          shapes: text (p:sp), pictures (p:pic), groups (p:grpSp), tables
 *   ppt/slides/_rels/slideN.xml.rels rId → ../media/imageK.png, ../notesSlides/notesSlideN.xml
 *
 * The original file is never modified; this only reads it.
 * Elements are matched by local name so both Transitional and Strict OOXML namespaces work.
 */

export interface ParsedImage {
  /** File name inside the package, e.g. image3.png */
  name: string
  /** Full path inside the package, e.g. ppt/media/image3.png */
  path: string
  mime: string
  data: Uint8Array
  /** Position on the slide as fractions of slide width/height, when known. */
  box: { x: number; y: number; w: number; h: number } | null
}

export interface ParsedSlide {
  number: number
  hidden: boolean
  title: string
  body: string
  notes: string
  images: ParsedImage[]
}

export interface ParsedPresentation {
  /** Slide width / height (e.g. 1.777 for 16:9). */
  aspect: number
  slides: ParsedSlide[]
  /** Non-fatal problems: skipped media, unreadable slides, etc. */
  warnings: string[]
}

export class PptxError extends Error {}

export const MAX_PPTX_BYTES = 200 * 1024 * 1024
const MAX_IMAGE_BYTES = 50 * 1024 * 1024

const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jpe: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  emf: 'image/x-emf',
  wmf: 'image/x-wmf',
  webp: 'image/webp',
}

/** Quick signature check before unzipping. */
export function sniffPackage(head: Uint8Array): 'zip' | 'ole' | 'unknown' {
  if (head[0] === 0x50 && head[1] === 0x4b && (head[2] === 0x03 || head[2] === 0x05) ) return 'zip'
  if (head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0) return 'ole'
  return 'unknown'
}

/* ---------- XML helpers ---------- */

const parser = () => new DOMParser()

function parseXml(text: string, part: string): Document {
  const doc = parser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new PptxError(`The file is damaged: ${part} could not be read.`)
  return doc
}

function kids(el: Element, local: string): Element[] {
  return Array.from(el.children).filter((c) => c.localName === local)
}

function kid(el: Element | null | undefined, local: string): Element | null {
  if (!el) return null
  for (const c of Array.from(el.children)) if (c.localName === local) return c
  return null
}

function descendants(el: Element | Document, local: string): Element[] {
  return Array.from(el.getElementsByTagName('*')).filter((e) => e.localName === local)
}

function attr(el: Element | null | undefined, local: string): string | null {
  if (!el) return null
  for (const a of Array.from(el.attributes)) if (a.localName === local) return a.value
  return null
}

/** A relationship-namespace attribute (r:id, r:embed, r:link), never a same-named plain attribute. */
function relAttr(el: Element | null | undefined, local: string): string | null {
  if (!el) return null
  for (const a of Array.from(el.attributes)) if (a.localName === local && a.namespaceURI?.includes('relationships')) return a.value
  return null
}

function resolvePath(fromPart: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1)
  const base = fromPart.split('/').slice(0, -1)
  for (const seg of target.split('/')) {
    if (seg === '..') base.pop()
    else if (seg && seg !== '.') base.push(seg)
  }
  return base.join('/')
}

function relsPath(part: string): string {
  const i = part.lastIndexOf('/')
  return `${part.slice(0, i)}/_rels/${part.slice(i + 1)}.rels`
}

interface Rel {
  type: string
  target: string
  external: boolean
}

async function readRels(zip: JSZip, part: string): Promise<Map<string, Rel>> {
  const map = new Map<string, Rel>()
  const file = zip.file(relsPath(part))
  if (!file) return map
  const doc = parseXml(await file.async('string'), relsPath(part))
  for (const r of descendants(doc, 'Relationship')) {
    const id = attr(r, 'Id')
    const target = attr(r, 'Target')
    if (!id || !target) continue
    const external = attr(r, 'TargetMode') === 'External'
    map.set(id, { type: attr(r, 'Type') ?? '', target: external ? target : resolvePath(part, target), external })
  }
  return map
}

/* ---------- Geometry ---------- */

interface Transform {
  /** Maps child coordinates (EMU) to slide coordinates. */
  apply(x: number, y: number, w: number, h: number): [number, number, number, number]
}
const IDENTITY: Transform = { apply: (x, y, w, h) => [x, y, w, h] }

function readXfrm(spPr: Element | null) {
  const xfrm = kid(spPr, 'xfrm')
  const off = kid(xfrm, 'off')
  const ext = kid(xfrm, 'ext')
  if (!off || !ext) return null
  return {
    x: Number(attr(off, 'x') ?? 0),
    y: Number(attr(off, 'y') ?? 0),
    w: Number(attr(ext, 'cx') ?? 0),
    h: Number(attr(ext, 'cy') ?? 0),
    chOff: kid(xfrm, 'chOff'),
    chExt: kid(xfrm, 'chExt'),
  }
}

function groupTransform(grpSp: Element, parent: Transform): Transform {
  const x = readXfrm(kid(grpSp, 'grpSpPr'))
  if (!x || !x.chOff || !x.chExt) return parent
  const cx = Number(attr(x.chOff, 'x') ?? 0)
  const cy = Number(attr(x.chOff, 'y') ?? 0)
  const cw = Number(attr(x.chExt, 'cx') ?? 0) || 1
  const ch = Number(attr(x.chExt, 'cy') ?? 0) || 1
  const sx = x.w / cw
  const sy = x.h / ch
  return {
    apply: (px, py, pw, ph) => parent.apply(x.x + (px - cx) * sx, x.y + (py - cy) * sy, pw * sx, ph * sy),
  }
}

/* ---------- Text ---------- */

function paragraphsText(container: Element): string[] {
  const out: string[] = []
  // DrawingML paragraphs (a:p) are the only elements with local name "p" in slide XML.
  for (const p of descendants(container, 'p')) {
    let line = ''
    for (const node of Array.from(p.getElementsByTagName('*'))) {
      if (node.localName === 't') line += node.textContent ?? ''
      else if (node.localName === 'br') line += '\n'
    }
    line = line.replace(/ /g, ' ').trimEnd()
    if (line.trim()) out.push(line)
  }
  return out
}

function placeholderType(sp: Element): string | null {
  const nv = kid(sp, 'nvSpPr') ?? kid(sp, 'nvPicPr') ?? kid(sp, 'nvGraphicFramePr')
  const ph = kid(kid(nv, 'nvPr'), 'ph')
  return ph ? (attr(ph, 'type') ?? 'body') : null
}

const NON_CONTENT_PH = new Set(['sldNum', 'dt', 'ftr', 'hdr', 'sldImg'])

/* ---------- Slides ---------- */

interface Collected {
  title: string[]
  body: string[]
  pics: { rid: string; box: [number, number, number, number] | null }[]
}

function walkTree(tree: Element, t: Transform, acc: Collected) {
  for (const el of Array.from(tree.children)) {
    switch (el.localName) {
      case 'grpSp':
        walkTree(el, groupTransform(el, t), acc)
        break
      case 'sp': {
        const ph = placeholderType(el)
        if (ph && NON_CONTENT_PH.has(ph)) break
        const txBody = kid(el, 'txBody')
        if (txBody) {
          const lines = paragraphsText(txBody)
          if (ph === 'title' || ph === 'ctrTitle') acc.title.push(...lines)
          else acc.body.push(...lines)
        }
        // Picture used as a shape fill.
        const blip = descendants(kid(el, 'spPr') ?? el, 'blip')[0]
        const rid = relAttr(blip, 'embed')
        if (rid) acc.pics.push({ rid, box: boxOf(kid(el, 'spPr'), t) })
        break
      }
      case 'pic': {
        const blip = descendants(kid(el, 'blipFill') ?? el, 'blip')[0]
        const rid = relAttr(blip, 'embed') ?? relAttr(blip, 'link')
        if (rid) acc.pics.push({ rid, box: boxOf(kid(el, 'spPr'), t) })
        break
      }
      case 'graphicFrame': {
        // Tables: one line per row, cells separated by " | ".
        for (const tr of descendants(el, 'tr')) {
          const cells = kids(tr, 'tc').map((tc) => paragraphsText(tc).join(' ').trim())
          if (cells.some(Boolean)) acc.body.push(cells.join(' | '))
        }
        break
      }
      case 'AlternateContent': {
        // Prefer the fallback branch, which uses standard elements.
        const branch = kid(el, 'Fallback') ?? kid(el, 'Choice')
        if (branch) walkTree(branch, t, acc)
        break
      }
    }
  }
}

function boxOf(spPr: Element | null, t: Transform): [number, number, number, number] | null {
  const x = readXfrm(spPr)
  if (!x || !x.w || !x.h) return null
  return t.apply(x.x, x.y, x.w, x.h)
}

async function readNotes(zip: JSZip, part: string): Promise<string> {
  const file = zip.file(part)
  if (!file) return ''
  const doc = parseXml(await file.async('string'), part)
  const lines: string[] = []
  for (const sp of descendants(doc, 'sp')) {
    const ph = placeholderType(sp)
    if (ph && ph !== 'body') continue
    const txBody = kid(sp, 'txBody')
    if (txBody) lines.push(...paragraphsText(txBody))
  }
  return lines.join('\n').trim()
}

export async function parsePptx(input: Blob | ArrayBuffer | Uint8Array): Promise<ParsedPresentation> {
  const bytes = input instanceof Blob ? new Uint8Array(await input.arrayBuffer()) : input instanceof Uint8Array ? input : new Uint8Array(input)
  if (bytes.byteLength === 0) throw new PptxError('The file is empty.')
  if (bytes.byteLength > MAX_PPTX_BYTES) throw new PptxError('The file is larger than 200 MB.')
  const kind = sniffPackage(bytes.subarray(0, 8))
  if (kind === 'ole') {
    throw new PptxError('This is an older .ppt file or a password-protected presentation. Open it in PowerPoint, remove any password and save it as .pptx, then import that copy.')
  }
  if (kind !== 'zip') throw new PptxError("This isn't a PowerPoint (.pptx) file.")

  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(bytes)
  } catch {
    throw new PptxError('The file is damaged and could not be opened.')
  }

  const presPart = 'ppt/presentation.xml'
  const presFile = zip.file(presPart)
  if (!presFile) throw new PptxError("This file doesn't contain a PowerPoint presentation.")
  const pres = parseXml(await presFile.async('string'), presPart)

  const sz = descendants(pres, 'sldSz')[0]
  const slideW = Number(attr(sz, 'cx') ?? 12192000)
  const slideH = Number(attr(sz, 'cy') ?? 6858000)
  const presRels = await readRels(zip, presPart)

  const slideParts = descendants(pres, 'sldId')
    .map((s) => presRels.get(relAttr(s, 'id') ?? ''))
    .filter((r): r is Rel => !!r && !r.external && r.type.endsWith('/slide'))
    .map((r) => r.target)

  if (!slideParts.length) throw new PptxError('The presentation has no slides.')

  const warnings: string[] = []
  const slides: ParsedSlide[] = []
  const mediaCache = new Map<string, Uint8Array | null>()

  for (const [i, part] of slideParts.entries()) {
    const number = i + 1
    const file = zip.file(part)
    if (!file) {
      warnings.push(`Slide ${number} is missing from the file and was skipped.`)
      continue
    }
    try {
      const doc = parseXml(await file.async('string'), part)
      const root = doc.documentElement
      const hidden = attr(root, 'show') === '0'
      const tree = descendants(doc, 'spTree')[0]
      const acc: Collected = { title: [], body: [], pics: [] }
      if (tree) walkTree(tree, IDENTITY, acc)

      const rels = await readRels(zip, part)
      const notesRel = [...rels.values()].find((r) => r.type.endsWith('/notesSlide') && !r.external)
      const notes = notesRel ? await readNotes(zip, notesRel.target).catch(() => '') : ''

      const images: ParsedImage[] = []
      const seen = new Set<string>()
      for (const pic of acc.pics) {
        const rel = rels.get(pic.rid)
        if (!rel || !rel.type.endsWith('/image')) continue
        if (rel.external) {
          warnings.push(`Slide ${number}: a linked (not embedded) image was skipped.`)
          continue
        }
        if (seen.has(rel.target)) continue
        seen.add(rel.target)
        const name = rel.target.split('/').pop() ?? rel.target
        const ext = name.split('.').pop()?.toLowerCase() ?? ''
        const mime = IMAGE_MIME[ext]
        if (!mime) {
          warnings.push(`Slide ${number}: ${name} is an unsupported image format and was skipped.`)
          continue
        }
        let data = mediaCache.get(rel.target)
        if (data === undefined) {
          const f = zip.file(rel.target)
          data = f ? await f.async('uint8array').catch(() => null) : null
          mediaCache.set(rel.target, data)
        }
        if (!data) {
          warnings.push(`Slide ${number}: ${name} is missing or damaged and was skipped.`)
          continue
        }
        if (data.byteLength > MAX_IMAGE_BYTES) {
          warnings.push(`Slide ${number}: ${name} is larger than 50 MB and was skipped.`)
          continue
        }
        const box = pic.box
          ? {
              x: clamp(pic.box[0] / slideW),
              y: clamp(pic.box[1] / slideH),
              w: clamp(pic.box[2] / slideW),
              h: clamp(pic.box[3] / slideH),
            }
          : null
        images.push({ name, path: rel.target, mime, data, box })
      }

      slides.push({
        number,
        hidden,
        title: acc.title.join(' ').trim(),
        body: acc.body.join('\n').trim(),
        notes,
        images,
      })
    } catch (e) {
      warnings.push(`Slide ${number} could not be read${e instanceof PptxError ? `: ${e.message}` : ''} and was skipped.`)
    }
  }

  if (!slides.length) throw new PptxError('None of the slides could be read. The file may be damaged.')
  return { aspect: slideW / slideH || 16 / 9, slides, warnings }
}

const clamp = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0))
