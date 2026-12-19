import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AlertTriangle, Box, Eye, EyeOff, Loader2 } from 'lucide-react'

import { APP_NAME, APP_TAGLINE } from '@/config/constants'
import { Button, Card, Input } from '@/components/common'
import { isSupabaseConfigured } from '@/lib/supabase'
import { signIn } from '@/services/sessionService'
import { useSession } from '@/hooks/useSession'


//  Sign in.
//
//  One form, one credential pair, no self-service sign-up. That absence is the design:
//  a workspace is entered by invitation, because the row that grants access is written by
//  somebody else in `business_members`. Letting anyone create an account here would hand
//  out identities that reach nothing, which is a confusing success rather than an honest
//  refusal — and the roster page is where an address actually gets added.
//
export default function LoginPage() {
  const session = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [reveal, setReveal] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState(null)

  const intended = location.state?.from ?? '/'

  // Already in: no reason to stand on the sign-in screen.
  if (session.status === 'active' || session.status === 'resolving' || session.status === 'demo') {
    return <Navigate to={intended} replace />
  }

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setFailure(null)
    const result = await signIn(email, password)
    setBusy(false)
    if (!result.ok) {
      setFailure(result.message)
      return
    }
    // Where the tenant read lands is decided by ProtectedRoute, not here. A person whose
    // account works but whose roster row is missing or suspended needs to be told that
    // specifically, and the refusal screen they will reach says exactly which rule stopped
    // them. Sending them to the dashboard would show a spinner instead of an answer.
    navigate(intended, { replace: true })
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-base px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-7 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Box className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-lg font-bold tracking-[0.18em] text-ink">{APP_NAME}</p>
            <p className="truncate text-xs text-mute">{APP_TAGLINE}</p>
          </div>
        </div>

        <Card className="p-6 sm:p-7">
          <h1 className="text-base font-semibold text-ink">Sign in to your workspace</h1>
          <p className="mt-1.5 text-sm leading-6 text-mute">
            Access comes from a membership row on a workspace, not from the account itself. If
            nobody has added this address yet, signing in will not invent one.
          </p>

          <form className="mt-6 space-y-4" onSubmit={submit}>
            <Input
              label="Email address"
              name="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={busy}
            />

            <div className="relative">
              <Input
                label="Password"
                name="password"
                type={reveal ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={busy}
              />
              <button
                type="button"
                onClick={() => setReveal((value) => !value)}
                aria-label={reveal ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-[30px] text-mute transition-colors hover:text-ink"
              >
                {reveal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {failure && (
              <p className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/8 px-3 py-2.5 text-xs leading-5 text-danger">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{failure}</span>
              </p>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          <div className="mt-5 border-t border-edge pt-4">
            <p className="text-xs leading-5 text-mute/80">
              Forgot it? Password resets are not wired to an email sender in this build. A project
              owner sets one under <span className="text-ink">Authentication → Users</span> in the
              Supabase dashboard.
            </p>
          </div>
        </Card>

        {!isSupabaseConfigured && (
          <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-warning">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              No Supabase project is attached to this build, so there is nothing to sign in to.
              Copy <span className="text-ink">.env.example</span> to{' '}
              <span className="text-ink">.env</span> and set both variables, then restart the dev
              server. The app runs on demo data until then.
            </span>
          </p>
        )}

        <p className="mt-5 text-center text-xs leading-5 text-mute">
          Signing in asks who you are. It does not decide what you may reach — the membership row
          on a workspace does that, and the database enforces it on every request.
        </p>
      </div>
    </div>
  )
}
