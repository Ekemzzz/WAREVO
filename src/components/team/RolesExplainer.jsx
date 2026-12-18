import { KeyRound, UsersRound } from 'lucide-react'

import { Badge, Card } from '@/components/common'
import { cn } from '@/utils/cn'
import {
  PERMISSION_KEYS,
  ROLE_LIST,
  canRemoveMember,
  canTouchMember,
  rolePermissions,
} from '@/utils/team'
import { RoleTile } from './meta'

// A roster probe with one Owner on it, so the removal rules answer about the role
// being asked for rather than about a workspace that has run out of owners.
const PROBE_MEMBERS = [{ id: 'probe-owner-row', role: 'owner', status: 'active' }]
const probeTarget = (role) => ({ id: 'probe-target-row', role, isSelf: false })

const mayChange = (actorRole, targetRole) =>
  canTouchMember({ role: actorRole }, probeTarget(targetRole)).ok

const mayRemove = (actorRole, targetRole) =>
  canRemoveMember({ role: actorRole }, probeTarget(targetRole), PROBE_MEMBERS).ok

export function RolesExplainer({ actor, className }) {
  const actorRole = actor?.role ?? null

  return (
    <div className={cn('space-y-4', className)}>
      <Card
        title="The four roles"
        subtitle="What each one is for, and how far its bundle reaches"
        bodyClassName="space-y-4 p-5"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ROLE_LIST.map((role) => (
            <div key={role.value}>
              <RoleTile role={role.value} highlight={actorRole === role.value} />
              <p className="mt-1.5 px-3.5 text-[11px] text-mute/80">
                {rolePermissions(role.value).length} of {PERMISSION_KEYS.length} capabilities
                {actorRole === role.value && <span className="text-accent"> · your row</span>}
              </p>
            </div>
          ))}
        </div>

        <p className="rounded-xl border border-edge bg-base/50 px-4 py-3 text-xs leading-5 text-mute">
          Owner and Administrator hold the same {rolePermissions('administrator').length}{' '}
          capabilities, the difference between them is not reach but who may change whom, and the
          workspace allows exactly one Owner row. Any member may then be given more than their
          bundle, or less of it, through the permissions dialog: what is listed here is a starting
          point, not a ceiling the row cannot move off.
        </p>
      </Card>

      <Card
        title="Who may change whom"
        subtitle="Read from canTouchMember() and canRemoveMember(), the same guards the service runs"
        bodyClassName="p-0"
      >
        <ul className="divide-y divide-edge">
          {ROLE_LIST.map((role) => {
            const changeable = ROLE_LIST.filter((target) => mayChange(role.value, target.value))
            const removable = ROLE_LIST.filter((target) => mayRemove(role.value, target.value))
            return (
              <li key={role.value} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-4">
                <p className="flex min-w-[9rem] items-center gap-2 text-sm font-medium text-ink">
                  <UsersRound className="h-4 w-4 text-mute" aria-hidden="true" />
                  {role.plural}
                </p>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-mute">
                  <span className="text-mute/70">Change:</span>
                  {changeable.length ? (
                    changeable.map((target) => (
                      <Badge key={target.value} tone={target.value === role.value ? 'neutral' : 'teal'}>
                        {target.label}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-mute/70">nobody on the roster</span>
                  )}
                </p>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-mute">
                  <span className="text-mute/70">Remove:</span>
                  {removable.length ? (
                    removable.map((target) => (
                      <Badge key={target.value} tone={target.value === role.value ? 'neutral' : 'accent'}>
                        {target.label}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-mute/70">nobody</span>
                  )}
                </p>
              </li>
            )
          })}
        </ul>
        <p className="flex items-start gap-2 border-t border-edge px-5 py-4 text-xs leading-5 text-mute">
          <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" aria-hidden="true" />
          <span>
            Two rules sit on the row rather than on the role, so they are not in the lists above:
            nobody changes or removes their own account from inside the workspace, and the last
            Owner row cannot be removed, a workspace without an Owner has nobody who can appoint
            one. Both answers come from the same guard three times over: here, in the service on
            every write, and in the migration’s trigger, which is the copy that still holds when a
            client skips its own check.
          </span>
        </p>
      </Card>
    </div>
  )
}
