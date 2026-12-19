import { useEffect, useState } from 'react'

import { getSessionSnapshot, onSessionChange } from '@/services/sessionService'


//  The session as React sees it.
//
//  `sessionService` is deliberately React-free every service reads it synchronously
//  so it holds the answer in a module variable and announces changes. This hook is the
//  only place that bridges the two, which keeps `status` out of components: a page asks
//  whether the session is `active`, it never tracks a promise.
//

export function useSession() {
  const [snapshot, setSnapshot] = useState(getSessionSnapshot)

  useEffect(() => {
    // Catch anything that landed between the render above and this subscription.
    setSnapshot(getSessionSnapshot())
    return onSessionChange(setSnapshot)
  }, [])

  return snapshot
}

export default useSession
