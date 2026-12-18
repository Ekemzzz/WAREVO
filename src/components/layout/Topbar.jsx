import { useState } from 'react'
import { Menu } from 'lucide-react'

import GlobalSearch from './GlobalSearch'
import LogoutDialog from './LogoutDialog'
import NotificationDropdown from './NotificationDropdown'
import UserDropdown from './UserDropdown'

export default function Topbar({ onMenuClick }) {
  const [logoutOpen, setLogoutOpen] = useState(false)

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-edge bg-panel/90 px-4 backdrop-blur sm:gap-3 sm:px-6 lg:px-8">
      <button
        onClick={onMenuClick}
        aria-label="Open sidebar"
        className="rounded-lg p-2 text-mute transition-colors hover:bg-white/5 hover:text-ink lg:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>

      <GlobalSearch className="w-52 lg:w-72 xl:w-80" />

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <NotificationDropdown />
        <div className="mx-1 hidden h-6 w-px bg-edge sm:block" />
        <UserDropdown onLogout={() => setLogoutOpen(true)} />
      </div>

      <LogoutDialog open={logoutOpen} onClose={() => setLogoutOpen(false)} />
    </header>
  )
}
