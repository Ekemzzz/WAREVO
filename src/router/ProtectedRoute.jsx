import { matchPath, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Compass, Loader2, ShieldOff, UserRoundX } from 'lucide-react'

import { Button } from '@/components/common'
import { navigation, openRoutes } from '@/config/navigation'
import { useActor } from '@/hooks/useActor'
import { useSession } from '@/hooks/useSession'
import { getAuthIdentity, getCurrentUser, signOut } from '@/services/sessionService'
import { ROLE_LIST, permissionLabel, rolePermissions } from '@/utils/team'

//  Which nav entry is answering this URL, so its declared requirement applies. 
function routeFor(pathname) {
  return navigation.find((item) => matchPath({ path: item.to, end: item.end ?? false }, pathname)) ?? null
}

function Blocked({ icon: Icon, title, leads, children }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-start justify-center gap-4 rounded-2xl border border-edge bg-card p-8">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-warning/12 text-warning">
        <Icon className="h-5 w-5" />
      </span>
      <div>
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
        <div className="mt-1.5 max-w-2xl space-y-2 text-sm leading-6 text-mute">{children}</div>
      </div>
      <div className="flex flex-wrap items-center gap-2">{leads}</div>
    </div>
  )
}

// The route seam.
 
//  Three questions, in the order a person needs them answered: is a business attached to
//   this session at all, does the workspace roster hold an active row for the address being
//   used, and does that row carry what this particular route asks for. A refusal is a screen
//  that says which rule stopped it and where to go — never a silent redirect, and never a
//   page of zeros that reads as "this business has nothing".
 
export default function ProtectedRoute({ children, require = null }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { businessId, actor, may } = useActor()
  const session = useSession()

  const entry = routeFor(location.pathname)
  const needed = require ?? entry?.requires ?? null
  const staysOpen = openRoutes.includes(location.pathname)
  const go = (to) => () => navigate(to)
  const businessName = getCurrentUser()?.business?.name ?? businessId

  if (session.status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }

  // The tenant read is a round trip. Showing a refusal during it would be wrong twice
  // over: nothing has been denied, and the roster screen would flash for every reload.
  if (session.status === 'resolving') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center gap-3 text-sm text-mute">
        <Loader2 className="h-4 w-4 animate-spin" />
        Checking this account against the workspace roster…
      </div>
    )
  }

  // Signed in, and the roster answered `invited`, `suspended`, `expired`, `revoked` or
  // nothing at all. Distinct from the no-business case below: here the credentials worked,
  // so the honest message names the membership rather than the session.
  if (session.status === 'refused') {
    return (
      <Blocked
        icon={UserRoundX}
        title="Your account is valid. This workspace has no active row for it."
        leads={
          <Button variant="secondary" size="sm" onClick={() => signOut()}>
            Sign in as somebody else
          </Button>
        }
      >
        <p>
          {session.error ??
            'No membership row on any workspace answers to the address in this session.'}{' '}
          Access is read from that row, so an account without one reaches no register, no
          figure and no write — which is the same answer the row level policies give to a
          request that never passed through this screen.
        </p>
        <p>
          Somebody holding the Owner or Administrator role adds the address from the team
          roster. Until then this is not a page that failed to load.
        </p>
      </Blocked>
    )
  }

  if (!businessId) {
    return (
      <Blocked
        icon={Compass}
        title="No workspace is attached to this session"
        leads={<Button size="sm" onClick={go('/settings')}>Check the session</Button>}
      >
        <p>
          Every register in Warevo is filed under a business, and this session does not name one.
          Nothing can be read or written until a workspace is attached, so no figure on any screen
          would mean anything.
        </p>
        <p>
          With Supabase connected, attaching happens by signing in: the membership row your account
          holds decides which business is yours. This session carries the workspace from
          <span className="text-ink"> src/data/mockData.js</span> instead, which means no project
          is attached to the build.
        </p>
      </Blocked>
    )
  }

  if (!actor && !staysOpen) {
    const email = getAuthIdentity()?.email ?? getCurrentUser()?.email ?? null
    return (
      <Blocked
        icon={UserRoundX}
        title="The roster has no active row for this address"
        leads={
          <>
            <Button size="sm" onClick={go('/team')}>Open the team roster</Button>
            <Button variant="secondary" size="sm" onClick={go('/settings')}>
              Account settings
            </Button>
          </>
        }
      >
        <p>
          {email ? (
            <>
              Access is read from a membership row matched on the address in use, and{' '}
              <span className="text-ink">{email}</span> holds no active row on{' '}
              <span className="text-ink">{businessName}</span>. An invitation that aged out and an
              account that was suspended both read exactly like this.
            </>
          ) : (
            <>
              No address is attached to this session, so there is nothing for a membership row to
              match against and no workspace action can be attributed to anybody.
            </>
          )}
        </p>
        <p>
          The roster and your own account settings stay open: one shows who could add you, the
          other is where the address gets fixed. Everything else stays shut until a row answers,
          because an empty report reads as a quiet workspace rather than as a session with no
          reach.
        </p>
      </Blocked>
    )
  }

  if (needed && !may(needed)) {
    const holders = ROLE_LIST.filter((role) => rolePermissions(role.value).includes(needed))
    return (
      <Blocked
        icon={ShieldOff}
        title={`${entry?.label ?? 'This screen'} asks for a capability your row does not hold`}
        leads={
          <>
            <Button size="sm" onClick={go('/team')}>See the roster</Button>
            <Button variant="secondary" size="sm" onClick={go('/')}>
              Back to the dashboard
            </Button>
          </>
        }
      >
        <p>
          <span className="text-ink">{permissionLabel(needed)}</span>
          {holders.length
            ? ` is carried by ${holders.map((role) => role.label).join(' and ')}.`
            : ' is not carried by any role, so it can only arrive as a personal permission.'}{' '}
          Your row holds {actor?.capabilities?.length ?? 0} of the workspace’s capabilities, and
          this screen is not among them.
        </p>
        <p>
          Nothing here grants or withholds reach, it declines to render a screen the
          workspace would refuse to write for. The row level policies in
          <span className="text-ink"> supabase/migrations</span> and the guard each service runs
          are the authority: somebody who typed this URL still reads whatever those allow and
          nothing more.
        </p>
      </Blocked>
    )
  }

  return children
}
