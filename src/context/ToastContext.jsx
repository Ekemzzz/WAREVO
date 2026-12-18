import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'

import { cn } from '@/utils/cn'

const ToastContext = createContext(null)

const toneConfig = {
  success: { icon: CheckCircle2, classes: 'text-accent', ring: 'border-l-accent' },
  info: { icon: Info, classes: 'text-teal-soft', ring: 'border-l-teal' },
  warning: { icon: AlertTriangle, classes: 'text-warning', ring: 'border-l-warning' },
  danger: { icon: XCircle, classes: 'text-danger', ring: 'border-l-danger' },
}

// App-wide toast host. Providers live in AppProviders so later steps can add
//  auth/toast without touching main.jsx.
 
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const push = useCallback(
    ({ title, description, tone = 'success', duration = 3600 }) => {
      const id = crypto.randomUUID()
      setToasts((current) => [...current, { id, title, description, tone }])
      setTimeout(() => dismiss(id), duration)
      return id
    },
    [dismiss],
  )

  const value = useMemo(() => ({ push, dismiss }), [push, dismiss])

  return (
    <ToastContext.Provider value={value}>
      {children}

      {/* A live region has to exist before the first message arrives, or a screen
          reader never announces it. The host div is therefore always mounted. */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const config = toneConfig[toast.tone] ?? toneConfig.info
            const Icon = config.icon
            return (
              <motion.div
                key={toast.id}
                layout
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: 24, scale: 0.96 }}
                transition={{ type: 'spring', duration: 0.34, bounce: 0.14 }}
                className={cn(
                  'pointer-events-auto flex items-start gap-3 rounded-xl border border-l-4 border-edge bg-card px-4 py-3 shadow-xl shadow-black/40',
                  config.ring,
                )}
              >
                <Icon className={cn('mt-0.5 h-4.5 w-4.5 shrink-0', config.classes)} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{toast.title}</p>
                  {toast.description && (
                    <p className="mt-0.5 text-xs leading-5 text-mute">{toast.description}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(toast.id)}
                  aria-label="Dismiss notification"
                  className="rounded-md p-1 text-mute transition-colors hover:bg-white/5 hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

// Returns { push }. Call `push({ title, description, tone })` after an action. 
export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used inside <ToastProvider>')
  return context
}
