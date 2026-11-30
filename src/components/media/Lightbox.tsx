import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCcw, X } from 'lucide-react'

export interface LightboxItem {
  url?: string
  caption?: string | null
  label?: string
}

/**
 * Full-screen gallery: arrow keys / buttons to move, +/− / wheel / double-click to zoom,
 * drag to pan when zoomed, Escape to close.
 */
export function Lightbox({ items, index, onIndex, onClose }: { items: LightboxItem[]; index: number; onIndex(i: number): void; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  const item = items[index]

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])

  const go = (delta: number) => {
    if (items.length < 2) return
    setZoom(1)
    setPan({ x: 0, y: 0 })
    onIndex((index + delta + items.length) % items.length)
  }
  const zoomBy = (f: number) => {
    setZoom((z) => {
      const next = Math.min(6, Math.max(1, Math.round(z * f * 100) / 100))
      if (next === 1) setPan({ x: 0, y: 0 })
      return next
    })
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') go(1)
    else if (e.key === 'ArrowLeft') go(-1)
    else if (e.key === '+' || e.key === '=') zoomBy(1.25)
    else if (e.key === '-') zoomBy(0.8)
    else if (e.key === '0') {
      setZoom(1)
      setPan({ x: 0, y: 0 })
    }
  }

  const onPointerDown = (e: ReactPointerEvent) => {
    if (zoom === 1) return
    ;(e.target as Element).setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }
  }
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current
    if (d) setPan({ x: d.px + (e.clientX - d.x) / zoom, y: d.py + (e.clientY - d.y) / zoom })
  }

  const btn = 'grid size-10 place-items-center rounded-full bg-white/10 text-white backdrop-blur hover:bg-white/20 disabled:opacity-30'

  return (
    <dialog
      ref={ref}
      aria-label="Screenshot viewer"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onKeyDown={onKey}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-black/92 p-0 text-white backdrop:bg-black/80"
    >
      <div className="flex h-full flex-col">
        <div className="safe-top flex items-center justify-between gap-3 px-4 py-3">
          <p className="min-w-0 truncate text-sm text-white/80">
            {items.length > 1 && <span className="mr-2 tabular text-white/50">{index + 1} / {items.length}</span>}
            {item?.label}
          </p>
          <div className="flex items-center gap-2">
            <button className={btn} onClick={() => zoomBy(0.8)} disabled={zoom <= 1} aria-label="Zoom out">
              <Minus className="size-4" />
            </button>
            <span className="w-12 text-center text-xs tabular text-white/70">{Math.round(zoom * 100)}%</span>
            <button className={btn} onClick={() => zoomBy(1.25)} disabled={zoom >= 6} aria-label="Zoom in">
              <Plus className="size-4" />
            </button>
            <button
              className={btn}
              onClick={() => {
                setZoom(1)
                setPan({ x: 0, y: 0 })
              }}
              disabled={zoom === 1}
              aria-label="Reset zoom"
            >
              <RotateCcw className="size-4" />
            </button>
            <button className={btn} onClick={onClose} aria-label="Close viewer" autoFocus>
              <X className="size-4" />
            </button>
          </div>
        </div>

        <div
          className="relative min-h-0 flex-1 touch-none overflow-hidden"
          onWheel={(e) => zoomBy(e.deltaY < 0 ? 1.15 : 0.87)}
          onDoubleClick={() => (zoom > 1 ? (setZoom(1), setPan({ x: 0, y: 0 })) : setZoom(2.5))}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => (drag.current = null)}
          style={{ cursor: zoom > 1 ? 'grab' : 'zoom-in' }}
        >
          {item?.url ? (
            <img
              src={item.url}
              alt={item.caption || item.label || 'Screenshot'}
              draggable={false}
              className="absolute inset-0 m-auto max-h-full max-w-full select-none object-contain transition-transform duration-100"
              style={{ transform: `scale(${zoom}) translate(${pan.x}px, ${pan.y}px)` }}
            />
          ) : (
            <p className="grid h-full place-items-center text-sm text-white/60">This image could not be loaded.</p>
          )}
          {items.length > 1 && (
            <>
              <button className={`${btn} absolute top-1/2 left-3 -translate-y-1/2`} onClick={() => go(-1)} aria-label="Previous screenshot">
                <ChevronLeft className="size-5" />
              </button>
              <button className={`${btn} absolute top-1/2 right-3 -translate-y-1/2`} onClick={() => go(1)} aria-label="Next screenshot">
                <ChevronRight className="size-5" />
              </button>
            </>
          )}
        </div>
        {item?.caption && <p className="safe-bottom px-4 py-3 text-center text-sm text-white/80">{item.caption}</p>}
      </div>
    </dialog>
  )
}
