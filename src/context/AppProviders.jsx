import { InboxProvider } from '@/context/InboxContext'
import { ToastProvider } from '@/context/ToastContext'
export default function AppProviders({ children }) {
  return (
    <ToastProvider>
      <InboxProvider>{children}</InboxProvider>
    </ToastProvider>
  )
}
