import { useCallback, useEffect, useState } from 'react'

import { fetchDashboardSnapshot } from '@/services/dashboardService'


//  Loads the dashboard snapshot for a date range.

//  `status` is what the page renders against: 'loading' shows the skeleton,
//  'error' shows a retry state, 'ready' renders the snapshot. A superseded
//   request can never land on screen because each effect closes over its own
//  `active` flag. Swapping the mock service for Supabase leaves this hook as is.
 
export function useDashboard(range) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    setState({ status: 'loading', data: null, error: null })

    fetchDashboardSnapshot(range)
      .then((data) => active && setState({ status: 'ready', data, error: null }))
      .catch((error) => active && setState({ status: 'error', data: null, error }))

    return () => {
      active = false
    }
  }, [range, attempt])

  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  return { ...state, reload }
}
