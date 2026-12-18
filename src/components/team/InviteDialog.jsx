import { MailWarning, Send } from 'lucide-react'

import { AccessNote, Button, Input, Modal, Spinner, Textarea } from '@/components/common'
import { formatDate } from '@/utils/format'
import { INVITE_TTL_DAYS, inviteExpiresAt } from '@/utils/team'
import { RolePicker } from './RolePicker'

// A fresh invitation: four empty boxes, and no name guessed from an address. 
export function blankInvite() {
  return { name: '', email: '', role: '', note: '' }
}

export function inviteReady(values) {
  return Boolean(String(values?.email ?? '').trim()) && Boolean(values?.role)
}


//  Invite staff.

//  The role picker shows all four roles even when two of them cannot be given: the
//  refusal is written on the tile, in the guard's own sentence, because an interface
//  that removes the option teaches nobody why the workspace works that way.
//  The expiry line is computed from `INVITE_TTL_DAYS`, so the promise cannot drift from
//   the arithmetic that produced `expires_at`.
 
export function InviteDialog({
  open,
  values,
  errors = {},
  choices = [],
  busy = false,
  allowed = true,
  lockedReason = null,
  persistedIn = 'this browser',
  onChange,
  onClose,
  onSubmit,
}) {
  const set = (key) => (event) => onChange?.(key, event.target.value)
  const expiresAt = open ? inviteExpiresAt(new Date()) : null

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      size="lg"
      title="Invite somebody to the workspace"
      description="They join with the role you pick. Nothing else moves, and no history changes hands."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {/* Linked to the form below by id: the Modal renders its footer outside the
              children, so a submit button with no `form` would sit beside the form and do
              nothing, the same wiring every other record dialog in the app uses. */}
          <Button type="submit" form="invite-form" disabled={busy || !allowed || !inviteReady(values)}>
            {busy ? <Spinner className="h-4 w-4 text-white/80" /> : <Send className="h-4 w-4" />}
            {busy ? 'Recording…' : 'Send invitation'}
          </Button>
        </>
      }
    >
      <form
        id="invite-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (allowed && inviteReady(values)) onSubmit?.()
        }}
        className="space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Full name"
            value={values.name}
            onChange={set('name')}
            error={errors.name}
            hint="Optional. Until they sign in, the address is what the roster keys on."
            disabled={busy}
            maxLength={60}
            autoComplete="off"
          />
          <Input
            label="Email address"
            type="email"
            required
            value={values.email}
            onChange={set('email')}
            error={errors.email}
            hint="One row per address per workspace"
            disabled={busy}
            autoComplete="off"
          />
        </div>

        <div>
          <p className="text-sm font-medium text-ink/90">Role</p>
          <p className="mt-0.5 text-xs text-mute">
            What the person can reach from their first day. Every one of them can be changed later
            from the roster.
          </p>
          <div className="mt-2.5">
            <RolePicker
              options={choices}
              value={values.role}
              onChange={(role) => onChange?.('role', role)}
              disabled={busy}
              refusalFor={(role) => choices.find((choice) => choice.value === role)?.refusal ?? null}
              name="invite-role"
            />
          </div>
          {errors.role && <p className="mt-2 text-xs text-danger">{errors.role}</p>}
          {!values.role && !errors.role && (
            <p className="mt-2 text-xs text-mute/80">Nothing is invited until a role is picked.</p>
          )}
        </div>

        <Textarea
          label="Why they are here"
          rows={2}
          value={values.note}
          onChange={set('note')}
          hint="Optional. Stored on the roster row so the next person reading it knows what this account is for."
          disabled={busy}
          maxLength={160}
        />

        <div className="rounded-xl border border-edge bg-base/50 p-4">
          <p className="text-xs leading-5 text-mute">
            The offer stays open for {INVITE_TTL_DAYS} days
            {expiresAt ? `, until ${formatDate(expiresAt, { dateStyle: 'medium' })}` : ''}. After that
            it reads as expired on the roster and a fresh one has to be sent.
          </p>
          <p className="mt-2 flex items-start gap-2 text-xs leading-5 text-mute">
            <MailWarning className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning/90" aria-hidden="true" />
            <span>
              {persistedIn === 'PostgreSQL'
                ? 'No mail leaves Warevo from this dialog: it writes a membership row in the invited state. The person joins when they sign in with that address, the row matches on the email in their token, so tell them which address they were invited with.'
                : 'No mail leaves Warevo from this dialog, and demo mode has no sign-in to match against: the row appears on the roster in the invited state so you can see what an invitation looks like before a project is connected.'}
            </span>
          </p>
        </div>

        {!allowed && <AccessNote>{lockedReason}</AccessNote>}
      </form>
    </Modal>
  )
}
