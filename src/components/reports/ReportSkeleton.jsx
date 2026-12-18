import { motion } from 'framer-motion'
import { Loader2 } from 'lucide-react'

import { SkeletonCard, SkeletonStatCard, SkeletonTable } from '@/components/common'


//  The loading state for a report read.

//  It mirrors the layout it stands in for — four headline cards, the dial row, two chart blocks,
//  one table — so the page does not jump when the figures arrive. Nothing here shows a number:
//  a report that is still loading must not print a zero that could be read as a measurement.
 

export function ReportSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite">
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="mb-4 flex items-center gap-2 text-xs text-mute"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-soft" />
        Reading the registers for this period…
      </motion.p>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <SkeletonStatCard key={index} />
        ))}
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <SkeletonCard className="xl:col-span-2" />
        <SkeletonCard lines={4} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <SkeletonCard className="xl:col-span-2" chart />
        <SkeletonCard lines={5} />
      </div>

      <SkeletonTable className="mt-4" rows={6} columns={6} />
    </div>
  )
}
