import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'

import PageContainer from './PageContainer'
import Sidebar from './Sidebar'
import Topbar from './Topbar'

export default function AppShell() {
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  // Any route change dismisses the mobile drawer.
  useEffect(() => setMobileNavOpen(false), [location.pathname])

  return (
    <div className="min-h-screen bg-base">
      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((value) => !value)}
        mobileOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
      />

      <div
        className={`flex min-h-screen flex-col bg-surface transition-[padding] duration-300 ${
          collapsed ? 'lg:pl-[76px]' : 'lg:pl-64'
        }`}
      >
        <Topbar onMenuClick={() => setMobileNavOpen(true)} />

        <PageContainer />
      </div>
    </div>
  )
}
