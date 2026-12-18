import { useEffect, useState } from 'react'
import { Ban, CircleCheck, ShieldCheck, Trash2, UserCog, UserRound } from 'lucide-react'

import { Badge, Button, FactRow, Modal, Tabs } from '@/components/common'
import { formatDate, formatRelativeTime } from '@/utils/format'
import {
  ALWAYS_GRANTED,
  MEMBER_STATUSES,
  PERMISSION_GROUPS,
  PERMISSION_KEYS,
  effectivePermissions,
  holdsAccess,
  isLinked,
  roleLabel,
  rolePermissions,
} from '@/utils/team'
import { CapabilityBar, MemberAvatar, MemberStatusChip, OverrideTag, RoleBadge, seenLabel } from './meta'

const TABS = [
  { value: 'membership', label: 'Membership', icon: UserRound },
  { value: 'reach', label: 'What they can reach', icon: ShieldCheck },
]

// Where one capability comes from, in the same words the matrix and the guard use. 
function HoldTag({ permission, member, carried, reachable }) {
  const fromRole = rolePermissions(member.role).includes(permission.key)
  // What is in force is read from the row's capabilities; what the row *carries* is read from
  // `carried`, so a stopped account still shows the bundle it will bring back.
  const holds = reachable ? member?.capabilities?.includes(permission.key) : carried.includes(permission.key)
  if (holds && !reachable) {
    return <Badge tone="neutral">{fromRole ? roleLabel(member.role) : 'granted'} · not in force</Badge>
  }
  if (holds) {
    return fromRole ? <Badge tone="teal">{roleLabel(member.role)}</Badge> : <Badge tone="accent">granted</Badge>
  }
  if (ALWAYS_GRANTED.includes(permission.key)) return <Badge tone="neutral">Always on</Badge>
  return fromRole ? <Badge tone="danger">withheld</Badge> : <Badge tone="neutral">not held</Badge>
}

export function MemberDetail({
  open,
  member,
  focus = 'membership',
  busy = false,
  onClose,
  onEditRole,
  onEditPermissions,
  onToggleStatus,
  onRemove,
}) {
  const [tab, setTab] = useState(focus)

  useEffect(() => {
    if (open) setTab(focus)
  }, [open, focus, member?.id])

  if (!member) return null

  const held = member.capabilities ?? []
  const suspended = member.status === 'suspended'
  // Two different questions, and the tab has to answer both: what this row's role and overrides
  // add up to, and whether any of it is in force. They diverge for every row that is not active,
  // which is the whole point of the status column.
  const reachable = holdsAccess(member)
  const carried = effectivePermissions(member).carries
  const shown = reachable ? held : carried
  const statusLabel = MEMBER_STATUSES[member.status]?.label ?? member.status

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      size="xl"
      title={member.name || member.email}
      description={
        member.isSelf
          ? 'This is the row your session reads its own access from.'
          : 'What the workspace roster holds for this address, access is taken from the row, never from a claim.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button variant="outline" onClick={() => onEditPermissions?.(member)} disabled={busy}>
            <ShieldCheck className="h-4 w-4" />
            Manage permissions
          </Button>
          <Button onClick={() => onEditRole?.(member)} disabled={busy}>
            <UserCog className="h-4 w-4" />
            Assign a role
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <MemberAvatar member={member} size="lg" />
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
              {member.name || 'No name on file'}
              <RoleBadge role={member.role} />
              <MemberStatusChip member={member} />
              <OverrideTag member={member} />
              {member.isSelf && <Badge tone="info">you</Badge>}
            </p>
            <p className="mt-0.5 truncate text-xs text-mute">{member.email}</p>
          </div>
          <div className="ml-auto">
            <CapabilityBar member={member} />
          </div>
        </div>

        <Tabs items={TABS} value={tab} onChange={setTab} size="sm" />

        {tab === 'membership' ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-edge bg-base/40 px-4 py-2">
              <div className="divide-y divide-edge/70">
                <FactRow label="Role">{roleLabel(member.role)}</FactRow>
                <FactRow label="Sign-in linked">
                  {isLinked(member) ? 'Yes, the row names an auth user' : 'No account linked yet'}
                </FactRow>
                <FactRow label="On the roster since">
                  {member.addedAt ? formatDate(member.addedAt, { dateStyle: 'medium' }) : '—'}
                </FactRow>
                {member.invitedAt && (
                  <FactRow label="Invited">
                    {formatDate(member.invitedAt, { dateStyle: 'medium' })}
                    {member.expiresAt ? ` · offer valid to ${formatDate(member.expiresAt, { dateStyle: 'medium' })}` : ''}
                  </FactRow>
                )}
                {member.invitation && (
                  <FactRow label="Invitation state">
                    {member.invitation.label}, {member.invitation.reason ?? 'no expiry recorded'}
                  </FactRow>
                )}
                <FactRow label="Last seen">{seenLabel(member)}</FactRow>
                {member.legacyRole && (
                  <FactRow label="Older label">
                    “{member.legacyRole}”, before this workspace had four roles
                  </FactRow>
                )}
                {member.note && <FactRow label="Why they are here">{member.note}</FactRow>}
              </div>
            </div>

            <p className="text-xs leading-5 text-mute">
              {member.lastActive
                ? `Last active ${formatRelativeTime(member.lastActive)}. Their stock movements, invoices and receipts stay in the ledger under this name whatever happens to the row.`
                : 'This account has never signed in, so nothing on the register is filed under it yet.'}
            </p>

            <div className="flex flex-wrap items-center gap-2 border-t border-edge pt-4">
              {suspended ? (
                <Button variant="outline" size="sm" onClick={() => onToggleStatus?.(member, 'active')} disabled={busy}>
                  <CircleCheck className="h-4 w-4" />
                  Restore access
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={() => onToggleStatus?.(member, 'suspended')} disabled={busy}>
                  <Ban className="h-4 w-4" />
                  Suspend access
                </Button>
              )}
              <Button variant="danger" size="sm" onClick={() => onRemove?.(member)} disabled={busy}>
                <Trash2 className="h-4 w-4" />
                Remove from workspace
              </Button>
              <span className="text-[11px] text-mute/75">
                Suspending stops access and keeps the row. Removing takes the person out and keeps
                what they recorded.
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs leading-5 text-mute">
              {reachable ? (
                <>
                  {shown.length} of {PERMISSION_KEYS.length} capabilities, resolved from{' '}
                  {roleLabel(member.role)}
                  {' '}plus this row’s own grants and restrictions. Every guarded write in the app asks
                  one of these questions, and the database asks it of the row, not of this screen.
                </>
              ) : (
                <>
                  This row carries {shown.length} of {PERMISSION_KEYS.length} capabilities and has
                  none of them in force while it reads “{statusLabel}”.{' '}
                  {roleLabel(member.role)} and the row’s own overrides stay underneath, untouched,
                  the database returns nothing for this address until the row is active again.
                </>
              )}
            </p>
            {PERMISSION_GROUPS.map((group) => {
              const heldInGroup = group.permissions.filter((p) => shown.includes(p.key)).length
              return (
                <section key={group.key} className="rounded-xl border border-edge bg-base/30 px-4 py-3">
                  <header className="flex items-baseline justify-between gap-3 border-b border-edge pb-2">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wide text-mute/85">
                      {group.label}
                    </h4>
                    <span className="text-[11px] text-mute/80">
                      {heldInGroup} of {group.permissions.length}
                    </span>
                  </header>
                  <ul className="divide-y divide-edge/70">
                    {group.permissions.map((permission) => (
                      <li key={permission.key} className="flex items-start justify-between gap-4 py-2">
                        <div className="min-w-0">
                          <p className="text-sm text-ink/90">{permission.label}</p>
                          <p className="mt-0.5 text-xs leading-5 text-mute">{permission.hint}</p>
                        </div>
                        <HoldTag permission={permission} member={member} carried={carried} reachable={reachable} />
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
          </div>
        )}
      </div>
    </Modal>
  )
}
