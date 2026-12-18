import { useCallback, useEffect, useRef, useState } from 'react'

import {
  fetchNotifications,
  markAllRead as markEveryRead,
  markRead as markOneRead,
  markUnread as markOneUnread,
  subscribeToNotifications,
} from '@/services/notificationsService'


//  Loads the business's notification feed and runs its acknowledgements.
 
//  `status` drives the page ('loading' | 'ready' | 'error'); `busy` covers a write in
//  flight so the buttons lock while a mark is being saved. The payload carries its own
//  counts (`stats`), its per-type `facets`, its `routing` (what the alert preferences are
//  holding back) and its `limits`, so the cards, the chips and the disclosures all quote
//   the same read — no figure is kept twice.
 
//  A new alert reaches the screen without a reload: `subscribeToNotifications` is
//  Supabase Realtime when the project is configured and the service's own emitter in
//  demo mode. The refresh is debounced, because a multi-line goods receipt posts one
//  movement per line and the inbox is a single list.

//  A failed refresh keeps the rows on screen and surfaces the error rather than
//  clearing the inbox: stale figures beat an empty panel that claims nothing needs
//  anybody, and the page says which of the two it is showing.

export function useNotifications() {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [busy, setBusy] = useState(false)
  const timer = useRef(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const load = useCallback(() => {
    setState({ status: 'loading', data: null, error: null })
    return fetchNotifications()
      .then((data) => {
        if (mounted.current) setState({ status: 'ready', data, error: null })
        return data
      })
      .catch((error) => {
        if (mounted.current) setState({ status: 'error', data: null, error })
        throw error
      })
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const refresh = useCallback(() => {
    return fetchNotifications()
      .then((data) => {
        if (mounted.current) setState((current) => ({ ...current, status: 'ready', data, error: null }))
        return data
      })
      .catch((error) => {
        if (mounted.current) setState((current) => ({ ...current, error }))
        return null
      })
  }, [])

  useEffect(() => {
    const stop = subscribeToNotifications(() => {
      if (timer.current) return
      timer.current = setTimeout(() => {
        timer.current = null
        refresh()
      }, 400)
    })
    return () => {
      stop()
      if (timer.current) {
        clearTimeout(timer.current)
        timer.current = null
      }
    }
  }, [refresh])

  /**
   * Writes through the service and adopts the payload it returns. Re-reading the
   * whole feed from the answer, rather than patching one row in local state, is
   * what keeps the bell, the badge and the table on the same figure.
   */
  const run = useCallback(
    async (produce) => {
      setBusy(true)
      try {
        const result = await produce()
        if (mounted.current && result?.rows) {
          setState((current) => ({ ...current, status: 'ready', data: result, error: null }))
        }
        return result
      } finally {
        setBusy(false)
      }
    },
    [],
  )

  const markRead = useCallback((id) => run(() => markOneRead(id)), [run])
  const markUnread = useCallback((id) => run(() => markOneUnread(id)), [run])
  const markAllRead = useCallback(() => run(markEveryRead), [run])

  const data = state.data
  return {
    ...state,
    rows: data?.rows ?? [],
    history: data?.history ?? [],
    stats: data?.stats ?? null,
    facets: data?.facets ?? { types: [] },
    routing: data?.routing ?? null,
    limits: data?.limits ?? [],
    source: data?.source ?? null,
    live: data?.live ?? null,
    persistedIn: data?.persistedIn ?? null,
    unreadCount: data?.stats?.unread ?? 0,
    busy,
    reload: load,
    refresh,
    markRead,
    markUnread,
    markAllRead,
  }
}
