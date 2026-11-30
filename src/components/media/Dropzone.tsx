import { useRef, useState, type ReactNode } from 'react'
import { Camera, UploadCloud } from 'lucide-react'
import { cx } from '@/components/ui'

/**
 * Click-or-drop file picker. Validation is left to the caller.
 * With `camera`, phones and tablets also get a "Take photo" button that opens the camera
 * (the operating system asks for camera permission only when it is used).
 */
export function Dropzone({
  accept,
  multiple = true,
  disabled,
  onFiles,
  title,
  hint,
  compact,
  camera,
}: {
  accept: string
  multiple?: boolean
  disabled?: boolean
  onFiles(files: File[]): void
  title: ReactNode
  hint?: ReactNode
  compact?: boolean
  camera?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const cam = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [touch] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches)
  const zone = (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      onClick={() => !disabled && input.current?.click()}
      onKeyDown={(e) => {
        if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          input.current?.click()
        }
      }}
      onDragOver={(e) => {
        if (disabled || !e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        if (disabled) return
        const files = [...e.dataTransfer.files]
        if (files.length) onFiles(multiple ? files : files.slice(0, 1))
      }}
      className={cx(
        'flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed text-center transition-colors focus:outline-none focus-visible:border-accent',
        compact ? 'gap-1 px-4 py-4' : 'gap-2 px-6 py-8',
        over ? 'border-accent bg-accent/10' : 'border-line-strong bg-surface hover:border-accent/50',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      <UploadCloud className={cx('text-accent', compact ? 'size-5' : 'size-7')} />
      <p className="text-sm font-medium text-fg">{title}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) onFiles(files)
        }}
      />
    </div>
  )
  if (!camera || !touch) return zone
  return (
    <div className="space-y-2">
      {zone}
      <button
        type="button"
        disabled={disabled}
        onClick={() => cam.current?.click()}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border border-line bg-surface py-2.5 text-sm text-fg disabled:opacity-50"
      >
        <Camera className="size-4 text-accent" /> Take photo
      </button>
      <input
        ref={cam}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) onFiles(files)
        }}
      />
    </div>
  )
}
