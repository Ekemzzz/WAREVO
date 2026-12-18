import { Link } from 'react-router-dom'
import { ChevronRight, Trophy } from 'lucide-react'

import { Card, EmptyState, Thumb } from '@/components/common'
import { formatNumber } from '@/utils/format'


//   Top movers list (Step 3): light product tiles, variant badges, sold counts.
//  `items` = [{ name, category, variants, sold, stock }] tallied from sales.
 
export function BestSellersCard({ items = [], rangeLabel, emptyHint }) {
  return (
    <Card
      title="Best Selling Products"
      subtitle={
        rangeLabel ? `Units sold in the last ${rangeLabel}` : 'Top movers by units sold'
      }
      bodyClassName="p-3"
      action={
        <Link
          to="/sales"
          className="flex items-center gap-0.5 text-xs font-semibold text-accent transition-colors hover:text-accent-soft"
        >
          View More
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      }
    >
      {items.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="No sales in this range"
          description={
            emptyHint ?? 'Widen the date range to see your top movers, or they appear here after a sale.'
          }
        />
      ) : (
        <ul className="space-y-2">
          {items.map((product) => (
            <li
              key={product.sku ?? product.name}
              className="flex items-center gap-3 rounded-lg border border-edge/60 bg-base/40 p-3 transition-colors hover:border-teal/40 hover:bg-white/[0.03]"
            >
              <Thumb name={product.name} category={product.category} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{product.name}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-mute">
                  {product.variants > 0 && (
                    <span className="rounded-full bg-teal/15 px-1.5 py-0.5 font-medium text-teal-soft">
                      {formatNumber(product.variants)} variants
                    </span>
                  )}
                  <span>{product.category}</span>
                  <span className="text-mute/40">·</span>
                  <span>
                    <span className="font-semibold text-ink/80">{formatNumber(product.sold)}</span>{' '}
                    sold
                  </span>
                  <span className="text-mute/40">·</span>
                  <span>
                    <span className="font-semibold text-ink/80">{formatNumber(product.stock)}</span>{' '}
                    in stock
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
