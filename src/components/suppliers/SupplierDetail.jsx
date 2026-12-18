import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Boxes,
  Building2,
  ClipboardList,
  History,
  MapPin,
  NotebookPen,
  Package,
  ShoppingBag,
  Truck,
} from 'lucide-react'

import { Avatar, Badge, EmptyState } from '@/components/common'
import { GoodsStatusBadge, MoneyStatusBadge } from '@/components/purchases'
import {
  ContactRoutes,
  DeliveryBadge,
  Figure,
  GapBadges,
  MeterBar,
  SupplierStatusBadge,
  leadTimeStory,
  onTimeStory,
} from './supplierMeta'
import { cn } from '@/utils/cn'
import { formatCurrency, formatDate, formatNumber } from '@/utils/format'
import { SUPPLIER_STATUSES, categoryLabel, countryOf, leadTimeLabel } from '@/utils/suppliers'

// One labelled block of the record. Blank means the record never stated it. 
function DetailBlock({ icon: Icon, title, children, className }) {
  return (
    <div className={cn('rounded-xl border border-edge bg-base/40 px-3.5 py-3', className)}>
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-mute/70">
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {title}
      </p>
      <div className="mt-1.5 text-sm text-ink/85">{children}</div>
    </div>
  )
}

const dash = 'Not recorded'

// The record behind the table row: identity, contact, what they supply, what happened. 
export function SupplierDetail({ row, products = [], history = [], business = null, onOrder }) {
  if (!row) return null

  const lead = leadTimeStory(row)
  const onTime = onTimeStory(row)
  const spec = SUPPLIER_STATUSES[row.status]
  const proven = new Set(row.provenCategories)

  return (
    <div className="space-y-5 text-sm">
      {/* Identity */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-edge bg-card px-4 py-3.5">
        <div className="flex min-w-0 items-start gap-3">
          <Avatar name={row.name} size="lg" tone={row.orderable ? 'teal' : 'neutral'} />
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-ink">{row.name}</h3>
            <p className="mt-0.5 text-xs text-mute">
              {row.businessName?.trim() || 'No business name on file'}
              {row.contact?.trim() ? ` · ${row.contact}` : ''}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <SupplierStatusBadge status={row.status} />
              {row.orders === 0 && <Badge tone="neutral">Never ordered from</Badge>}
              {row.overdueOrders > 0 && (
                <Badge tone="danger">
                  {formatNumber(row.overdueOrders)} order{row.overdueOrders === 1 ? '' : 's'} past due
                </Badge>
              )}
              {!row.reachable && <Badge tone="warning">No contact route</Badge>}
              {row.owed > 0 && (
                <Badge tone="warning">{formatCurrency(row.owed)} owed to them</Badge>
              )}
            </div>
          </div>
        </div>
        <div className="text-right text-xs text-mute/70">
          <p>{business?.name ? `Filed under ${business.name}` : 'No business attached'}</p>
          <p className="mt-1">
            {row.createdAt
              ? `Added ${formatDate(row.createdAt, { dateStyle: 'medium' })}`
              : 'Added before this system dated records'}
          </p>
          <p className="mt-0.5">
            {row.updatedAt
              ? `Last changed ${formatDate(row.updatedAt, { dateStyle: 'medium' })}${row.updatedBy ? ` by ${row.updatedBy}` : ''}`
              : 'Never changed here'}
          </p>
          <Link
            to={`/purchases?q=${encodeURIComponent(row.name)}`}
            className="mt-2 inline-flex items-center gap-1 rounded text-teal-soft transition-colors hover:text-accent-soft"
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Their orders on the register
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Measured figures */}
      <section>
        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-mute/70">
          What the purchase register says
        </h4>
        <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
          <Figure
            label="Orders"
            value={formatNumber(row.orders)}
            sub={`${row.placedOrders} placed · ${row.drafts} draft${row.drafts === 1 ? '' : 's'}${row.cancelledOrders ? ` · ${row.cancelledOrders} cancelled` : ''}`}
          />
          <Figure
            label="Awaiting"
            value={formatNumber(row.awaitingUnits)}
            sub={
              row.openOrders
                ? `${formatNumber(row.openOrders)} order${row.openOrders === 1 ? '' : 's'} short · ${formatCurrency(row.awaitingValue)}`
                : 'nothing outstanding'
            }
            tone={row.overdueOrders ? 'danger' : 'neutral'}
          />
          <Figure
            label="Committed"
            value={formatCurrency(row.spend)}
            sub={`${formatCurrency(row.paid)} paid${row.owed > 0 ? ` · ${formatCurrency(row.owed)} owed` : ''}${row.moneyUnrecorded ? ` · ${row.moneyUnrecorded} with no money on file` : ''}`}
          />
          <Figure
            label="Fulfilment"
            value={row.fulfilment == null ? '—' : `${row.fulfilment}%`}
            sub={`${formatNumber(row.receivedUnits)} of ${formatNumber(row.orderedUnits)} units in`}
            tone={row.fulfilment == null ? 'neutral' : row.fulfilment >= 90 ? 'success' : 'warning'}
          >
            <MeterBar
              value={row.receivedUnits}
              total={row.orderedUnits}
              tone={row.fulfilment == null ? 'info' : row.fulfilment >= 90 ? 'success' : 'warning'}
              className="mt-1.5"
            />
          </Figure>
          <Figure label="On time" value={onTime.headline} sub={onTime.sub} tone={onTime.tone} />
          <Figure label="Lead time" value={lead.headline} sub={lead.sub} tone={lead.tone ?? 'neutral'} />
        </div>
      </section>

      {/* The record itself */}
      <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <DetailBlock icon={Truck} title="Reach them">
          <ContactRoutes row={row} />
          {!row.reachable && <p className="text-xs text-mute/70">{dash}</p>}
        </DetailBlock>

        <DetailBlock icon={MapPin} title="Address">
          {row.address ? (
            <address className="not-italic text-sm leading-5 text-ink/85">
              {row.address.split('\n').filter(Boolean).map((line, index) => (
                <span key={`${line}-${index}`} className="block">
                  {line}
                </span>
              ))}
            </address>
          ) : (
            <p className="text-xs text-mute/70">{dash}</p>
          )}
          {row.address && (
            <p className="mt-1 text-[11px] text-mute/60">
              {countryOf(row.address)
                ? `Country code ${countryOf(row.address)}, it groups the directory’s filters`
                : 'No country code stated'}
            </p>
          )}
        </DetailBlock>

        <DetailBlock icon={Building2} title="They supply">
          <p>{categoryLabel(row.categories)}</p>
          <p className="mt-1.5 flex flex-wrap gap-1">
            {row.categories.length === 0 && <span className="text-xs text-mute/70">{dash}</span>}
            {row.categories.map((name) => (
              <Badge key={name} tone={proven.has(name) ? 'teal' : 'neutral'}>
                {name}
                {!proven.has(name) && ', never ordered'}
              </Badge>
            ))}
          </p>
          {row.provenCategories.length > 0 && (
            <p className="mt-1.5 text-[11px] leading-4 text-mute/60">
              Ordered for {row.provenCategories.join(', ')}, {row.unstatedCategories.length
                ? `${row.unstatedCategories.length} of those sit outside the list above`
                : 'all of it inside the list above'}
            </p>
          )}
        </DetailBlock>
      </section>

      <DetailBlock icon={NotebookPen} title="Notes">
        {row.notes ? (
          <p className="whitespace-pre-line text-sm leading-5 text-ink/85">{row.notes}</p>
        ) : (
          <p className="text-xs text-mute/70">No notes on this supplier yet.</p>
        )}
      </DetailBlock>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-edge bg-card/60 px-3.5 py-3">
        <GapBadges row={row} />
        <p className="text-xs text-mute/60">
          {spec?.hint} Quoted lead time: {leadTimeLabel(row.leadTimeDays).toLowerCase()}.
        </p>
      </div>

      {/* Products supplied */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-mute/70">
            <Boxes className="h-3.5 w-3.5" aria-hidden="true" />
            Products supplied · {formatNumber(products.length)} SKU{products.length === 1 ? '' : 's'}
          </h4>
          <Link
            to={`/products?q=${encodeURIComponent(row.name)}`}
            className="inline-flex items-center gap-1 text-xs text-teal-soft transition-colors hover:text-accent-soft"
          >
            Open the catalog
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>

        {products.length === 0 ? (
          <p className="mt-2 flex items-start gap-2 rounded-xl border border-dashed border-edge bg-base/30 px-3.5 py-3 text-xs leading-5 text-mute">
            <Package className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            No purchase order has ever named {row.name}, so nothing is proven about what they
            supply. {row.categories.length
              ? 'Their stated categories are a claim until an order is raised.'
              : 'Add what they trade in from the edit form.'}
          </p>
        ) : (
          <div className="mt-2 overflow-x-auto rounded-xl border border-edge">
            <table className="w-full text-left text-xs">
              <thead className="bg-base/50 text-mute/80">
                <tr>
                  <th className="px-3 py-2 font-medium">Product</th>
                  <th className="px-3 py-2 text-right font-medium">Orders</th>
                  <th className="px-3 py-2 text-right font-medium">Units</th>
                  <th className="px-3 py-2 text-right font-medium">Last cost</th>
                  <th className="px-3 py-2 text-right font-medium">On hand</th>
                  <th className="px-3 py-2 text-right font-medium">Last ordered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {products.map((product) => (
                  <tr key={product.sku} className="hover:bg-white/[0.03]">
                    <td className="max-w-[16rem] px-3 py-2">
                      <Link
                        to={`/products?q=${encodeURIComponent(product.sku)}`}
                        className="block truncate rounded font-medium text-teal-soft transition-colors hover:text-accent-soft"
                      >
                        {product.name}
                      </Link>
                      <p className="truncate text-[11px] text-mute/70">
                        {product.sku}
                        {product.category ? ` · ${product.category}` : ''}
                        {!product.inCatalog && ' · no longer in the catalog'}
                        {product.cancelled > 0 && ` · ${product.cancelled} on a cancelled order`}
                      </p>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-ink/80">
                      {formatNumber(product.orders)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-ink/80">
                      {formatNumber(product.unitsOrdered)}
                      <span className="text-[11px] text-mute/60"> in {formatNumber(product.unitsReceived)}</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-ink/80">
                      {product.lastCost == null ? '—' : formatCurrency(product.lastCost)}
                      {product.costDrift != null && Math.abs(product.costDrift) >= 0.01 && (
                        <p
                          className={cn(
                            'text-[11px]',
                            product.costDrift > 0 ? 'text-warning' : 'text-success',
                          )}
                        >
                          {product.costDrift > 0 ? 'paid ' : 'saved '}
                          {formatCurrency(Math.abs(product.costDrift))} vs catalog
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-ink/80">
                      {product.inCatalog ? formatNumber(product.onHand) : '—'}
                      {product.stockStatus === 'low' && (
                        <p className="text-[11px] text-warning">low</p>
                      )}
                      {product.stockStatus === 'out' && (
                        <p className="text-[11px] text-danger">out</p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right text-[11px] text-mute/70">
                      {product.lastOrderedAt
                        ? formatDate(product.lastOrderedAt, { dateStyle: 'medium' })
                        : 'Not dated'}
                      <p className="text-mute/60">{product.lastPo}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Purchase history */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-mute/70">
            <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
            Purchase history · {formatNumber(history.length)} order
            {history.length === 1 ? '' : 's'}
          </h4>
          {onOrder && row.orderable && (
            <button
              type="button"
              onClick={() => onOrder(row)}
              className="inline-flex items-center gap-1 rounded-lg border border-edge px-2.5 py-1 text-xs text-mute transition-colors hover:border-teal/60 hover:bg-accent/5 hover:text-ink"
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              Raise an order for {row.name}
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <EmptyState
            icon={ShoppingBag}
            title={`Nothing has been bought from ${row.name}`}
            description="They are on the directory but the register holds no order naming them. Raising the first one starts measuring their deliveries."
          />
        ) : (
          <div className="mt-2 overflow-x-auto rounded-xl border border-edge">
            <table className="w-full text-left text-xs">
              <thead className="bg-base/50 text-mute/80">
                <tr>
                  <th className="px-3 py-2 font-medium">PO</th>
                  <th className="px-3 py-2 text-right font-medium">Total</th>
                  <th className="px-3 py-2 font-medium">Goods</th>
                  <th className="px-3 py-2 font-medium">Money</th>
                  <th className="px-3 py-2 font-medium">Delivery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {history.map((order) => (
                  <tr key={order.id} className="align-top hover:bg-white/[0.03]">
                    <td className="px-3 py-2">
                      <Link
                        to={`/purchases?q=${encodeURIComponent(order.po)}`}
                        className="rounded font-medium text-teal-soft transition-colors hover:text-accent-soft"
                      >
                        {order.po}
                      </Link>
                      <p className="text-[11px] text-mute/70">
                        {order.orderedAt
                          ? formatDate(order.orderedAt, { dateStyle: 'medium' })
                          : 'Not dated'}
                        {order.lines?.length ? ` · ${order.lines.length} line${order.lines.length === 1 ? '' : 's'}` : ''}
                      </p>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <p className="font-medium text-ink/85">{formatCurrency(order.total)}</p>
                      <p className="text-[11px] text-mute/60">{formatNumber(order.units)} units</p>
                    </td>
                    <td className="px-3 py-2">
                      <GoodsStatusBadge status={order.status} />
                      <p className="mt-1 text-[11px] text-mute/60">
                        {formatNumber(order.receivedUnits)} in
                        {order.outstandingUnits > 0 ? ` · ${formatNumber(order.outstandingUnits)} due` : ''}
                      </p>
                    </td>
                    <td className="px-3 py-2">
                      <MoneyStatusBadge status={order.paymentStatus} />
                      {order.paymentStatus !== 'unrecorded' && order.balance > 0 && (
                        <p className="mt-1 text-[11px] text-warning">{formatCurrency(order.balance)} owed</p>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <DeliveryBadge delivery={order.delivery} />
                      {order.expectedAt && (
                        <p className="mt-1 text-[11px] text-mute/60">Promised {order.expected}</p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
