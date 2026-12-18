import { useNavigate } from 'react-router-dom'
import { ChevronDown, LifeBuoy, LogOut, Settings, UsersRound } from 'lucide-react'

import { Avatar, Badge, Dropdown, DropdownItem } from '@/components/common'
import { useActor } from '@/hooks/useActor'
import { getAuthIdentity, getCurrentUser } from '@/services/sessionService'
import { MEMBER_STATUSES, roleLabel } from '@/utils/team'

export default function UserDropdown({ onLogout }) {
  const navigate = useNavigate()
  const { actor, capabilities } = useActor()
  const user = getCurrentUser()
  const auth = getAuthIdentity()

  const goTo = (close, to) => {
    close()
    navigate(to)
  }

  const status = actor ? MEMBER_STATUSES[actor.status]?.label ?? actor.status : null
  const roleLine = actor
    ? `${roleLabel(actor.role)}${status && status !== 'Active' ? ` · ${status}` : ''}`
    : 'No role on file'
  const address = actor?.email ?? user?.email ?? null

  return (
    <Dropdown
      panelClassName="w-72 p-1.5"
      trigger={({ open, toggle }) => (
        <button
          onClick={toggle}
          aria-label="Account menu"
          aria-expanded={open}
          className="flex items-center gap-2.5 rounded-lg py-1.5 pl-1.5 pr-2 transition-colors hover:bg-white/5"
        >
          <Avatar name={user?.name} initials={user?.initials} size="sm" tone={actor ? 'accent' : 'neutral'} />
          <span className="hidden text-left sm:block">
            <span className="block max-w-[140px] truncate text-sm font-medium text-ink">
              {user?.name ?? 'Unnamed account'}
            </span>
            <span className="block text-[11px] text-mute">{roleLine}</span>
          </span>
          <ChevronDown className="hidden h-4 w-4 text-mute transition-transform duration-200 sm:block" />
        </button>
      )}
    >
      {({ close }) => (
        <>
          <div className="flex items-center gap-3 rounded-lg px-3 py-2.5">
            <Avatar name={user?.name} initials={user?.initials} tone={actor ? 'accent' : 'neutral'} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">{user?.name ?? 'Unnamed account'}</p>
              <p className="truncate text-xs text-mute">
                {address ? `Signed in as ${address}` : 'This session carries no email address'}
              </p>
            </div>
          </div>

          <div className="mb-1 flex flex-wrap items-center gap-2 px-3 pb-2">
            <Badge tone={actor ? 'accent' : 'warning'}>
              {actor ? `${capabilities.length} capabilities` : 'No membership row'}
            </Badge>
            <span className="text-[11px] leading-4 text-mute/60">
              {auth
                ? `Auth session · matched to the roster on ${auth.email}`
                : 'Demo session · the account address is the only identity here'}
            </span>
          </div>

          {!actor && (
            <p className="mb-1 px-3 pb-2 text-[11px] leading-4 text-mute/70">
              The Team roster holds no active row for this address, so no write from here can be
              attributed to a role. Nothing is hidden on that account, the service refuses the
              write and says which role carries it.
            </p>
          )}

          <div className="my-1 border-t border-edge" />
          <DropdownItem
            icon={UsersRound}
            label="Team & roles"
            description="The roster, the four roles and what each one covers"
            onClick={() => goTo(close, '/team')}
          />
          <DropdownItem
            icon={Settings}
            label="Settings"
            description="Business profile, formats, alert routing, your account"
            onClick={() => goTo(close, '/settings')}
          />
          <DropdownItem
            icon={LifeBuoy}
            label="Help & Support"
            onClick={() => goTo(close, '/help')}
          />
          <div className="my-1 border-t border-edge" />
          <DropdownItem
            icon={LogOut}
            label="Log Out"
            danger
            onClick={() => {
              close()
              onLogout?.()
            }}
          />
        </>
      )}
    </Dropdown>
  )
}
