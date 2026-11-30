/** Brand assets (PNG, transparent background) served from public/brand. */
export const BRAND = {
  full: '/brand/logo-full.png',
  fullOnWhite: '/brand/logo-on-white.png',
  mark: '/brand/logo-mark.png',
}

/**
 * The 20 Point Fund Managers mark. The logo's greys need a light background, so on the
 * dark theme it sits on a light tile.
 */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.06)]">
        <img src={BRAND.mark} alt="" className="size-7 object-contain" />
      </span>
      {!compact && (
        <span className="text-[15px] font-semibold tracking-tight text-fg">
          20 <span className="text-accent">Point</span>
        </span>
      )}
    </span>
  )
}

/** Full logo with wordmark, on a light card (sign-in pages). */
export function BrandLogo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex rounded-2xl bg-white px-5 py-4 shadow-[0_0_0_1px_rgb(0_0_0/0.06)] ${className}`}>
      <img src={BRAND.full} alt="20 Point Fund Managers" className="h-24 w-auto object-contain" />
    </span>
  )
}
