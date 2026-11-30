import {
  BookOpen,
  CalendarDays,
  FileText,
  Flag,
  Images,
  LayoutDashboard,
  Library,
  Settings,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

export const PRIMARY_NAV: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/journal', label: 'Journal', icon: BookOpen },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/goals', label: 'Goals', icon: Flag },
  { to: '/screenshots', label: 'Screenshots', icon: Images },
  { to: '/reports', label: 'Reports', icon: FileText },
]

export const SECONDARY_NAV: NavItem[] = [
  { to: '/strategies', label: 'Strategy Library', icon: Library },
  { to: '/mistakes', label: 'Mistake Tracker', icon: ShieldAlert },
  { to: '/settings', label: 'Settings', icon: Settings },
]

/** Items pinned to the Android/phone bottom bar; everything else lives in "More". */
export const MOBILE_PINNED = ['/', '/journal', '/calendar', '/screenshots']

export const ALL_NAV = [...PRIMARY_NAV, ...SECONDARY_NAV]
