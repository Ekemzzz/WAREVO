import { cn } from '@/utils/cn'


//  Neutral placeholder block for data that is still loading. Sized by the caller, 
//  so a skeleton mirrors the layout it stands in for.
 
export function Skeleton({ className, ...props }) {
  return (
    <span
      aria-hidden="true"
      className={cn('block animate-pulse rounded-md bg-white/[0.07]', className)}
      {...props}
    />
  )
}

/** Skeleton for a KPI card — same shape as StatCard. */
export function SkeletonStatCard() {
  return (
    <div className="overflow-hidden rounded-xl border border-edge bg-card p-5">
      <Skeleton className="h-9 w-9 rounded-lg" />
      <Skeleton className="mt-4 h-7 w-24" />
      <Skeleton className="mt-2 h-3 w-20" />
    </div>
  )
}

/**
 * Skeleton for a record table: a toolbar row, a header rule and `rows` dense
 * lines. Column widths are fixed so the block still reads as one table.
 */
export function SkeletonTable({ rows = 8, columns = 6, className }) {
  const widths = ['w-40', 'w-24', 'w-28', 'w-16', 'w-20', 'w-24', 'w-16', 'w-20']
  return (
    <div
      aria-hidden="true"
      className={cn('overflow-hidden rounded-xl border border-edge bg-card', className)}
    >
      <div className="flex items-center gap-2 border-b border-edge px-4 py-3">
        <Skeleton className="h-9 w-full max-w-xs rounded-lg" />
        <Skeleton className="h-9 w-32 rounded-lg" />
        <Skeleton className="h-9 w-32 rounded-lg" />
      </div>
      <div className="space-y-px">
        <div className="flex items-center gap-4 bg-white/[0.02] px-4 py-3">
          {Array.from({ length: columns }, (_, index) => (
            <Skeleton key={index} className={cn('h-2.5', widths[index % widths.length])} />
          ))}
        </div>
        {Array.from({ length: rows }, (_, rowIndex) => (
          <div
            key={rowIndex}
            className="flex items-center gap-4 px-4 py-3.5"
            style={{ opacity: 1 - rowIndex * 0.07 }}
          >
            <Skeleton className="h-10 w-10 rounded-xl" />
            {Array.from({ length: columns - 1 }, (_, index) => (
              <Skeleton
                key={index}
                className={cn('h-3', widths[(index + rowIndex) % widths.length])}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Skeleton for a chart or list card, with the header rule kept for rhythm. */
export function SkeletonCard({ lines = 3, chart = false, className }) {
  return (
    <div className={cn('rounded-xl border border-edge bg-card', className)}>
      <div className="flex items-center justify-between gap-3 border-b border-edge px-5 py-4">
        <div>
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="mt-2 h-3 w-44" />
        </div>
        <Skeleton className="h-7 w-20" />
      </div>
      <div className="p-5">
        {chart ? (
          <div className="flex h-56 items-end gap-3 px-2">
            {[48, 72, 36, 88, 60, 94, 44, 70].map((height, index) => (
              <Skeleton
                key={index}
                className="flex-1 rounded-t-md"
                style={{ height: `${height}%` }}
              />
            ))}
          </div>
        ) : (
          <ul className="space-y-3">
            {Array.from({ length: lines }, (_, index) => (
              <li key={index} className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-lg" />
                <span className="min-w-0 flex-1">
                  <Skeleton className="h-3.5 w-2/5" />
                  <Skeleton className="mt-2 h-3 w-1/4" />
                </span>
                <Skeleton className="h-6 w-14 rounded-full" />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
