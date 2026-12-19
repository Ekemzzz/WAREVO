import { AnimatePresence, motion } from 'framer-motion'
import { Outlet, useLocation } from 'react-router-dom'

import ProtectedRoute from '@/router/ProtectedRoute'


// The flexible content area of the shell: it owns page padding, the auth seam
//  and the shared route transition, so individual pages never repeat it.
export default function PageContainer() {
  const location = useLocation()

  return (
    // min-w-0 is what keeps this column honest. A flex item refuses to shrink below its
    // widest content by default, so one element drawn wide on the desktop — a chart that
    // measured a 1400px row, a table that was given a minimum width — used to stretch
    // every heading, button and card on a phone to that same width. This clamp makes the
    // column follow the viewport, and anything wider than it overflows on its own.
    <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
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
