import { createContext, useContext, useMemo } from 'react'

import { useNotifications } from '@/hooks/useNotifications'
import { needsAttention } from '@/utils/notifications'

const InboxContext = createContext(null)
export function InboxProvider({ children }) {
  const inbox = useNotifications()

  const value = useMemo(() => {
    const attention = inbox.rows.filter(needsAttention)
    return {
      ...inbox,
      items: inbox.rows,
      attention,
      recent: attention.slice(0, 4),
    }
  }, [inbox])

  return <InboxContext.Provider value={value}>{children}</InboxContext.Provider>
}

export function useInbox() {
  const context = useContext(InboxContext)
  if (!context) throw new Error('useInbox must be used inside <InboxProvider>')
  return context
}
