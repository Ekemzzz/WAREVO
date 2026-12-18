import { useEffect, useState } from 'react'
import { ArrowRight, UserCog } from 'lucide-react'

import { AccessNote, Button, Modal, Spinner } from '@/components/common'
import { describeRoleChange, overrideSummary, roleLabel, rolePermissions } from '@/utils/team'
import { CapabilityBar, MemberAvatar, RoleBadge } from './meta'
import { RolePicker } from './RolePicker'


//  Assign a role.
 
//  The sentence under the picker is `describeRoleChange()` — the capability delta
//  computed from the two bundles, not a paraphrase of what a role is supposed to mean —
//  so the person clicking sees what the new row actually reaches before it is written.
//  A member's personal overrides are called out too: a role change deliberately leaves
//  them alone, and silence about that would be the surprising half.
 
export function ChangeRoleDialog({
  open,
  member,
  choices = [],
  busy = false,
  allowed = true,
  lockedReason = null,
  onClose,
  onSubmit,
}) {
  const [role, setRole] = useState(member?.role ?? '')

  // A fresh member means a fresh decision: never inherit the previous dialog's pick.
  useEffect(() => {
    if (!open) return
    setRole(member?.role ?? '')
  }, [open, member?.id, member?.role])

  if (!member) return null

  const choice = choices.find((item) => item.value === role) ?? null
  const refusal = choice?.refusal ?? null
  const same = role === member.role
  const dirty = !same && Boolean(role)
  const preview = dirty ? describeRoleChange(member.role, role) : null
  const overrides = overrideSummary(member)

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      size="lg"
      title={`Change ${member.name || member.email}’s role`}
      description="The role is what the row carries. The database re-checks this write against the same rules stated here."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            disabled={busy || !allowed || !dirty || Boolean(refusal)}
            onClick={() => onSubmit?.(role)}
          >
            {busy ? <Spinner className="h-4 w-4 text-white/80" /> : <UserCog className="h-4 w-4" />}
            {busy ? 'Writing…' : same ? 'Pick another role' : `Make them ${roleLabel(role)}`}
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
            <p className="truncate text-xs text-mute">{member.email}</p>
          </div>
          <div className="ml-auto">
            <CapabilityBar member={member} />
          </div>
        </div>

        <RolePicker
          options={choices}
          value={role}
          onChange={setRole}
          disabled={busy}
          current={member.role}
          refusalFor={(value) => choices.find((item) => item.value === value)?.refusal ?? null}
          name="assign-role"
        />

        {preview && (
          <p className="flex items-start gap-2 rounded-xl border border-teal/40 bg-teal/[0.07] px-3.5 py-2.5 text-xs leading-5 text-teal-soft">
            <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{preview}</span>
          </p>
        )}

        {dirty && overrides && (
          <p className="text-xs leading-5 text-mute">
            Their personal overrides ({overrides}) stay exactly as they are, a role change sets the
            bundle underneath them, it does not clear what somebody chose for this account.{' '}
            {rolePermissions(role).length} capabilities come from {roleLabel(role)} itself.
          </p>
        )}

        {!same && !refusal && role === 'owner' && (
          <AccessNote tone="info">
            This hands the workspace over. The row that holds the Owner role is the one row the
            migration lets an Owner alone change, and only one may hold it at a time.
          </AccessNote>
        )}

        {!allowed && <AccessNote>{lockedReason}</AccessNote>}
      </div>
    </Modal>
  )
}
