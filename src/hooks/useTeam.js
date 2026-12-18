import { useCallback, useEffect, useState } from 'react'

import {
  assignRole,
  fetchTeam,
  inviteMember as inviteMemberRow,
  removeMember as removeMemberRow,
  resendInvite as resendInviteRow,
  revokeInvite as revokeInviteRow,
  setMemberStatus,
  setPermissions as setPermissionsRow,
} from '@/services/teamService'
import { can as holdsPermission } from '@/utils/team'


//  Loads the workspace roster and runs its writes.

//  `status` drives the page, `busy` locks the dialogs, and `may(permission)` answers
//  the same question the service is about to ask — so a button can be disabled for
//  the right reason rather than failing after a click. The answer comes from the
//  payload's `capabilities`, which `teamService` derived from the actor's membership
//  row: the roster decides, not whatever the session object claims.

//  Each mutator adopts the payload the service returns rather than editing one row
//  locally, because a role change moves several things at once — the capability list,
//  the counts, the assignable options for the next dialog and the audit line — and a
//  locally patched row is exactly the stale copy this app avoids everywhere else.

//  Refusals re-throw with the service's message so the page can show it verbatim:
//  `PermissionError` for a role that does not cover the call, `TeamValidationError`
//  with `fields` for an invitation that is not ready.
 
export function useTeam() {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    let active = true
    setState({ status: 'loading', data: null, error: null })

    fetchTeam()
      .then((data) => active && setState({ status: 'ready', data, error: null }))
      .catch((error) => active && setState({ status: 'error', data: null, error }))

    return () => {
      active = false
    }
  }, [])

  useEffect(() => load(), [load])

  const run = useCallback(async (produce) => {
    setBusy(true)
    try {
      const result = await produce()
      if (result?.members) setState((current) => ({ ...current, status: 'ready', data: result, error: null }))
      return result
    } finally {
      setBusy(false)
    }
  }, [])

  const invite = useCallback((input) => run(() => inviteMemberRow(input)), [run])
  const resend = useCallback((id) => run(() => resendInviteRow(id)), [run])
  const revoke = useCallback((id) => run(() => revokeInviteRow(id)), [run])
  const changeRole = useCallback((id, role) => run(() => assignRole(id, role)), [run])
  const setPermissions = useCallback((id, overrides) => run(() => setPermissionsRow(id, overrides)), [run])
  const setStatus = useCallback((id, status) => run(() => setMemberStatus(id, status)), [run])
  const remove = useCallback((id) => run(() => removeMemberRow(id)), [run])

  const data = state.data
  const capabilities = data?.capabilities ?? []
  return {
    ...state,
    members: data?.members ?? [],
    invites: data?.invites ?? [],
    actor: data?.actor ?? null,
    capabilities,
    stats: data?.stats ?? null,
    activity: data?.activity ?? [],
    roleOptions: data?.roleOptions ?? [],
    inviteRoleOptions: data?.inviteRoleOptions ?? [],
    canInvite: data?.canInvite ?? false,
    canManageTeam: data?.canManageTeam ?? false,
    canRemove: data?.canRemove ?? false,
    scopedOut: data?.scopedOut ?? 0,
    limits: data?.limits ?? [],
    persistedIn: data?.persistedIn ?? null,
    source: data?.source ?? null,
    /** The same answer the service enforces, for a control that should not lie. */
    may: useCallback((permission) => holdsPermission(capabilities, permission), [capabilities]),
    busy,
    reload: load,
    invite,
    resend,
    revoke,
    changeRole,
    setPermissions,
    setStatus,
    remove,
  }
}
