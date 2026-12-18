import { Crown, Gauge, ShieldCheck, UserRound } from 'lucide-react'

import { Avatar, Badge } from '@/components/common'
import { cn } from '@/utils/cn'
import { formatDate, formatRelativeTime } from '@/utils/format'
import { MEMBER_STATUSES, PERMISSION_KEYS, ROLES, holdsAccess, overrideSummary, roleLabel } from '@/utils/team'

/**
 * How the roster and its dialogs look.
 *
 * What a role *means* lives in src/utils/team.js — the same module the service and the
 * migration read — so a badge can never describe a capability the guard does not grant.
 * This file only turns those facts into chips, tiles and initials.
 */

/**
 * `ROLES[x].tone` names a hue; `Badge` takes a design token. The mapping is written out
 * because the two vocabularies are allowed to differ, and a silent fallback would quietly
 * give every role the same colour.
 */
const ROLE_BADGE_TONES = {
  owner: 'warning',
  administrator: 'accent',
  manager: 'teal',
  staff: 'info',
}

export const roleBadgeTone = (role) => ROLE_BADGE_TONES[role] ?? 'neutral'

export function RoleBadge({ role, className }) {
  const spec = ROLES[role]
  return (
    <Badge tone={roleBadgeTone(role)} className={cn('whitespace-nowrap', className)}>
      {spec?.short ?? roleLabel(role)}
    </Badge>
  )
}

export function MemberAvatar({ member, size = 'md' }) {
  return (
    <Avatar
      name={member?.name ?? member?.email}
      size={size}
      tone={ROLES[member?.role]?.tone ?? 'neutral'}
    />
  )
}

/**
 * Where a row stands. An invitation reports its derived state rather than the stored
 * `invited`, because only the clock knows whether the offer is still open.
 */
export function MemberStatusChip({ member, className }) {
  const spec = MEMBER_STATUSES[member?.status]
  const invitation = member?.invitation
  const label = invitation?.label ?? spec?.label ?? member?.status ?? 'Unknown'
  // Both vocabularies already use Badge tokens, so the only fallback needed is the
  // one for a status this build has never heard of.
  const tone = invitation?.tone ?? spec?.tone ?? 'neutral'
  return (
    <Badge tone={tone} className={cn('whitespace-nowrap', className)}>
      {label}
    </Badge>
  )
}

/** The per-person overrides, in one honest tag: "+1 granted · −3 withheld". */
export function OverrideTag({ member, className }) {
  const summary = overrideSummary(member)
  if (!summary) return null
  return (
    <Badge tone="teal" className={cn('whitespace-nowrap', className)}>
      {summary}
    </Badge>
  )
}

/** Last seen, in the same words the rest of the app uses for an age. */
export function seenLabel(member) {
  if (!member?.lastActive) return 'Never signed in'
  const exact = formatDate(member.lastActive)
  return exact === '—' ? formatRelativeTime(member.lastActive) : `${formatRelativeTime(member.lastActive)} · ${exact}`
}

export function RoleTile({ role, highlight = false, className }) {
  const spec = ROLES[role]
  if (!spec) return null
  const Icon = role === 'owner' ? Crown : role === 'administrator' ? ShieldCheck : role === 'staff' ? UserRound : Gauge
  return (
    <div
      className={cn(
        'rounded-xl border px-3.5 py-3',
        highlight ? 'border-accent/50 bg-accent/[0.06]' : 'border-edge bg-base/40',
        className,
      )}
    >
      <p className="flex items-center gap-2 text-sm font-medium text-ink">
        <span
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-lg',
            role === 'owner'
              ? 'bg-warning/12 text-warning'
              : role === 'administrator'
                ? 'bg-accent/12 text-accent-soft'
                : role === 'manager'
                  ? 'bg-teal/12 text-teal-soft'
                  : 'bg-sky-500/12 text-sky-400',
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        {spec.label}
        <span className="ml-auto text-[11px] text-mute">
          {spec.rank === 0 ? 'Top of the roster' : `Rank ${spec.rank + 1} of 4`}
        </span>
      </p>
      <p className="mt-2 text-xs leading-5 text-mute">{spec.blurb}</p>
      <p className="mt-1.5 text-[11px] leading-5 text-mute/80">{spec.scope}</p>
    </div>
  )
}

/** How far a member reaches, as a fraction the bar can draw. */
export function capabilityRatio(member) {
  const held = member?.capabilities?.length ?? 0
  return { held, total: PERMISSION_KEYS.length, ratio: PERMISSION_KEYS.length ? held / PERMISSION_KEYS.length : 0 }
}

/** Why a bar sits empty, in the row's own words rather than as a bare zero. */
function heldCaption(member) {
  if (member?.status === 'suspended') return 'access stopped'
  if (member?.status === 'invited') return 'not accepted yet'
  if (member?.status === 'expired') return 'offer aged out'
  if (member?.status === 'revoked') return 'offer cancelled'
  return 'nothing in force'
}

export function CapabilityBar({ member, className }) {
  const { held, total, ratio } = capabilityRatio(member)
  // An empty bar is a decision, not a missing read — so it says which. The row's role bundle is
  // still there to edit; what is not there is the access, and `member_permissions()` in the
  // migration returns nothing for a row that is not active for exactly this reason.
  const stopped = held === 0 && !holdsAccess(member)
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-white/5">
        <span
          className={cn(
            'block h-full rounded-full',
            stopped ? 'bg-mute/40' : ratio > 0.8 ? 'bg-accent' : ratio > 0.4 ? 'bg-teal' : 'bg-sky-500',
          )}
          style={{ width: `${Math.round(ratio * 100)}%` }}
        />
      </span>
      <span className="text-[11px] text-mute whitespace-nowrap">
        {held} of {total}
        {stopped && <span className="text-mute/70"> · {heldCaption(member)}</span>}
      </span>
    </div>
  )
}
