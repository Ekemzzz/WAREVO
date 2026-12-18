import { KeyRound, ShieldAlert, ShieldCheck, UserRound } from 'lucide-react'

import { AccessNote, Avatar, Badge, Button, FactRow, Input, Spinner } from '@/components/common'
import { PERMISSION_KEYS, roleLabel } from '@/utils/team'
import { fieldLabel } from '@/utils/settings'
import { FormFooter } from './meta'

export function toAccountFormState(account = {}) {
  return {
    name: account.name ?? '',
    email: account.email ?? '',
    phone: account.phone ?? '',
    title: account.title ?? '',
  }
}

const LABELS = { name: 'Display name', email: 'Email address', phone: 'Phone', title: 'Job title' }

export function accountDirtyLabels(values, original) {
  const state = original ?? {}
  return Object.keys(values)
    .filter((key) => String(values[key] ?? '').trim() !== String(state[key] ?? '').trim())
    .map((key) => LABELS[key] ?? fieldLabel(key))
}


//   Account settings, the signed-in person, not the business.

//  Two facts are stated here because both have consequences the user cannot see
//  elsewhere: the address is what `teamService` matches a membership row against, so
//  changing it changes what this session is allowed to do; and the role line is read
//   from that row, never from the display object the header shows. Every member may edit
//  this card — the service deliberately runs no `settings.manage` guard on it — and that
//  is also why it is separated from the workspace profile above it.
 
export function AccountCard({
  values,
  original = null,
  account = null,
  actor = null,
  errors = {},
  onChange,
  onSubmit,
  onRevert,
  busy = false,
  authNote = null,
  onResetPassword,
  reset = null,
  resetBusy = false,
}) {
  const set = (key) => (event) => onChange(key, event.target.value)
  const dirtyList = accountDirtyLabels(values, original)
  const dirty = dirtyList.length > 0
  const emailChanging = dirtyList.includes('Email address')
  const heldIn = account?.heldIn ?? 'this browser'

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name={values.name} initials={account?.initials} size="lg" tone="accent" />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
            {values.name || 'No display name'}
            {actor ? (
              <Badge tone={actor.role === 'owner' ? 'warning' : 'accent'}>{roleLabel(actor.role)}</Badge>
            ) : (
              <Badge tone="danger">No role on the roster</Badge>
            )}
            {actor?.status && actor.status !== 'active' && (
              <Badge tone="warning">{actor.status}</Badge>
            )}
          </p>
          <p className="mt-0.5 text-xs text-mute">
            {actor
              ? `This row answers for you: ${actor.capabilities?.length ?? 0} of ${PERMISSION_KEYS.length} capabilities, read from the roster rather than from the session object.`
              : 'No membership row matches this session’s address, so every workspace control is locked.'}
          </p>
        </div>
      </div>

      {!actor && (
        <AccessNote>
          The roster is the only thing that grants access. Until an address on this account matches
          a member row, the service refuses every workspace write, reading this page still works,
          changing anything else does not.
        </AccessNote>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Display name"
          value={values.name}
          onChange={set('name')}
          error={errors.name}
          hint="What colleagues see on a record you opened"
          disabled={busy}
          maxLength={60}
        />
        <Input
          label="Email address"
          type="email"
          value={values.email}
          onChange={set('email')}
          error={errors.email}
          hint="The address the roster matches a membership row against"
          disabled={busy}
        />
        <Input label="Job title" value={values.title} onChange={set('title')} hint="Optional" disabled={busy} maxLength={60} />
        <Input label="Phone" value={values.phone} onChange={set('phone')} error={errors.phone} disabled={busy} />
      </div>

      {emailChanging && (
        <AccessNote tone="info">
          {heldIn === 'the auth user'
            ? 'The address is a Supabase Auth field: the write goes to auth.updateUser, and the roster keeps answering for the old address until the confirmation link is clicked.'
            : 'In demo mode this address is how the roster recognises you, so saving it switches which membership row answers for this session, and what you are allowed to change on this page.'}
        </AccessNote>
      )}

      {authNote && (
        <p className="rounded-xl border border-teal/40 bg-teal/[0.07] px-3.5 py-2.5 text-xs leading-5 text-teal-soft">
          {authNote}
        </p>
      )}

      <div className="rounded-xl border border-edge bg-base/50 p-4">
        <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-mute/80">
          <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
          Sign-in
        </p>
        <div className="mt-1.5 divide-y divide-edge/70">
          <FactRow label="Address on the account">{values.email || '—'}</FactRow>
          <FactRow label="Address the provider vouches for">
            {account?.authEmail ?? (heldIn === 'this browser' ? 'No auth session in demo mode' : '—')}
          </FactRow>
          <FactRow label="Details held in">{heldIn}</FactRow>
          <FactRow label="Workspace">
            {actor ? `${roleLabel(actor.role)} · ${actor.status}` : 'No membership row'}
          </FactRow>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" onClick={onResetPassword} disabled={resetBusy}>
            {resetBusy ? <Spinner className="h-3.5 w-3.5" /> : <KeyRound className="h-3.5 w-3.5" />}
            Send a password reset link
          </Button>
          {/* There is no password field to type into: changing a password means proving
              the old one or clicking a link, and only the provider can do either. */}
          <span className="text-[11px] text-mute/80">
            The password itself is never set from this screen.
          </span>
        </div>

        {reset && (
          <p
            className={
              reset.sent
                ? 'mt-2.5 flex items-start gap-2 text-xs leading-5 text-success'
                : 'mt-2.5 flex items-start gap-2 text-xs leading-5 text-warning'
            }
          >
            {reset.sent ? (
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{reset.reason}</span>
          </p>
        )}
      </div>

      <FormFooter
        dirty={dirty}
        dirtyLabels={dirtyList}
        busy={busy}
        onSave={onSubmit}
        onRevert={onRevert}
        saveLabel="Save account details"
      />
    </form>
  )
}
