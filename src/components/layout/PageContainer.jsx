import { AnimatePresence, motion } from 'framer-motion'
import { Outlet, useLocation } from 'react-router-dom'

import ProtectedRoute from '@/router/ProtectedRoute'


// The flexible content area of the shell: it owns page padding, the auth seam
//  and the shared route transition, so individual pages never repeat it.
export default function PageContainer() {
  const location = useLocation()

  return (
    <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
      <ProtectedRoute>
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </ProtectedRoute>
    </main>
  )
}
