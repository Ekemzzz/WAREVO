import { motion } from 'framer-motion'
import { Loader2 } from 'lucide-react'

import { Skeleton, SkeletonStatCard } from '@/components/common'

//  One placeholder row: tile, two lines of copy, a chip and an action pair. 
function RowSkeleton() {
  return (
    <div className="flex items-start gap-3 px-4 py-3.5">
      <Skeleton className="h-10 w-10 rounded-lg" />
      <div className="min-w-0 flex-1">
        <Skeleton className="h-3.5 w-2/5" />
        <Skeleton className="mt-2 h-3 w-4/5" />
        <Skeleton className="mt-2 h-2.5 w-1/3" />
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <Skeleton className="h-5 w-20 rounded-full" />
        <Skeleton className="h-8 w-16 rounded-lg" />
      </div>
    </div>
  )
}


//  The loading state for the notification centre.
//   It mirrors what is about to arrive...four count cards, the type strip, then day groups of
//   rows, so the page does not jump when the read lands. No card prints a zero and no row prints
//  a headline while the feed is still being read: an inbox that shows "0 unread" before the query
//  has answered is a claim that nothing needs anybody, which is exactly the wrong thing to guess.
 
export function NotificationSkeleton({ label = 'Reading this business’s alerts…' }) {
  return (
    <div aria-busy="true" aria-live="polite">
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="mb-4 flex items-center gap-2 text-xs text-mute"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-soft" />
        {label}
      </motion.p>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <SkeletonStatCard key={index} />
        ))}
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {['w-28', 'w-24', 'w-32', 'w-40', 'w-36', 'w-20'].map((width) => (
          <Skeleton key={width} className={`h-8 ${width} rounded-full`} />
        ))}
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-edge bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-edge px-5 py-4">
          <div>
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="mt-2 h-3 w-44" />
          </div>
          <Skeleton className="h-8 w-28 rounded-lg" />
        </div>
        {[0, 1, 2].map((group) => (
          <div key={group}>
            <div className="bg-white/[0.02] px-4 py-2.5">
              <Skeleton className="h-2.5 w-16" />
            </div>
            <div className="divide-y divide-edge">
              <RowSkeleton />
              <RowSkeleton />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export default NotificationSkeleton
