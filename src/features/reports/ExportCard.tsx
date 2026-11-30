import { useRef, useState } from 'react'
import { FileSpreadsheet, FileText, MonitorPlay, Printer, Share2 } from 'lucide-react'
import { Badge, Button, CardHeader, cx, friendlyError, GlassCard } from '@/components/ui'
import { useToast } from '@/contexts/ToastContext'
import { canShareFiles, saveFile, shareBlob } from '@/lib/files'
import { safeFileName } from './format'
import { imageToDataUrl } from './reportData'
import type { ReportDoc } from './reportTypes'

/** Print / PDF / PowerPoint / Excel / Share for any report document. */
export function ExportCard({ doc }: { doc: ReportDoc | null }) {
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const cache = useRef(new Map<string, Awaited<ReturnType<typeof imageToDataUrl>>>())
  const load = async (url: string) => {
    if (!cache.current.has(url)) cache.current.set(url, await imageToDataUrl(url))
    return cache.current.get(url) ?? null
  }
  const base = doc ? safeFileName(`20 Point ${doc.title} ${doc.periodLabel}`) : 'report'

  async function make(kind: 'pdf' | 'pptx' | 'xlsx'): Promise<{ blob: Blob; name: string }> {
    if (kind === 'pdf') return { blob: await (await import('./pdf')).renderPdf(doc!, load), name: `${base}.pdf` }
    if (kind === 'pptx') return { blob: await (await import('./pptx')).renderPptx(doc!, load), name: `${base}.pptx` }
    return { blob: await (await import('./xlsx')).renderXlsx(doc!), name: `${base}.xlsx` }
  }

  async function run(kind: 'pdf' | 'pptx' | 'xlsx', share = false) {
    if (!doc) return
    setBusy(kind + (share ? '-share' : ''))
    try {
      const { blob, name } = await make(kind)
      if (share && (await shareBlob(blob, name, doc.title))) return
      if (await saveFile(blob, name)) toast.success(`${name} saved.`)
    } catch (e) {
      toast.error(`Could not create the file: ${friendlyError(e)}`)
    } finally {
      setBusy(null)
    }
  }

  function print() {
    document.body.classList.add('printing-report')
    const done = () => {
      document.body.classList.remove('printing-report')
      window.removeEventListener('afterprint', done)
    }
    window.addEventListener('afterprint', done)
    window.print()
    // Some WebViews don't fire afterprint.
    setTimeout(done, 60_000)
  }

  const share = canShareFiles()
  return (
    <GlassCard>
      <CardHeader icon={FileText} title="Export" subtitle={doc ? `${doc.sections.length} section${doc.sections.length === 1 ? '' : 's'}` : 'Preparing…'} />
      <div className="grid grid-cols-2 gap-2 px-5 pb-5">
        <Button variant="secondary" icon={Printer} onClick={print} disabled={!doc}>
          Print
        </Button>
        <Button variant="secondary" icon={FileText} onClick={() => run('pdf')} loading={busy === 'pdf'} disabled={!doc || !!busy}>
          PDF
        </Button>
        <Button variant="secondary" icon={MonitorPlay} onClick={() => run('pptx')} loading={busy === 'pptx'} disabled={!doc || !!busy}>
          PowerPoint
        </Button>
        <Button variant="secondary" icon={FileSpreadsheet} onClick={() => run('xlsx')} loading={busy === 'xlsx'} disabled={!doc || !!busy}>
          Excel
        </Button>
        {share && (
          <Button className="col-span-2" variant="ghost" icon={Share2} onClick={() => run('pdf', true)} loading={busy === 'pdf-share'} disabled={!doc || !!busy}>
            Share PDF
          </Button>
        )}
      </div>
      <p className={cx('px-5 pb-4 text-[11px] text-subtle')}>
        PDF and PowerPoint embed screenshots when they're included. Excel contains the tables with totals as formulas. <Badge>A4</Badge>
      </p>
    </GlassCard>
  )
}
