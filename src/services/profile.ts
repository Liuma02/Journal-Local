import { getSupabase } from '@/lib/supabase/client'
import type { Profile } from '@/types/domain'

export type ProfileUpdate = Partial<
  Pick<Profile, 'display_name' | 'base_currency' | 'timezone' | 'starting_balance' | 'theme' | 'accent_color'>
>

const COLUMNS = 'id, display_name, base_currency, timezone, starting_balance, theme, accent_color, created_at, updated_at'

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await getSupabase().from('profiles').select(COLUMNS).eq('id', userId).maybeSingle()
  if (error) throw error
  return data ? normalise(data) : null
}

export async function updateProfile(userId: string, patch: ProfileUpdate): Promise<Profile> {
  const { data, error } = await getSupabase().from('profiles').update(patch).eq('id', userId).select(COLUMNS).single()
  if (error) throw error
  return normalise(data)
}

function normalise(row: Record<string, unknown>): Profile {
  return {
    ...(row as unknown as Profile),
    // numeric columns arrive as strings from PostgREST
    starting_balance: row.starting_balance == null ? null : Number(row.starting_balance),
  }
}
