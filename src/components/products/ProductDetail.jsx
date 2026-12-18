import { Link } from 'react-router-dom'
import {
  ArrowLeftRight,
  Boxes,
  CircleDollarSign,
  History,
  Lock,
} from 'lucide-react'

import { Badge, StatusBadge, Thumb } from '@/components/common'
import {
  BalanceShift,
  MovementQuantity,
  movementIcon,
  movementMeta,
} from '@/components/movements'
import { MOVEMENT_TYPES } from '@/utils/movements'
import { formatDate, formatCurrency, formatNumber } from '@/utils/format'

function Figure({ label, value, hint, tone = 'default' }) {
  return (
    <div className="rounded-xl border border-edge bg-base/50 px-3 py-2.5">
      <p className="text-[11px] uppercase tracking-wider text-mute/70">{label}</p>
      <p
        className={
          tone === 'danger'
            ? 'mt-1 text-lg font-semibold text-danger'
            : tone === 'accent'
              ? 'mt-1 text-lg font-semibold text-accent-soft'
              : 'mt-1 text-lg font-semibold text-ink'
        }
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-mute/70">{hint}</p>}
    </div>
  )
}

export function ProductDetail({ product, insight, ledger = [], days = 30 }) {
  if (!product) return null

  const held = product.quantity * product.costPrice
  const retail = product.quantity * product.sellingPrice
  const margin =
    product.sellingPrice > 0
      ? ((product.sellingPrice - product.costPrice) / product.sellingPrice) * 100
      : null
  const gap = Math.max(0, (product.reorderPoint ?? 0) - product.quantity)
  const sold = insight?.sold ?? 0
  const priorSold = insight?.priorSold ?? 0
  const movement = sold - priorSold
  const idle = !insight && product.quantity > 0

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-4">
        <Thumb
          name={product.name}
          category={product.category}
          src={product.image || undefined}
          size="xl"
          className="border border-edge"
        />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-ink">{product.name}</h3>
          <p className="mt-0.5 text-sm text-mute">
            {product.sku}
            {product.variant ? ` · ${product.variant}` : ''}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge status={product.status} />
            <Badge tone="neutral">{product.category}</Badge>
            <Badge tone="teal">{product.warehouse}</Badge>
            {product.variants > 0 && <Badge tone="accent">{product.variants} variants</Badge>}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Figure
          label="Available"
          value={formatNumber(product.quantity)}
          hint={product.quantity === 0 ? 'Nothing to sell' : `at or under ${product.reorderPoint} flags low`}
          tone={product.quantity === 0 ? 'danger' : 'default'}
        />
        <Figure
          label="Min. threshold"
          value={formatNumber(product.reorderPoint)}
          hint={gap > 0 ? `${gap} units short` : 'Covered'}
          tone={gap > 0 ? 'danger' : 'default'}
        />
        <Figure
          label="Value at cost"
          value={formatCurrency(held)}
          hint={`${formatNumber(product.quantity)} × ${formatCurrency(product.costPrice)}`}
        />
        <Figure
          label="Retail value"
          value={formatCurrency(retail)}
          hint={margin == null ? undefined : `${margin.toFixed(0)}% margin`}
          tone="accent"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-edge bg-base/50 p-4">
          <p className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-mute/70">
            <CircleDollarSign className="h-3.5 w-3.5" />
            Sell-through · last {days} days
          </p>
          {sold > 0 || priorSold > 0 ? (
            <>
              <p className="mt-2 text-lg font-semibold text-ink">
                {formatNumber(sold)} units
                <span className="ml-2 text-sm font-medium text-mute">
                  {formatCurrency(insight?.revenue ?? 0)}
                </span>
              </p>
              <p className="mt-1 text-xs text-mute/80">
                {priorSold > 0
                  ? `${formatNumber(priorSold)} in the ${days} days before · ${
                      movement >= 0 ? '+' : '−'
                    }${formatNumber(Math.abs(movement))} units`
                  : `No sales in the ${days} days before`}
                {insight?.lastSold ? ` · last sold ${insight.lastSold}` : ''}
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-mute">
              {idle ? 'No sales recorded yet for this SKU.' : 'Nothing in stock and nothing sold.'}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-edge bg-base/50 p-4">
          <p className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-mute/70">
            <Boxes className="h-3.5 w-3.5" />
            Pricing
          </p>
          <dl className="mt-2 space-y-1.5 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-mute">Cost price</dt>
              <dd className="text-ink/90">{formatCurrency(product.costPrice)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-mute">Selling price</dt>
              <dd className="font-medium text-ink">{formatCurrency(product.sellingPrice)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-mute">Profit per unit</dt>
              <dd className={product.sellingPrice >= product.costPrice ? 'text-accent-soft' : 'text-danger'}>
                {formatCurrency(product.sellingPrice - product.costPrice)}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div>
        <p className="text-[11px] uppercase tracking-wider text-mute/70">Description</p>
        <p className="mt-1.5 text-sm leading-6 text-mute">
          {product.description || 'No description saved for this SKU yet.'}
        </p>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-mute/70">
            <History className="h-3.5 w-3.5" />
            Stock ledger · last {ledger.length} {ledger.length === 1 ? 'entry' : 'entries'}
          </p>
          <Link
            to={`/stock-movements?q=${encodeURIComponent(product.sku)}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-soft hover:underline"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            All entries and filters
          </Link>
        </div>
        {ledger.length > 0 ? (
          <ul className="mt-2 divide-y divide-edge/60 overflow-hidden rounded-xl border border-edge">
            {ledger.map((entry) => {
              const Icon = movementIcon(entry.type)
              const label = MOVEMENT_TYPES[entry.type]?.label ?? entry.type
              return (
                <li key={entry.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                  <span className={`shrink-0 ${movementMeta[entry.type]?.text ?? 'text-mute'}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="text-ink/85">{label}</span>
                    <span className="ml-2 text-xs text-mute/70">
                      {entry.ref} · {entry.location || 'Unspecified location'}
                    </span>
                    {entry.system && (
                      <Badge tone="neutral" className="ml-2 align-middle">
                        System
                      </Badge>
                    )}
                    <span className="block truncate text-xs text-mute/60" title={entry.reason}>
                      {entry.reason}
                    </span>
                  </span>
                  <span className="hidden shrink-0 text-xs text-mute/70 sm:block">
                    {formatDate(entry.at, { month: 'short', day: '2-digit' })}
                  </span>
                  <span className="w-20 shrink-0 text-right">
                    <BalanceShift row={entry} className="text-xs" />
                  </span>
                  <span className="w-14 shrink-0 text-right">
                    <MovementQuantity row={entry} className="text-xs justify-end" />
                  </span>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="mt-1.5 text-sm text-mute">
            Nothing has been logged against this SKU yet. Stock only changes through a
            recorded movement.
          </p>
        )}
        <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-mute/70">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>
            The on-hand figure above is the running total of these entries, it cannot be typed
            in anywhere.
          </span>
        </p>
      </div>
    </div>
  )
}
