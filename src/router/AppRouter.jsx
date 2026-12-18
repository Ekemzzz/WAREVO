import { Route, Routes } from 'react-router-dom'

import { navigation } from '@/config/navigation'
import AppShell from '@/components/layout/AppShell'
import NotFoundPage from '@/pages/NotFoundPage'

// Routes are generated from the shared navigation config so the sidebar and
//  the router never drift apart. Auth guards wrap pages via ProtectedRoute.
 
export default function AppRouter() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        {navigation.map(({ to, component: Page, end }) => (
          <Route key={to} path={to} end={end} element={<Page />} />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
