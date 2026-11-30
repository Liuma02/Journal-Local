import { useEffect, useState, type FormEvent } from 'react'
import { Check, KeyRound, LogOut, Monitor, Moon, Palette, Sun, UserRound, Smartphone } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/layout/AppShell'
import { Button, CardHeader, cx, Field, GlassCard, Input, Select, friendlyError } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { ACCENT_PRESETS, isHex, useTheme } from '@/contexts/ThemeContext'
import { useToast } from '@/contexts/ToastContext'
import { getPlatform, platformLabel } from '@/lib/platform'
import type { ThemeMode } from '@/types/domain'

const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'CAD', 'NZD', 'ZAR', 'SGD', 'HKD']

function timezones(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone')
  } catch {
    return [Intl.DateTimeFormat().resolvedOptions().timeZone]
  }
}

export function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your profile, appearance and account." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ProfileCard />
        <AppearanceCard />
        <SecurityCard />
        <AccountCard />
      </div>
    </>
  )
}

function ProfileCard() {
  const { profile, updateProfile } = useAuth()
  const toast = useToast()
  const [form, setForm] = useState({ display_name: '', base_currency: 'USD', timezone: 'UTC', starting_balance: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!profile) return
    setForm({
      display_name: profile.display_name ?? '',
      base_currency: profile.base_currency,
      timezone: profile.timezone,
      starting_balance: profile.starting_balance == null ? '' : String(profile.starting_balance),
    })
  }, [profile])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const balance = form.starting_balance.trim() === '' ? null : Number(form.starting_balance)
    if (balance != null && (!Number.isFinite(balance) || balance < 0)) return setError('Starting balance must be a positive number.')
    if (form.display_name.length > 80) return setError('Display name is too long.')
    setBusy(true)
    setError(null)
    try {
      await updateProfile({
        display_name: form.display_name.trim() || null,
        base_currency: form.base_currency,
        timezone: form.timezone,
        starting_balance: balance,
      })
      toast.success('Profile saved.')
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  const zones = timezones()
  return (
    <GlassCard id="profile">
      <CardHeader icon={UserRound} title="Profile" subtitle="Synced to every device you sign in on" />
      <form onSubmit={submit} className="space-y-4 px-5 pb-5" noValidate>
        {!profile && <p className="text-xs text-warning">Profile not loaded yet. If this persists, check that the database migrations were applied.</p>}
        <Field label="Display name" htmlFor="display_name">
          <Input id="display_name" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} maxLength={80} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Account currency" htmlFor="currency">
            <Select id="currency" value={form.base_currency} onChange={(e) => setForm({ ...form, base_currency: e.target.value })}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Starting balance" htmlFor="balance" hint="Used for drawdown %.">
            <Input id="balance" inputMode="decimal" value={form.starting_balance} onChange={(e) => setForm({ ...form, starting_balance: e.target.value })} placeholder="e.g. 10000" />
          </Field>
        </div>
        <Field label="Timezone" htmlFor="tz">
          <Select id="tz" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}>
            {!zones.includes(form.timezone) && <option>{form.timezone}</option>}
            {zones.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </Select>
        </Field>
        {error && <p className="text-xs text-negative">{error}</p>}
        <Button type="submit" loading={busy} disabled={!profile}>
          Save profile
        </Button>
      </form>
    </GlassCard>
  )
}

function AppearanceCard() {
  const { theme, accent, setTheme, setAccent } = useTheme()
  const [custom, setCustom] = useState(accent)
  useEffect(() => setCustom(accent), [accent])
  const modes: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'system', label: 'System', icon: Monitor },
  ]
  return (
    <GlassCard>
      <CardHeader icon={Palette} title="Appearance" subtitle="Saved on this device and to your profile" />
      <div className="space-y-5 px-5 pb-5">
        <div>
          <p className="mb-2 text-xs font-medium text-muted">Theme</p>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
            {modes.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                role="radio"
                aria-checked={theme === id}
                onClick={() => setTheme(id)}
                className={cx('flex h-11 items-center justify-center gap-2 rounded-2xl border text-sm transition-colors', theme === id ? 'border-accent/40 bg-accent/14 text-accent' : 'border-line bg-surface text-muted hover:text-fg')}
              >
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-medium text-muted">Accent colour</p>
          <div className="flex flex-wrap items-center gap-2.5">
            {ACCENT_PRESETS.map((p) => (
              <button
                key={p.value}
                onClick={() => setAccent(p.value)}
                aria-label={p.name}
                title={p.name}
                className={cx('grid size-9 place-items-center rounded-full border-2 transition-transform hover:scale-105', accent.toLowerCase() === p.value ? 'border-fg/70' : 'border-transparent')}
                style={{ background: p.value }}
              >
                {accent.toLowerCase() === p.value && <Check className="size-4 text-black/70" />}
              </button>
            ))}
            <label className="ml-1 flex items-center gap-2 text-xs text-muted">
              <input type="color" value={custom} onChange={(e) => setCustom(e.target.value)} onBlur={() => isHex(custom) && setAccent(custom)} className="size-9 cursor-pointer rounded-full border border-line bg-transparent" aria-label="Custom accent colour" />
              Custom
            </label>
          </div>
        </div>
      </div>
    </GlassCard>
  )
}

function SecurityCard() {
  const { updatePassword } = useAuth()
  const toast = useToast()
  const [pw, setPw] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (pw.length < 8) return setError('Use at least 8 characters.')
    if (pw !== confirm) return setError('Passwords do not match.')
    setBusy(true)
    setError(null)
    try {
      await updatePassword(pw)
      setPw('')
      setConfirm('')
      toast.success('Password changed.')
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassCard>
      <CardHeader icon={KeyRound} title="Password" subtitle="Change the password you sign in with" />
      <form onSubmit={submit} className="space-y-4 px-5 pb-5" noValidate>
        <Field label="New password" htmlFor="new_pw">
          <Input id="new_pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </Field>
        <Field label="Confirm new password" htmlFor="confirm_pw">
          <Input id="confirm_pw" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        {error && <p className="text-xs text-negative">{error}</p>}
        <Button type="submit" variant="secondary" loading={busy}>
          Change password
        </Button>
      </form>
    </GlassCard>
  )
}

function AccountCard() {
  const { user, signOut } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const platform = getPlatform()
  return (
    <GlassCard>
      <CardHeader icon={Smartphone} title="Account & device" />
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 px-5 text-sm">
        <dt className="text-muted">Email</dt>
        <dd className="truncate text-fg">{user?.email}</dd>
        <dt className="text-muted">Member since</dt>
        <dd className="text-fg">{user?.created_at ? new Date(user.created_at).toLocaleDateString() : '—'}</dd>
        <dt className="text-muted">This device</dt>
        <dd className="text-fg">{platformLabel[platform]}</dd>
        <dt className="text-muted">App version</dt>
        <dd className="text-fg">{__APP_VERSION__}</dd>
      </dl>
      <div className="p-5">
        <Button
          variant="danger"
          icon={LogOut}
          onClick={async () => {
            try {
              await signOut()
              navigate('/login', { replace: true })
            } catch (e) {
              toast.error(friendlyError(e))
            }
          }}
        >
          Sign out
        </Button>
      </div>
    </GlassCard>
  )
}
