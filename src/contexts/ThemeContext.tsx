import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { ThemeMode } from '@/types/domain'
import { useAuth } from './AuthContext'

export const DEFAULT_ACCENT = '#3fb68b'
export const ACCENT_PRESETS = [
  { name: 'Emerald', value: '#3fb68b' },
  { name: 'Teal', value: '#3aa6a6' },
  { name: 'Sage', value: '#7fa77a' },
  { name: 'Steel', value: '#6f93b8' },
  { name: 'Violet', value: '#8f84c9' },
  { name: 'Amber', value: '#c9a25a' },
]

const STORAGE_KEY = 'tj.preferences'

interface Preferences {
  theme: ThemeMode
  accent: string
}

interface ThemeState extends Preferences {
  resolved: 'dark' | 'light'
  setTheme(mode: ThemeMode): void
  setAccent(hex: string): void
}

const ThemeContext = createContext<ThemeState | null>(null)

function readLocal(): Preferences {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return {
      theme: ['dark', 'light', 'system'].includes(p.theme) ? p.theme : 'dark',
      accent: isHex(p.accent) ? p.accent : DEFAULT_ACCENT,
    }
  } catch {
    return { theme: 'dark', accent: DEFAULT_ACCENT }
  }
}

export function isHex(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
}

const systemPrefersLight = () => window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false

/**
 * Theme preferences persist locally (instant on next launch, works signed out)
 * and in the user's profile row (follows the user across web, Windows and Android).
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { profile, updateProfile } = useAuth()
  const [prefs, setPrefs] = useState<Preferences>(readLocal)
  const [systemLight, setSystemLight] = useState(systemPrefersLight)

  // Adopt the profile's saved preferences when it loads on a new device.
  useEffect(() => {
    if (!profile) return
    setPrefs((cur) => {
      const next = { theme: profile.theme, accent: isHex(profile.accent_color) ? profile.accent_color : cur.accent }
      return next.theme === cur.theme && next.accent === cur.accent ? cur : next
    })
  }, [profile])

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: light)')
    if (!mq) return
    const on = () => setSystemLight(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  const resolved: 'dark' | 'light' = prefs.theme === 'system' ? (systemLight ? 'light' : 'dark') : prefs.theme

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = resolved
    root.style.setProperty('--tj-accent', prefs.accent)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#0a0c0e' : '#eef1f3')
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  }, [resolved, prefs])

  const persist = useCallback(
    (patch: Partial<Preferences>) => {
      setPrefs((cur) => ({ ...cur, ...patch }))
      if (profile) {
        updateProfile({
          ...(patch.theme ? { theme: patch.theme } : {}),
          ...(patch.accent ? { accent_color: patch.accent } : {}),
        }).catch((e) => console.error('Failed to save theme preference', e))
      }
    },
    [profile, updateProfile],
  )

  return (
    <ThemeContext.Provider
      value={{
        ...prefs,
        resolved,
        setTheme: (theme) => persist({ theme }),
        setAccent: (accent) => isHex(accent) && persist({ accent }),
      }}
    >
      {children}
    </ThemeContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider')
  return ctx
}
