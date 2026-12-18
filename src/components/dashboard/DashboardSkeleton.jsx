import { Skeleton, SkeletonCard, SkeletonStatCard } from '@/components/common'


export function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard">
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <SkeletonStatCard key={index} />
        ))}
      </section>

      <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SkeletonCard chart className="lg:col-span-2" />
        <SkeletonCard lines={5} />
      </section>

      <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SkeletonCard chart className="lg:col-span-2" />
        <SkeletonCard lines={4} />
      </section>

      <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SkeletonCard lines={4} className="lg:col-span-2" />
        <SkeletonCard lines={4} />
      </section>

      <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SkeletonCard lines={5} className="lg:col-span-2" />
        <SkeletonCard lines={5} />
      </section>

      <section className="mt-6 rounded-xl border border-edge bg-card">
        <div className="border-b border-edge px-5 py-4">
          <Skeleton className="h-3.5 w-24" />
        </div>
        <div className="space-y-2 p-4">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-11 w-full rounded-lg" />
          ))}
        </div>
      </section>
    </div>
  )
}
