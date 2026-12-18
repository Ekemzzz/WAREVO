import { useEffect, useMemo, useState } from 'react'
import { ShieldCheck, Undo2 } from 'lucide-react'

import { AccessNote, Badge, Button, Modal, Spinner, Toggle } from '@/components/common'
import { cn } from '@/utils/cn'
import {
  ALWAYS_GRANTED,
  PERMISSION_GROUPS,
  PERMISSION_KEYS,
  effectivePermissions,
  roleLabel,
  rolePermissions,
} from '@/utils/team'
import { CapabilityBar, MemberAvatar, RoleBadge } from './meta'


//  What the row carries, one boolean per capability.

//  Deliberately the *carried* set rather than what is in force: the matrix edits the row's role
//  plus its overrides, and a suspended account must keep them. Seeding the ticks from the
//  in-force list would open every row unticked for anybody whose access is stopped, and saving
//  that would write a withholding for each capability their role covers.
 
export function toPermissionState(member) {
  const carried = effectivePermissions(member ?? {}).carries
  return PERMISSION_KEYS.reduce((acc, key) => ({ ...acc, [key]: carried.includes(key) }), {})
}


//  Desired state → the two lists the row stores.
 
//  Grants and restrictions are always relative to the role bundle, never to whatever
//  overrides were there before: `setPermissions` replaces both lists, so deriving them
//  from the bundle keeps a saved row meaning the same thing after the role moves.
//  `ALWAYS_GRANTED` is skipped — a member who cannot open the workspace should be
//  removed, not left half-disabled for the next person to debug.
 
export function toPermissionOverrides(role, state) {
  const base = new Set(rolePermissions(role))
  const grants = []
  const restrictions = []
  PERMISSION_KEYS.forEach((key) => {
    if (ALWAYS_GRANTED.includes(key)) return
    const wanted = Boolean(state[key])
    if (wanted && !base.has(key)) grants.push(key)
    if (!wanted && base.has(key)) restrictions.push(key)
  })
  return { grants, restrictions }
}

/** Changes, counted against the row rather than against the last time the dialog was open. */
export function permissionDelta(member, state) {
  if (!member) return { grants: [], restrictions: [], changed: false }
  const stored = toPermissionOverrides(member.role, toPermissionState(member))
  const next = toPermissionOverrides(member.role, state)
  const same = (a, b) => a.length === b.length && [...a].every((key) => b.includes(key))
  const changed = !same(stored.grants, next.grants) || !same(stored.restrictions, next.restrictions)
  return { ...next, changed }
}

function OriginTag({ permission, wanted, fromRole }) {
  const key = permission?.key ?? ''
  if (ALWAYS_GRANTED.includes(key)) return <Badge tone="neutral">Always on</Badge>
  if (wanted && rolePermissions(fromRole).includes(key)) {
    return <Badge tone="teal">from {roleLabel(fromRole)}</Badge>
  }
  if (wanted) return <Badge tone="accent">granted here</Badge>
  if (rolePermissions(fromRole).includes(key)) {
    return <Badge tone="danger">withheld here</Badge>
  }
  return null
}

// Manage permissions — one member's overrides on top of their role.

//  The matrix is grouped the way the sidebar is, and every row says where the tick comes
//  from: the role's own bundle, a personal grant, or a personal withholding. That
//  distinction is the whole point of the dialog. Two people can hold the same role and
//  different access, and a screen that only showed the role would leave the next reader
//  guessing which of the two they were looking at.
 
 
export function PermissionsDialog({
  open,
  member,
  busy = false,
  allowed = true,
  lockedReason = null,
  onClose,
  onSave,
}) {
  const [state, setState] = useState(() => toPermissionState(member))

  // The stored row, serialized: reopening the dialog after a write elsewhere in the app
  // must show what is on the register now, not what was there when it first opened.
  const signature = member
    ? `${member.id}|${member.role}|${[...(member.grants ?? [])].sort().join(',')}|${[...(member.restrictions ?? [])].sort().join(',')}`
    : ''

  useEffect(() => {
    if (!open) return
    setState(toPermissionState(member))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, signature])

  const { changed } = useMemo(() => permissionDelta(member, state), [member, state])
  const heldCount = PERMISSION_KEYS.filter((key) => state[key]).length

  if (!member) return null

  const base = new Set(rolePermissions(member.role))

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      size="xl"
      title={`Permissions for ${member.name || member.email}`}
      description="The role sets the starting point. These ticks are what this account changes about it."
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() =>
              setState(
                PERMISSION_KEYS.reduce((acc, key) => ({ ...acc, [key]: base.has(key) }), {}),
              )
            }
            disabled={busy || !allowed}
          >
            <Undo2 className="h-4 w-4" />
            Drop the overrides
          </Button>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            disabled={busy || !allowed || !changed}
            onClick={() => onSave?.(toPermissionOverrides(member.role, state))}
          >
            {busy ? <Spinner className="h-4 w-4 text-white/80" /> : <ShieldCheck className="h-4 w-4" />}
            {busy ? 'Writing…' : 'Save permissions'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-edge bg-base/40 px-4 py-3">
          <MemberAvatar member={member} size="md" />
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
              {member.name || member.email}
              <RoleBadge role={member.role} />
            </p>
            <p className="truncate text-xs text-mute">
              {member.email} · {roleLabel(member.role)} carries {base.size} of{' '}
              {PERMISSION_KEYS.length} capabilities
            </p>
          </div>
          <div className="ml-auto flex flex-col items-end gap-1">
            <CapabilityBar member={member} />
            <span className="text-[11px] text-mute/80">
              {changed ? `Saves as ${heldCount} of ${PERMISSION_KEYS.length}` : 'Matches what is stored'}
            </span>
          </div>
        </div>

        {!allowed && <AccessNote>{lockedReason}</AccessNote>}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {PERMISSION_GROUPS.map((group) => {
            const held = group.permissions.filter((permission) => state[permission.key]).length
            return (
              <section
                key={group.key}
                className="rounded-xl border border-edge bg-base/30 px-4 py-3"
              >
                <header className="flex items-baseline justify-between gap-3 border-b border-edge pb-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-mute/85">
                    {group.label}
                  </h4>
                  <span className={cn('text-[11px]', held ? 'text-ink/80' : 'text-mute/70')}>
                    {held} of {group.permissions.length}
                  </span>
                </header>
                <div className="divide-y divide-edge/70">
                  {group.permissions.map((permission) => {
                    const wanted = Boolean(state[permission.key])
                    const locked = ALWAYS_GRANTED.includes(permission.key)
                    const rowId = `perm-${member.id}-${permission.key}`
                    return (
                      <div key={permission.key} className="flex items-start justify-between gap-4 py-2.5">
                        <label htmlFor={rowId} className={cn('min-w-0', !locked && 'cursor-pointer')}>
                          <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                            {permission.label}
                            <OriginTag
                              permission={permission}
                              wanted={wanted}
                              fromRole={member.role}
                            />
                          </span>
                          <span className="mt-0.5 block text-xs leading-5 text-mute">
                            {locked
                              ? 'Without it the workspace is a blank page, so nothing may take it away.'
                              : permission.hint}
                          </span>
                        </label>
                        <Toggle
                          id={rowId}
                          checked={wanted}
                          disabled={busy || !allowed || locked}
                          onChange={(next) => setState((current) => ({ ...current, [permission.key]: next }))}
                        />
                      </div>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>

        <p className="text-[11px] leading-5 text-mute/75">
          A capability granted here reaches the person even if their role does not carry it, and one
          withheld here stays out of reach even after they are promoted past the role it was taken
          from, the overrides belong to the row, not to the bundle underneath it. That is what the
          “Drop the overrides” button is for: it puts the row back to exactly what{' '}
          {roleLabel(member.role)} carries and nothing else.
        </p>
      </div>
    </Modal>
  )
}
