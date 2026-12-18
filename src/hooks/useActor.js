import { useCallback, useEffect, useMemo, useState } from 'react'

import { onSettingsChange } from '@/services/settingsService'
import { getActor, onTeamChange } from '@/services/teamService'
import { getBusinessId } from '@/services/sessionService'
import { can } from '@/utils/team'


//  The membership row that answers for this session, and what it holds.

//  `teamService.getActor()` is a synchronous read of the roster, matched on the address the
//  session carries — the auth provider's email when there is one, the account details this
//  workspace has otherwise. Nothing here decides access: the same capabilities are what
//  `teamService` refuses a write with and what the row level policies check in PostgreSQL.
//  This hook exists so a header, a route guard or the account card can *say* what the row
//  says instead of quoting the display name typed into the mock session object.

export function useActor() {
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const bump = () => setRevision((value) => value + 1)
    const offTeam = onTeamChange(bump)
    const offSettings = onSettingsChange(bump)
    return () => {
      offTeam?.()
      offSettings?.()
    }
  }, [])

  const businessId = getBusinessId()
  const actor = useMemo(() => getActor(), [businessId, revision])
  const capabilities = actor?.capabilities ?? []

  return {
    businessId,
    actor,
    capabilities,
    /** The same question the service asks, answered from the row rather than the session. */
    may: useCallback((permission) => can(capabilities, permission), [capabilities]),
  }
}
