import { Link } from 'react-router-dom'
import { ChevronRight, PackagePlus } from 'lucide-react'

import { Card, EmptyState, StatusBadge, Thumb } from '@/components/common'
import { formatCurrency, formatNumber } from '@/utils/format'


export function RecentlyAddedProducts({ items = [], rangeLabel }) {
  return (
    <Card
      title="Recently Added Products"
      subtitle={
        rangeLabel ? `Newest lines added in the last ${rangeLabel}` : 'Newest lines in the catalog'
      }
      bodyClassName="p-3"
      action={
        <Link
          to="/products"
          className="flex items-center gap-0.5 text-xs font-semibold text-accent transition-colors hover:text-accent-soft"
        >
          View all
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      }
    >
      {items.length === 0 ? (
        <EmptyState
          icon={PackagePlus}
          title="Nothing added in this range"
          description="New products will show up here as soon as they are created in the catalog."
        />
      ) : (
        <ul className="space-y-2">
          {items.map((product) => (
            <li
              key={product.id}
              className="flex items-center gap-3 rounded-lg border border-edge/60 bg-base/40 p-3 transition-colors hover:border-teal/40 hover:bg-white/[0.03]"
            >
              <Thumb name={product.name} category={product.category} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{product.name}</p>
                <p className="mt-0.5 truncate text-[11px] text-mute">
                  {product.category}
                  <span className="text-mute/40"> · </span>
                  {product.sku}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-mute">
                  <span className="rounded-full bg-teal/15 px-1.5 py-0.5 font-medium text-teal-soft">
                    Added {product.added}
                  </span>
                  <span>
                    <span className="font-semibold text-ink/80">{formatNumber(product.ageDays)}</span>{' '}
                    {product.ageDays === 1 ? 'day' : 'days'} on catalog
                  </span>
                </div>
              </div>
              <div className="hidden shrink-0 text-right sm:block">
                <p className="text-sm font-semibold text-ink">
                  {formatCurrency(product.sellingPrice)}
                </p>
                <p className="text-[11px] text-mute">
                  <span className="font-semibold text-ink/80">{formatNumber(product.quantity)}</span>{' '}
                  in stock
                </p>
              </div>
              <StatusBadge status={product.status} className="hidden md:inline-flex" />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
