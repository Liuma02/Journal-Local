import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { KeyRound, Mail, ServerCog } from 'lucide-react'
import { BrandLogo } from '@/components/navigation/Logo'
import { Button, Field, GlassCard, Input, friendlyError } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { FullScreenSpinner } from '@/components/layout/AppShell'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="safe-top grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <BrandLogo />
        </div>
        <GlassCard className="p-6 md:p-7">
          <h1 className="text-xl font-semibold tracking-tight text-fg">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </GlassCard>
        {footer && <div className="mt-5 text-center text-sm text-muted">{footer}</div>}
      </div>
    </div>
  )
}

function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-xl border border-negative/30 bg-negative/10 px-3 py-2 text-xs text-negative">
      {message}
    </p>
  )
}

/** Shown instead of the login form when VITE_SUPABASE_* variables are absent. */
export function SetupRequired() {
  return (
    <AuthLayout title="Connect your backend" subtitle="20 Point needs a Supabase project before you can sign in.">
      <div className="space-y-4 text-sm text-muted">
        <div className="flex gap-3">
          <ServerCog className="mt-0.5 size-4 shrink-0 text-accent" />
          <ol className="list-decimal space-y-1.5 pl-4">
            <li>Create a Supabase project.</li>
            <li>
              Apply the SQL in <code className="text-fg">supabase/migrations</code>.
            </li>
            <li>
              Copy <code className="text-fg">.env.example</code> to <code className="text-fg">.env.local</code> and set{' '}
              <code className="text-fg">VITE_SUPABASE_URL</code> and <code className="text-fg">VITE_SUPABASE_ANON_KEY</code>.
            </li>
            <li>Restart the dev server.</li>
          </ol>
        </div>
        <p className="text-xs text-subtle">Full instructions are in DATABASE_SETUP.md. No demo or sample data is shown in place of a real backend.</p>
      </div>
    </AuthLayout>
  )
}

function useGuestOnly() {
  const { configured, loading, session, recovering } = useAuth()
  if (!configured) return <SetupRequired />
  if (loading) return <FullScreenSpinner />
  if (session && !recovering) return <Navigate to="/" replace />
  return null
}

export function LoginPage() {
  const guard = useGuestOnly()
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (guard) return guard

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!EMAIL_RE.test(email)) return setError('Enter a valid email address.')
    if (!password) return setError('Enter your password.')
    setBusy(true)
    setError(null)
    try {
      await signIn(email.trim(), password)
      const from = (location.state as { from?: string } | null)?.from
      navigate(from && from !== '/login' ? from : '/', { replace: true })
    } catch (err) {
      setError(/invalid login/i.test(String((err as Error).message)) ? 'Email or password is incorrect.' : friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your trading journal."
      footer={
        <>
          New to 20 Point?{' '}
          <Link className="font-medium text-accent hover:underline" to="/register">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-xs text-muted hover:text-accent">
            Forgot password?
          </Link>
        </div>
        <FormError message={error} />
        <Button type="submit" className="w-full" size="lg" loading={busy}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
  )
}

export function RegisterPage() {
  const guard = useGuestOnly()
  const { signUp } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  if (guard) return guard

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Enter a display name.')
    if (!EMAIL_RE.test(email)) return setError('Enter a valid email address.')
    if (password.length < 8) return setError('Use at least 8 characters for your password.')
    if (password !== confirm) return setError('Passwords do not match.')
    setBusy(true)
    setError(null)
    try {
      const { needsConfirmation } = await signUp(email.trim(), password, name.trim())
      if (needsConfirmation) setSentTo(email.trim())
      else navigate('/', { replace: true })
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  if (sentTo) {
    return (
      <AuthLayout title="Check your email" footer={<Link className="text-accent hover:underline" to="/login">Back to sign in</Link>}>
        <div className="flex gap-3 text-sm text-muted">
          <Mail className="mt-0.5 size-4 shrink-0 text-accent" />
          <p>
            We sent a confirmation link to <span className="text-fg">{sentTo}</span>. Open it to activate your account, then sign in.
          </p>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Your journal syncs across web, Windows and Android."
      footer={
        <>
          Already have an account?{' '}
          <Link className="font-medium text-accent hover:underline" to="/login">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Display name" htmlFor="name">
          <Input id="name" autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 8 characters.">
          <Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirm password" htmlFor="confirm">
          <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <FormError message={error} />
        <Button type="submit" className="w-full" size="lg" loading={busy}>
          Create account
        </Button>
      </form>
    </AuthLayout>
  )
}

export function ForgotPasswordPage() {
  const guard = useGuestOnly()
  const { requestPasswordReset } = useAuth()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  if (guard) return guard

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!EMAIL_RE.test(email)) return setError('Enter a valid email address.')
    setBusy(true)
    setError(null)
    try {
      await requestPasswordReset(email.trim())
      setSent(true)
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Reset your password" subtitle="We'll email you a link to choose a new password." footer={<Link className="text-accent hover:underline" to="/login">Back to sign in</Link>}>
      {sent ? (
        <p className="text-sm text-muted">If an account exists for <span className="text-fg">{email}</span>, a reset link is on its way.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Email" htmlFor="email">
            <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <FormError message={error} />
          <Button type="submit" className="w-full" size="lg" loading={busy}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}

/** Landing page for the recovery link; Supabase signs the user in with a recovery session. */
export function ResetPasswordPage() {
  const { configured, loading, session, updatePassword } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!configured) return <SetupRequired />
  if (loading) return <FullScreenSpinner />
  if (!session) {
    return (
      <AuthLayout title="Link expired" footer={<Link className="text-accent hover:underline" to="/forgot-password">Request a new link</Link>}>
        <p className="text-sm text-muted">This password reset link is invalid or has expired.</p>
      </AuthLayout>
    )
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password.length < 8) return setError('Use at least 8 characters.')
    if (password !== confirm) return setError('Passwords do not match.')
    setBusy(true)
    setError(null)
    try {
      await updatePassword(password)
      toast.success('Password updated.')
      navigate('/', { replace: true })
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Choose a new password">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="New password" htmlFor="password">
          <Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirm password" htmlFor="confirm">
          <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <FormError message={error} />
        <Button type="submit" className="w-full" size="lg" loading={busy} icon={KeyRound}>
          Update password
        </Button>
      </form>
    </AuthLayout>
  )
}
