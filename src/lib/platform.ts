/**
 * Platform detection shared by every build target.
 *
 * Feature code asks "which platform am I on?" through this module instead of
 * sniffing globals itself. Native file saving lives in src/lib/files.ts.
 */
export type Platform = 'web' | 'windows' | 'android' | 'tauri-other'

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export function getPlatform(): Platform {
  if (!isTauri()) return 'web'
  const ua = navigator.userAgent.toLowerCase()
  if (ua.includes('android')) return 'android'
  if (ua.includes('windows')) return 'windows'
  return 'tauri-other'
}

export const platformLabel: Record<Platform, string> = {
  web: 'Web',
  windows: 'Windows desktop',
  android: 'Android',
  'tauri-other': 'Desktop',
}

/** Where Supabase auth emails (password reset, confirmation) should send the user back to. */
export function authRedirectUrl(path: string): string {
  // Web uses the current origin. Native builds send auth emails to the configured
  // public web URL (native deep links for these emails are not set up).
  if (!isTauri()) return `${window.location.origin}${path}`
  const site = import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined
  return site ? `${site.replace(/\/$/, '')}${path}` : `${window.location.origin}${path}`
}
