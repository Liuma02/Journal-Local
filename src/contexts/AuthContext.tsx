import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client'
import { authRedirectUrl } from '@/lib/platform'
import { fetchProfile, updateProfile as updateProfileRow, type ProfileUpdate } from '@/services/profile'
import type { Profile } from '@/types/domain'

interface AuthState {
  configured: boolean
  loading: boolean
  session: Session | null
  user: User | null
  profile: Profile | null
  /** True after the user lands from a password-recovery email link. */
  recovering: boolean
  signIn(email: string, password: string): Promise<void>
  signUp(email: string, password: string, displayName: string): Promise<{ needsConfirmation: boolean }>
  signOut(): Promise<void>
  requestPasswordReset(email: string): Promise<void>
  updatePassword(password: string): Promise<void>
  updateProfile(patch: ProfileUpdate): Promise<Profile>
  refreshProfile(): Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(isSupabaseConfigured)
  const [recovering, setRecovering] = useState(false)

  useEffect(() => {
    if (!isSupabaseConfigured) return
    const supabase = getSupabase()
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next)
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      if (event === 'SIGNED_OUT') {
        setProfile(null)
        setRecovering(false)
      }
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const userId = session?.user.id
  const refreshProfile = useCallback(async () => {
    if (!userId) return
    setProfile(await fetchProfile(userId))
  }, [userId])

  useEffect(() => {
    if (!userId) return
    // Do not block rendering on the profile; components handle a null profile.
    refreshProfile().catch((e) => console.error('Failed to load profile', e))
  }, [userId, refreshProfile])

  const value = useMemo<AuthState>(
    () => ({
      configured: isSupabaseConfigured,
      loading,
      session,
      user: session?.user ?? null,
      profile,
      recovering,
      async signIn(email, password) {
        const { error } = await getSupabase().auth.signInWithPassword({ email, password })
        if (error) throw error
      },
      async signUp(email, password, displayName) {
        const { data, error } = await getSupabase().auth.signUp({
          email,
          password,
          options: { data: { display_name: displayName }, emailRedirectTo: authRedirectUrl('/') },
        })
        if (error) throw error
        return { needsConfirmation: !data.session }
      },
      async signOut() {
        const { error } = await getSupabase().auth.signOut()
        if (error) throw error
      },
      async requestPasswordReset(email) {
        const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
          redirectTo: authRedirectUrl('/reset-password'),
        })
        if (error) throw error
      },
      async updatePassword(password) {
        const { error } = await getSupabase().auth.updateUser({ password })
        if (error) throw error
        setRecovering(false)
      },
      async updateProfile(patch) {
        if (!userId) throw new Error('Not signed in')
        const next = await updateProfileRow(userId, patch)
        setProfile(next)
        return next
      },
      refreshProfile,
    }),
    [loading, session, profile, recovering, userId, refreshProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
