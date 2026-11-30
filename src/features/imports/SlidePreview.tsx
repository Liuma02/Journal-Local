import { useState } from 'react'
import { ImageOff } from 'lucide-react'
import { cx } from '@/components/ui'
import type { SlideWithUrls } from '@/services/imports'

/**
 * Approximate slide rendering: embedded images are placed where they sit on the slide
 * (from the slide XML), with the title on top. Shapes, themes and backgrounds are not drawn.
 */
export function SlidePreview({ slide, aspect = 16 / 9, onOpen, small, highlight }: { slide: SlideWithUrls; aspect?: number; onOpen?(i: number): void; small?: boolean; highlight?: Set<string> }) {
  const positioned = slide.images.every((i) => i.box && i.box.w > 0 && i.box.h > 0)
  return (
    <div className={cx('relative w-full overflow-hidden rounded-xl border border-line bg-[#0d1013]', small && 'rounded-lg')} style={{ aspectRatio: String(aspect) }}>
      {slide.title && !small && <p className="absolute inset-x-0 top-0 z-10 truncate bg-gradient-to-b from-black/70 to-transparent px-3 py-2 text-xs font-medium text-white/90">{slide.title}</p>}
      {slide.images.length === 0 ? (
        <div className="grid h-full place-items-center p-3 text-center">
          {small ? (
            <span className="text-[10px] text-white/40">Text only</span>
          ) : (
            <div className="flex flex-col items-center gap-2 text-white/50">
              <ImageOff className="size-6" />
              <p className="line-clamp-4 max-w-md text-xs whitespace-pre-wrap">{slide.body_text || 'This slide has no images or text.'}</p>
            </div>
          )}
        </div>
      ) : positioned ? (
        slide.images.map((img, i) => (
          <SlideImage
            key={img.storage_path}
            url={img.url}
            name={img.name}
            dim={highlight ? !highlight.has(img.storage_path) : false}
            onClick={onOpen ? () => onOpen(i) : undefined}
            style={{ left: `${img.box!.x * 100}%`, top: `${img.box!.y * 100}%`, width: `${img.box!.w * 100}%`, height: `${img.box!.h * 100}%` }}
            className="absolute"
          />
        ))
      ) : (
        <div className={cx('grid h-full gap-1 p-1', slide.images.length > 1 && 'grid-cols-2')}>
          {slide.images.map((img, i) => (
            <SlideImage key={img.storage_path} url={img.url} name={img.name} dim={highlight ? !highlight.has(img.storage_path) : false} onClick={onOpen ? () => onOpen(i) : undefined} className="relative min-h-0" />
          ))}
        </div>
      )}
    </div>
  )
}

function SlideImage({ url, name, onClick, style, className, dim }: { url?: string; name: string; onClick?(): void; style?: React.CSSProperties; className?: string; dim?: boolean }) {
  // EMF/WMF/TIFF can't be drawn by browsers; show the file name instead of a broken image.
  const [failed, setFailed] = useState(false)
  const content =
    url && !failed ? (
      <img src={url} alt={name} loading="lazy" onError={() => setFailed(true)} className="size-full object-contain" />
    ) : (
      <span className="grid size-full place-items-center bg-white/5 p-1 text-center text-[10px] text-white/40">{name} (no preview)</span>
    )
  return onClick ? (
    <button type="button" onClick={onClick} style={style} aria-label={`Open ${name}`} className={cx(className, 'transition-opacity hover:ring-2 hover:ring-accent', dim && 'opacity-30')}>
      {content}
    </button>
  ) : (
    <div style={style} className={cx(className, dim && 'opacity-30')}>
      {content}
    </div>
  )
}
