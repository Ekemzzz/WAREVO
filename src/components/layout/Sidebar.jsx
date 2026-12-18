import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Box, ChevronLeft, LogOut } from 'lucide-react'

import { APP_NAME, APP_TAGLINE } from '@/config/constants'
import { primaryNav, secondaryNav } from '@/config/navigation'
import { useInbox } from '@/context/InboxContext'
import { isSupabaseConfigured } from '@/lib/supabase'
import { cn } from '@/utils/cn'
import LogoutDialog from './LogoutDialog'
import { NavAction, NavGroupLabel, NavItem } from './NavItem'

function SidebarBrand({ collapsed, onToggle, showToggle }) {
  return (
    <div className={cn('flex items-center gap-3 px-4 py-5', collapsed && 'justify-center px-3')}>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
        <Box className="h-5 w-5" />
      </div>
      {!collapsed && (
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold tracking-[0.18em] text-ink">{APP_NAME}</p>
          <p className="truncate text-[10px] text-mute">{APP_TAGLINE}</p>
        </div>
      )}
      {showToggle && (
        <button
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-full border border-edge bg-base text-mute transition-colors hover:text-ink lg:flex"
        >
          <ChevronLeft
            className={cn('h-4 w-4 transition-transform duration-300', collapsed && 'rotate-180')}
          />
        </button>
      )}
    </div>
  )
}

function SidebarBody({ collapsed = false, onToggle, showToggle, onNavigate }) {
  const { unreadCount } = useInbox()
  const [logoutOpen, setLogoutOpen] = useState(false)

  // The active route count is injected so the badge can never drift from the inbox.
  const items = primaryNav.map((item) =>
    item.to === '/notifications' ? { ...item, badge: unreadCount || undefined } : item,
  )

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <SidebarBrand collapsed={collapsed} onToggle={onToggle} showToggle={showToggle} />

      <nav
        aria-label="Main"
        className="flex-1 space-y-1 overflow-y-auto px-3 pb-4"
      >
        <NavGroupLabel collapsed={collapsed} className="pt-2">
          Menu
        </NavGroupLabel>
        {items.map((item) => (
          <NavItem key={item.to} item={item} collapsed={collapsed} onNavigate={onNavigate} />
        ))}

        <NavGroupLabel collapsed={collapsed}>General</NavGroupLabel>
        {secondaryNav.map((item) => (
          <NavItem key={item.to} item={item} collapsed={collapsed} onNavigate={onNavigate} />
        ))}

        {/* Sign-out is confirmed here; the session itself arrives with auth. */}
        <NavAction
          icon={LogOut}
          label="Log Out"
          tone="danger"
          collapsed={collapsed}
          onClick={() => {
            onNavigate?.()
            setLogoutOpen(true)
          }}
        />
      </nav>

      <div className={cn('border-t border-edge px-4 py-3', collapsed && 'px-3')}>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'h-2 w-2 shrink-0 rounded-full',
              isSupabaseConfigured ? 'bg-success' : 'bg-warning',
            )}
          />
          {!collapsed && (
            <p className="truncate text-[11px] text-mute">
              {isSupabaseConfigured
                ? 'Supabase connected'
                : 'Demo mode, Supabase not configured'}
            </p>
          )}
        </div>
      </div>

      <LogoutDialog open={logoutOpen} onClose={() => setLogoutOpen(false)} />
    </div>
  )
}

// Fixed dark sidebar: collapsible on desktop, animated drawer on mobile. 
export default function Sidebar({ collapsed, onToggle, mobileOpen, onClose }) {
  useEffect(() => {
    if (!mobileOpen) return undefined
    const onKeyDown = (event) => event.key === 'Escape' && onClose?.()
    window.addEventListener('keydown', onKeyDown)
    document.body.classList.add('overflow-hidden')
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.classList.remove('overflow-hidden')
    }
  }, [mobileOpen, onClose])

  return (
    <>
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 76 : 256 }}
        transition={{ type: 'spring', stiffness: 260, damping: 30 }}
        className="fixed inset-y-0 left-0 z-40 hidden border-r border-edge bg-panel lg:block"
      >
        <SidebarBody collapsed={collapsed} onToggle={onToggle} showToggle />
      </motion.aside>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              className="fixed inset-0 z-40 bg-black/60 lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Main navigation"
              className="fixed inset-y-0 left-0 z-50 w-64 border-r border-edge bg-panel lg:hidden"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', duration: 0.35, bounce: 0.15 }}
            >
              <SidebarBody onNavigate={onClose} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  )
}
