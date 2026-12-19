import { Route, Routes } from 'react-router-dom'

import { navigation } from '@/config/navigation'
import AppShell from '@/components/layout/AppShell'
import LoginPage from '@/pages/LoginPage'
import NotFoundPage from '@/pages/NotFoundPage'


//  Routes are generated from the shared navigation config so the sidebar and
//  the router never drift apart. Auth guards wrap pages via ProtectedRoute.
//
//  `/login` sits outside AppShell on purpose. The shell renders a sidebar, a topbar and a
//  workspace name, and all three answer from a session that a person standing on the sign-in
//  screen does not have yet. It is also absent from `navigation`, so it can never acquire a
//  sidebar entry by accident.

export default function AppRouter() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<AppShell />}>
        {navigation.map(({ to, component: Page, end }) => (
          <Route key={to} path={to} end={end} element={<Page />} />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
