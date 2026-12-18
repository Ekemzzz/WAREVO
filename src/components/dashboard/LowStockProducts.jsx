import { Boxes, ShieldCheck } from 'lucide-react'

import { Button, Card, EmptyState, Thumb } from '@/components/common'
import { cn } from '@/utils/cn'
import { formatCurrencyWhole, formatNumber } from '@/utils/format'

//  Products sitting at or under the reorder point, tightest first.
//  `items` come from the dashboard service; the reorder action is delegated to
//  the caller so this card stays free of side effects.
 
export function LowStockProducts({ items = [], threshold, onRequestPo }) {
  return (
    <Card
      title="Low-Stock Products"
      subtitle={`At or below the reorder point of ${formatNumber(threshold ?? 0)}`}
      bodyClassName="p-3"
    >
      {items.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="Every line is stocked"
          description="Nothing has dropped to the reorder point. Alerts will appear here as stock runs down."
        />
      ) : (
        <ul className="space-y-2">
          {items.map((product) => (
            <li
              key={product.id}
              className="rounded-lg border border-edge/60 bg-base/40 p-3 transition-colors hover:border-warning/50 hover:bg-white/[0.03]"
            >
              <div className="flex items-center gap-3">
                <Thumb name={product.name} category={product.category} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{product.name}</p>
                  <p className="mt-0.5 truncate text-[11px] text-mute">
                    {product.sku}
                    <span className="text-mute/40"> · </span>
                    {product.supplier}
                  </p>
                </div>
                <span
                  className={cn(
                    'shrink-0 rounded-lg px-2 py-1 text-xs font-bold',
                    product.quantity === 0 ? 'bg-danger/15 text-danger' : 'bg-warning/15 text-warning',
                  )}
                  title={`${product.quantity} of ${formatNumber(threshold ?? 0)} reorder point`}
                >
                  {product.quantity === 0 ? 'Out' : `${product.quantity} left`}
                </span>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-3 text-[11px] text-mute">
                <span className="flex items-center gap-1.5">
                  <Boxes className="h-3.5 w-3.5" />
                  {formatCurrencyWhole(product.value)} held ·{' '}
                  {product.gap > 0 ? `+${formatNumber(product.gap)} to reorder` : 'at reorder point'}
                </span>
                <Button variant="ghost" size="sm" onClick={() => onRequestPo?.(product)}>
                  Create PO
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
