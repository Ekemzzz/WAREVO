import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronRight,
  PackagePlus,
  Receipt,
  ShoppingCart,
  Timeline,
  Truck,
} from 'lucide-react'

import { Card, EmptyState } from '@/components/common'
import { cn } from '@/utils/cn'

const activityConfig = {
  'stock-in': { icon: PackagePlus, classes: 'bg-accent/10 text-accent' },
  sale: { icon: Receipt, classes: 'bg-teal/10 text-teal-soft' },
  purchase: { icon: ShoppingCart, classes: 'bg-sky-500/10 text-sky-400' },
  adjustment: { icon: ArrowLeftRight, classes: 'bg-white/5 text-mute' },
  alert: { icon: AlertTriangle, classes: 'bg-warning/10 text-warning' },
  supplier: { icon: Truck, classes: 'bg-violet-500/10 text-violet-400' },
}

// Clean timeline of recent inventory actions, filtered to the active range. 
export function RecentActivity({ items = [], rangeLabel }) {
  return (
    <Card
      title="Recent Activities"
      subtitle={
        rangeLabel ? `Warehouse actions in the last ${rangeLabel}` : 'Latest actions across your warehouse'
      }
      bodyClassName="p-0"
      action={
        <Link
          to="/stock-movements"
          className="flex items-center gap-0.5 text-xs font-semibold text-accent transition-colors hover:text-accent-soft"
        >
          View all
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      }
    >
      {items.length === 0 ? (
        <div className="p-4">
          <EmptyState
            icon={Timeline}
            title="No activity in this range"
            description="Stock receipts, sales and adjustments will be listed here as they happen."
          />
        </div>
      ) : (
        <ul className="divide-y divide-edge">
          {items.map((activity) => {
            const config = activityConfig[activity.type] ?? activityConfig.adjustment
            const Icon = config.icon
            return (
              <li
                key={activity.id}
                className="flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-white/[0.03]"
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                    config.classes,
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-5 text-ink">{activity.text}</p>
                  <p className="mt-0.5 text-xs text-mute/70">
                    {activity.meta} · <span className="text-mute/50">{activity.time}</span>
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
