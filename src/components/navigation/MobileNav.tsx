import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { LayoutGrid, X } from 'lucide-react'
import { cx } from '@/components/ui'
import { ALL_NAV, MOBILE_PINNED } from './navItems'

/**
 * Phone / Android navigation: a floating glass bottom bar with the four most
 * used modules plus a "More" sheet that exposes every module. Hidden from md up,
 * where the top bar shows full navigation.
 */
export function MobileNav() {
  const [sheet, setSheet] = useState(false)
  const location = useLocation()
  useEffect(() => setSheet(false), [location.pathname])

  const pinned = ALL_NAV.filter((i) => MOBILE_PINNED.includes(i.to))
  const moreActive = !MOBILE_PINNED.some((p) => (p === '/' ? location.pathname === '/' : location.pathname.startsWith(p)))

  return (
    <div className="no-print md:hidden">
      {sheet && (
        <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" onClick={() => setSheet(false)} aria-hidden />
      )}
      {sheet && (
        <div role="dialog" aria-label="All modules" className="glass-strong safe-bottom fixed inset-x-3 bottom-24 z-50 rounded-3xl p-3">
          <div className="mb-2 flex items-center justify-between px-2">
            <p className="text-sm font-semibold text-fg">All modules</p>
            <button onClick={() => setSheet(false)} className="grid size-9 place-items-center rounded-full text-muted hover:text-fg" aria-label="Close">
              <X className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {ALL_NAV.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  cx(
                    'flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-center text-xs font-medium',
                    isActive ? 'border-accent/30 bg-accent/14 text-accent' : 'border-line bg-surface text-muted active:bg-surface-strong',
                  )
                }
              >
                <Icon className="size-5" />
                {label}
              </NavLink>
            ))}
          </div>
        </div>
      )}

      <nav aria-label="Primary mobile" className="fixed inset-x-3 bottom-3 z-50" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="glass-strong grid h-16 grid-cols-5 rounded-3xl px-1.5">
          {pinned.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cx('flex flex-col items-center justify-center gap-1 rounded-2xl text-[10.5px] font-medium transition-colors', isActive ? 'text-accent' : 'text-muted')
              }
            >
              {({ isActive }) => (
                <>
                  <span className={cx('grid h-7 w-12 place-items-center rounded-full transition-colors', isActive && 'bg-accent/14')}>
                    <Icon className="size-[18px]" />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setSheet((s) => !s)}
            aria-expanded={sheet}
            className={cx('flex flex-col items-center justify-center gap-1 text-[10.5px] font-medium', sheet || moreActive ? 'text-accent' : 'text-muted')}
          >
            <span className={cx('grid h-7 w-12 place-items-center rounded-full', (sheet || moreActive) && 'bg-accent/14')}>
              <LayoutGrid className="size-[18px]" />
            </span>
            More
          </button>
        </div>
      </nav>
    </div>
  )
}
