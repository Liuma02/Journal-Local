import { useCallback, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Bell, ChevronDown, LogOut, Settings, UserRound } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { useDismiss } from '@/hooks/useDismiss'
import { cx } from '@/components/ui'
import { Logo } from './Logo'
import { PRIMARY_NAV, SECONDARY_NAV } from './navItems'
import { NotificationsPanel, SyncIndicator } from './StatusWidgets'

const linkBase =
  'relative flex h-9 items-center gap-2 rounded-full px-3 text-[13px] font-medium transition-colors duration-200 whitespace-nowrap'

function navClass({ isActive }: { isActive: boolean }) {
  return cx(linkBase, isActive ? 'bg-accent/14 text-accent' : 'text-muted hover:bg-surface-strong hover:text-fg')
}

export function TopNav() {
  const { user, profile, signOut } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState<null | 'more' | 'bell' | 'profile'>(null)
  const close = useCallback(() => setOpen(null), [])
  const moreRef = useRef<HTMLDivElement>(null)
  const bellRef = useRef<HTMLDivElement>(null)
  const profileRef = useRef<HTMLDivElement>(null)
  useDismiss(moreRef, open === 'more', close)
  useDismiss(bellRef, open === 'bell', close)
  useDismiss(profileRef, open === 'profile', close)

  const secondaryActive = SECONDARY_NAV.some((i) => location.pathname.startsWith(i.to))
  const name = profile?.display_name || user?.email?.split('@')[0] || 'Trader'
  const initials = name.slice(0, 2).toUpperCase()

  async function handleSignOut() {
    close()
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Sign out failed')
    }
  }

  return (
    <header className="no-print safe-top sticky top-0 z-50 px-3 pt-3 md:px-5">
      <nav aria-label="Main" className="glass-strong mx-auto flex h-14 max-w-7xl items-center gap-2 rounded-full pr-2 pl-4">
        <Link to="/" className="mr-2 shrink-0 rounded-full" aria-label="20 Point home">
          <Logo />
        </Link>

        {/* Desktop / tablet links. Phones use MobileNav at the bottom. */}
        <div className="hidden min-w-0 flex-1 items-center justify-center gap-0.5 md:flex">
          {PRIMARY_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={navClass} title={label}>
              <Icon className="size-4 shrink-0" />
              <span className="hidden xl:inline">{label}</span>
            </NavLink>
          ))}
          <div ref={moreRef} className="relative">
            <button
              type="button"
              aria-expanded={open === 'more'}
              aria-haspopup="menu"
              onClick={() => setOpen(open === 'more' ? null : 'more')}
              className={cx(linkBase, secondaryActive ? 'bg-accent/14 text-accent' : 'text-muted hover:bg-surface-strong hover:text-fg')}
            >
              More <ChevronDown className={cx('size-3.5 transition-transform', open === 'more' && 'rotate-180')} />
            </button>
            {open === 'more' && (
              <div role="menu" className="glass-strong absolute top-11 right-0 w-56 rounded-2xl p-1.5">
                {SECONDARY_NAV.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    role="menuitem"
                    onClick={close}
                    className={({ isActive }) =>
                      cx('flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm', isActive ? 'bg-accent/14 text-accent' : 'text-muted hover:bg-surface-strong hover:text-fg')
                    }
                  >
                    <Icon className="size-4" /> {label}
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="ml-auto flex items-center gap-1 md:ml-0">
          <SyncIndicator />
          <div ref={bellRef} className="relative">
            <button
              type="button"
              aria-label="Notifications"
              aria-expanded={open === 'bell'}
              onClick={() => setOpen(open === 'bell' ? null : 'bell')}
              className="grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-surface-strong hover:text-fg"
            >
              <Bell className="size-4" />
            </button>
            {open === 'bell' && <NotificationsPanel />}
          </div>

          <Link
            to="/settings"
            aria-label="Settings"
            className="hidden size-9 place-items-center rounded-full text-muted transition-colors hover:bg-surface-strong hover:text-fg sm:grid"
          >
            <Settings className="size-4" />
          </Link>

          <div ref={profileRef} className="relative">
            <button
              type="button"
              aria-label="Account menu"
              aria-expanded={open === 'profile'}
              onClick={() => setOpen(open === 'profile' ? null : 'profile')}
              className="grid size-9 place-items-center rounded-full border border-accent/30 bg-accent/14 text-xs font-semibold text-accent transition hover:brightness-110"
            >
              {initials}
            </button>
            {open === 'profile' && (
              <div role="menu" className="glass-strong absolute top-11 right-0 w-64 rounded-2xl p-1.5">
                <div className="px-3 py-2.5">
                  <p className="truncate text-sm font-medium text-fg">{name}</p>
                  <p className="truncate text-xs text-muted">{user?.email}</p>
                </div>
                <div className="my-1 h-px bg-line" />
                <Link to="/settings#profile" role="menuitem" onClick={close} className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-muted hover:bg-surface-strong hover:text-fg">
                  <UserRound className="size-4" /> Profile
                </Link>
                <Link to="/settings" role="menuitem" onClick={close} className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-muted hover:bg-surface-strong hover:text-fg">
                  <Settings className="size-4" /> Settings
                </Link>
                <button type="button" role="menuitem" onClick={handleSignOut} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-negative hover:bg-negative/10">
                  <LogOut className="size-4" /> Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </nav>
    </header>
  )
}
