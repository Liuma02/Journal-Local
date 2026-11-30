import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Lightbox } from '@/components/media/Lightbox'
import { cx } from '@/components/ui'
import { STAGE_LABELS } from '@/types/domain'
import { formatDateShort } from '@/utils/dates'
import type { GalleryItem } from '@/services/gallery'

/** Picture tiles that open full screen; each caption links to the picture's trade or import. */
export function GalleryGrid({ images, className }: { images: GalleryItem[]; className?: string }) {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <>
      <ul className={cx('grid gap-3', className)}>
        {images.map((img, i) => (
          <li key={img.id} className="min-w-0">
            <button type="button" onClick={() => setOpen(i)} aria-label={`View ${label(img)}`} className="block aspect-video w-full overflow-hidden rounded-2xl border border-line bg-surface">
              {img.url ? (
                <img src={img.url} alt={img.caption || label(img)} loading="lazy" className="size-full object-cover transition hover:scale-[1.03]" />
              ) : (
                <span className="grid size-full place-items-center text-xs text-muted">Unavailable</span>
              )}
            </button>
            <p className="mt-1.5 truncate px-1 text-xs text-muted">
              {img.source === 'import' ? (
                <>
                  <Link to={`/journal/import/${img.importId}`} className="font-medium text-fg hover:text-accent">
                    Slide {img.slideNumber}
                  </Link>
                  {img.caption && ` · ${img.caption}`}
                </>
              ) : (
                <>
                  {img.trade ? (
                    <Link to={`/journal/${img.trade.id}`} className="font-medium text-fg hover:text-accent">
                      {img.trade.pair}
                    </Link>
                  ) : (
                    'Trade'
                  )}
                  {img.trade && ` · ${formatDateShort(img.trade.trade_date)}`} · {STAGE_LABELS[img.stage]}
                </>
              )}
            </p>
          </li>
        ))}
      </ul>
      {open != null && images[open] && (
        <Lightbox items={images.map((i) => ({ url: i.url, caption: i.caption, label: label(i) }))} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      )}
    </>
  )
}

function label(i: GalleryItem): string {
  if (i.source === 'import') return `PowerPoint slide ${i.slideNumber}`
  return [i.trade?.pair, i.trade && formatDateShort(i.trade.trade_date), STAGE_LABELS[i.stage]].filter(Boolean).join(' · ')
}
