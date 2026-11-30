import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createTrackedFetch } from '@/lib/syncStatus'

/**
 * Single Supabase client shared by web, Windows (Tauri) and Android (Tauri).
 *
 * Only the public URL and the publishable/anon key are ever read here. The
 * service-role key must never be placed in a VITE_* variable: anything with
 * that prefix is compiled into the frontend bundle and the desktop/mobile
 * binaries.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isSupabaseConfigured = Boolean(url && anonKey && !url.includes('your-project-ref'))

if (anonKey && /service_role/i.test(safeDecodeJwtRole(anonKey))) {
  // Fail loudly rather than ship an all-powerful key to clients.
  throw new Error('VITE_SUPABASE_ANON_KEY contains a service-role key. Use the anon/publishable key only.')
}

export const STORAGE_BUCKETS = {
  tradeScreenshots: 'trade-screenshots',
  strategyImages: 'strategy-images',
  imports: 'imports',
  backups: 'backups',
} as const

let client: SupabaseClient | null = null

export function getSupabase(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Copy .env.example to .env.local and set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
  }
  if (!client) {
    client = createClient(url!, anonKey!, {
      auth: {
        // PKCE works for web and for the deep-link callbacks used by Tauri builds.
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'tj.auth',
      },
      // Sync status indicator + automatic retry of reads after a dropped connection.
      global: { fetch: createTrackedFetch() },
    })
  }
  return client
}

function safeDecodeJwtRole(token: string): string {
  try {
    const part = token.split('.')[1]
    if (!part) return ''
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')))
    return String(json.role ?? '')
  } catch {
    return token.startsWith('sb_secret_') ? 'service_role' : ''
  }
}
