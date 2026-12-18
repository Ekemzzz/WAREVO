import { useCallback, useEffect, useState } from 'react'

import { fetchReports } from '@/services/reportsService'


//  Loads the report snapshot for one period and one set of filters.

//  `status` drives the page: 'loading' shows the skeleton, 'error' shows a retry state
//  and never a zero, 'ready' renders the snapshot. The query is an object, so it is
//  serialised for the effect key, otherwise every render would hand `useEffect` a fresh
//  reference and the report would re-read itself forever.
 
//  Reports are read-only. There is nothing to write here, so no `busy` flag and no
//  mutators: the refresh button calls `reload`, which re-runs the same query and lands a
//  snapshot that includes whatever has been posted since. Keeping the period and the
//   filters in the page's state (rather than in the hook) is what makes the URL shareable
//  later without this hook changing shape.
 
export function useReports(query = {}) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [attempt, setAttempt] = useState(0)
  const key = JSON.stringify(query)

  useEffect(() => {
    let active = true
    setState({ status: 'loading', data: null, error: null })

    fetchReports(JSON.parse(key))
      .then((data) => active && setState({ status: 'ready', data, error: null }))
      .catch((error) => active && setState({ status: 'error', data: null, error }))

    return () => {
      active = false
    }
  }, [key, attempt])

  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  return { ...state, reload }
}
