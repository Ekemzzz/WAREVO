import { useCallback, useEffect, useState } from 'react'

import {
  clearRegionalOverrides,
  fetchSettings,
  removeLogo as removeLogoFile,
  requestPasswordReset,
  saveAccount as saveAccountDetails,
  savePreferences,
  saveProfile as saveProfileDetails,
  uploadLogo as uploadLogoFile,
} from '@/services/settingsService'


//  Loads the workspace profile and runs its writes.
 
//  `status` drives the page ('loading' | 'ready' | 'error') and `busy` locks the
//  forms while a save is in flight. Every mutator adopts the payload the service
//  returns rather than patching one field locally: a saved currency changes the
//  figures on half a dozen other screens, and the only version of this state worth
//  showing is the one the seam is now handing out.
 
//  Failures re-throw so the page owns the wording. `SettingsValidationError` arrives
//  with `fields` (a per-input map the form renders under each box) and
//  `PermissionError` with a sentence explaining which role the call needed, the
//   service already decided, and a hook that second-guessed it would be the fourth
//   place to keep the same rule.
 
export function useSettings() {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    let active = true
    setState({ status: 'loading', data: null, error: null })

    fetchSettings()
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
      // `requestPasswordReset` answers with a verdict, not a new profile, so only a
      // real payload replaces the state.
      if (result?.profile) setState((current) => ({ ...current, status: 'ready', data: result, error: null }))
      return result
    } finally {
      setBusy(false)
    }
  }, [])

  const saveProfile = useCallback((patch) => run(() => saveProfileDetails(patch)), [run])
  const saveAccount = useCallback((patch) => run(() => saveAccountDetails(patch)), [run])
  const saveAlertRouting = useCallback((next) => run(() => savePreferences(next)), [run])
  const resetRegional = useCallback(() => run(clearRegionalOverrides), [run])
  const uploadLogo = useCallback((file) => run(() => uploadLogoFile(file)), [run])
  const removeLogo = useCallback(() => run(removeLogoFile), [run])
  const resetPassword = useCallback(() => run(requestPasswordReset), [run])

  const data = state.data
  return {
    ...state,
    profile: data?.profile ?? null,
    regional: data?.regional ?? null,
    logo: data?.logo ?? { src: null, bytes: null, set: false },
    account: data?.account ?? null,
    preferences: data?.preferences ?? {},
    muted: data?.muted ?? [],
    changes: data?.changes ?? [],
    savedAt: data?.savedAt ?? null,
    canManage: data?.canManage ?? false,
    limits: data?.limits ?? [],
    persistedIn: data?.persistedIn ?? null,
    source: data?.source ?? null,
    syncFailure: data?.syncFailure ?? null,
    busy,
    reload: load,
    saveProfile,
    saveAccount,
    saveAlertRouting,
    resetRegional,
    uploadLogo,
    removeLogo,
    resetPassword,
  }
}
