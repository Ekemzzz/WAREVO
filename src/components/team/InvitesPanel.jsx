import { Hourglass, RotateCcw, Trash2 } from 'lucide-react'

import { Button, Card, EmptyState, IconButton } from '@/components/common'
import { formatDate } from '@/utils/format'
import { roleLabel } from '@/utils/team'
import { MemberAvatar, MemberStatusChip, RoleBadge } from './meta'


//  The offers that have not been answered yet, and the ones that closed without an answer.

//  Each row reports the state derived on read — `invitationState()` asks the clock, not the
//  stored column — which is why an invitation can read as expired here without a sweep job
//  having run anywhere. Both actions stay clickable whatever the window says: the page calls
//  the same `resendWindow()` the service calls and prints its sentence under the row, so the
//  rule is visible instead of being a button that quietly does nothing.
 
//  An expired offer has no resend at all, because the register refuses it: the path is to
//  clear the row, which releases the address, and invite afresh.

//   A cancelled offer is listed apart rather than sent back to the roster: the row stays because
//  the workspace records what it did, and it holds nothing — no seat, no capabilities, no
//  sign-in that will be answered by it. That is also why the register permits a second offer to
//  the same address afterwards, which the migration's partial unique index permits too.
 
export function InvitesPanel({ invites = [], busy = false, action, onOpen, onResend, onRevoke, refusalFor }) {
  const rows = invites ?? []
  const open = rows.filter((row) => row.status === 'invited')
  const closed = rows.filter((row) => row.status !== 'invited')

  return (
    <div className="space-y-4">
      <Card
        title="Outstanding invitations"
        subtitle={
          open.length
            ? `${open.length} address${open.length === 1 ? '' : 'es'} invited and not yet signed in`
            : 'Nothing is waiting on an answer'
        }
        action={action}
        bodyClassName="p-0"
      >
        {open.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Hourglass}
              title="No invitations outstanding"
              description="Everyone on the roster has either signed in once or been taken out. Anyone added from now on appears here until a session matches their address."
            />
          </div>
        ) : (
          <ul className="divide-y divide-edge">
            {open.map((row) => {
              const invitation = row.invitation
              const expired = Boolean(invitation?.expired)
              const resendRefusal = expired ? null : (refusalFor?.('resend', row) ?? null)
              const revokeRefusal = refusalFor?.('revoke', row) ?? null
              return (
                <li key={row.id} className="flex flex-wrap items-start gap-3 px-5 py-4">
                  <MemberAvatar member={row} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpen?.(row)}
                        className="max-w-full truncate rounded text-left text-sm font-medium text-teal-soft transition-colors hover:text-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
                      >
                        {row.name || row.email}
                      </button>
                      <RoleBadge role={row.role} />
                      <MemberStatusChip member={row} />
                    </p>
                    <p className="mt-0.5 truncate text-xs text-mute">{row.email}</p>
                    <p className="mt-1 text-[11px] leading-5 text-mute/80">
                      {invitation?.reason ?? `Invited as ${roleLabel(row.role)}.`}
                      {row.invitedAt ? ` Sent ${formatDate(row.invitedAt, { dateStyle: 'medium' })}.` : ''}
                    </p>
                    {row.note && <p className="mt-1 truncate text-[11px] text-mute/60">{row.note}</p>}
                    {expired && (
                      <p className="mt-1 text-[11px] leading-5 text-warning/85">
                        An aged-out offer cannot be re-sent. Clearing it releases the address so the
                        same person can be invited again.
                      </p>
                    )}
                    {resendRefusal && (
                      <p className="mt-1 text-[11px] leading-5 text-warning/85">{resendRefusal}</p>
                    )}
                    {revokeRefusal && (
                      <p className="mt-1 text-[11px] leading-5 text-warning/85">{revokeRefusal}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {!expired && (
                      <Button variant="outline" size="sm" onClick={() => onResend?.(row)} disabled={busy}>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Resend
                      </Button>
                    )}
                    <IconButton
                      onClick={() => onRevoke?.(row)}
                      disabled={busy}
                      aria-label={`Cancel the invitation for ${row.email}`}
                      className="hover:bg-danger/10 hover:text-danger"
                    >
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      {closed.length > 0 && (
        <Card
          title="Offers that closed without an answer"
          subtitle={`${closed.length} row${closed.length === 1 ? '' : 's'} kept for the record, holding nothing`}
          bodyClassName="p-0"
        >
          <ul className="divide-y divide-edge">
            {closed.map((row) => (
              <li key={row.id} className="flex flex-wrap items-start gap-3 px-5 py-4">
                <MemberAvatar member={row} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpen?.(row)}
                      className="max-w-full truncate rounded text-left text-sm font-medium text-mute transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
                    >
                      {row.name || row.email}
                    </button>
                    <RoleBadge role={row.role} />
                    <MemberStatusChip member={row} />
                  </p>
                  <p className="mt-0.5 truncate text-xs text-mute">{row.email}</p>
                  <p className="mt-1 text-[11px] leading-5 text-mute/80">
                    {row.status === 'revoked'
                      ? 'Cancelled before it was used. The address is free for a fresh invitation, and no sign-in will be answered by this row.'
                      : 'The window closed before anybody answered.'}
                  </p>
                  {row.note && <p className="mt-1 truncate text-[11px] text-mute/60">{row.note}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
