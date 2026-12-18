import {
  Ban,
  CircleCheckBig,
  Eye,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  TriangleAlert,
} from 'lucide-react'

import { Avatar, Badge, Card, Dropdown, DropdownItem } from '@/components/common'
import { SupplierStatusBadge, leadTimeStory, onTimeStory } from './supplierMeta'
import { formatCurrencyWhole, formatNumber } from '@/utils/format'
import { SUPPLIER_STATUSES, placeLabel } from '@/utils/suppliers'

/** One labelled figure on the tile. */
function Stat({ label, value, sub, tone }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] uppercase tracking-wider text-mute/70">{label}</p>
      <p
        className={
          tone === 'danger'
            ? 'mt-0.5 truncate text-sm font-semibold text-danger'
            : tone === 'warning'
              ? 'mt-0.5 truncate text-sm font-semibold text-warning'
              : 'mt-0.5 truncate text-sm font-semibold text-ink'
        }
      >
        {value}
      </p>
      {sub && <p className="truncate text-[11px] text-mute/70">{sub}</p>}
    </div>
  )
}


//  Directory tile for one supplier.
 
//  Presentational like CategoryCard: `orders`, `awaitingUnits`, `spend`, `owed`,
//   `onTimeRate` and the rest arrive already measured by suppliersService from the
//  purchase register, so a tile and the table row and the Purchases page all read the
//  same numbers. The tile owns markup and the actions the page hands it, including the
//  deactivate/reactivate toggle that makes deletion unnecessary.
 
export function SupplierCard({
  row,
  onOpen,
  onEdit,
  onOrder,
  onDelete,
  onSetStatus,
}) {
  const lead = leadTimeStory(row)
  const onTime = onTimeStory(row)
  const spec = SUPPLIER_STATUSES[row.status]
  const proven = new Set(row.provenCategories)

  return (
    <Card bodyClassName="p-5" className="relative overflow-hidden transition-colors hover:border-teal/40">
      <span
        className={
          row.overdueOrders > 0
            ? 'absolute inset-x-0 top-0 h-[3px] bg-danger/60'
            : row.orderable
              ? 'absolute inset-x-0 top-0 h-[3px] bg-teal/50'
              : 'absolute inset-x-0 top-0 h-[3px] bg-white/[0.06]'
        }
      />

      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <Avatar name={row.name} size="lg" tone={row.orderable ? 'teal' : 'neutral'} />
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onOpen?.(row)}
              className="block max-w-full truncate rounded text-left text-sm font-semibold text-ink transition-colors hover:text-teal-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
            >
              {row.name}
            </button>
            <p className="mt-0.5 truncate text-xs text-mute">
              {row.businessName?.trim() || 'No business name on file'}
            </p>
            <p className="mt-0.5 truncate text-xs text-mute/70">{placeLabel(row)}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <SupplierStatusBadge status={row.status} />
              {row.orders === 0 && <Badge tone="neutral">Never ordered</Badge>}
              {row.overdueOrders > 0 && (
                <Badge tone="danger">
                  <TriangleAlert className="h-3 w-3" />
                  {formatNumber(row.overdueOrders)} past due
                </Badge>
              )}
              {!row.reachable && <Badge tone="warning">No contact route</Badge>}
            </div>
          </div>
        </div>

        <Dropdown
          trigger={({ toggle }) => (
            <button
              type="button"
              onClick={toggle}
              aria-label={`Actions for ${row.name}`}
              className="shrink-0 rounded-lg p-1.5 text-mute transition-colors hover:bg-white/5 hover:text-ink"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
          )}
          panelClassName="w-56 p-1.5"
        >
          {({ close }) => (
            <>
              <DropdownItem
                icon={Eye}
                label="Open record"
                description={`${formatNumber(row.orders)} order${row.orders === 1 ? '' : 's'} · ${formatNumber(row.skus)} SKU${row.skus === 1 ? '' : 's'}`}
                onClick={() => {
                  onOpen?.(row)
                  close()
                }}
              />
              {row.orderable && (
                <DropdownItem
                  icon={Plus}
                  label="Raise a purchase order"
                  onClick={() => {
                    onOrder?.(row)
                    close()
                  }}
                />
              )}
              <DropdownItem
                icon={Pencil}
                label="Edit details"
                onClick={() => {
                  onEdit?.(row)
                  close()
                }}
              />
              <DropdownItem
                icon={row.status === 'inactive' ? CircleCheckBig : Ban}
                label={row.status === 'inactive' ? 'Reactivate supplier' : 'Deactivate supplier'}
                description={
                  row.status === 'inactive'
                    ? 'They can take new orders again'
                    : 'Keeps their history, stops new orders'
                }
                onClick={() => {
                  onSetStatus?.(row, row.status === 'inactive' ? 'active' : 'inactive')
                  close()
                }}
              />
              <DropdownItem
                icon={Trash2}
                label="Delete supplier"
                description={row.deletable ? 'Nothing cites them' : 'Their orders must be re-filed first'}
                danger
                onClick={() => {
                  onDelete?.(row)
                  close()
                }}
              />
            </>
          )}
        </Dropdown>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
        <Stat
          label="Orders"
          value={formatNumber(row.orders)}
          sub={`${row.placedOrders} placed${row.drafts ? ` · ${row.drafts} draft${row.drafts === 1 ? '' : 's'}` : ''}${row.cancelledOrders ? ` · ${row.cancelledOrders} cancelled` : ''}`}
        />
        <Stat
          label="Awaiting"
          value={row.awaitingUnits ? `${formatNumber(row.awaitingUnits)} units` : 'Nothing'}
          sub={
            row.awaitingUnits
              ? `${formatNumber(row.openOrders)} order${row.openOrders === 1 ? '' : 's'} short · ${formatCurrencyWhole(row.awaitingValue)}`
              : 'every order complete'
          }
          tone={row.overdueOrders ? 'danger' : undefined}
        />
        <Stat
          label="Committed"
          value={formatCurrencyWhole(row.spend)}
          sub={row.owed > 0 ? `${formatCurrencyWhole(row.owed)} owed` : 'nothing owed'}
          tone={row.owed > 0 ? 'warning' : undefined}
        />
        <Stat label="On time" value={onTime.headline} sub={onTime.sub} tone={onTime.tone} />
      </dl>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {row.categories.map((category) => (
          <Badge key={category} tone={proven.has(category) ? 'teal' : 'neutral'}>
            {category}
            {!proven.has(category) && ', untested'}
          </Badge>
        ))}
        {row.categories.length === 0 && (
          <span className="text-xs text-mute/60">No categories stated</span>
        )}
      </div>

      <div className="mt-4 flex items-end justify-between gap-3 border-t border-edge pt-4">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-mute/70">Lead time</p>
          <p className="text-sm font-semibold text-ink">{lead.headline}</p>
          <p className="truncate text-[11px] text-mute/70">{lead.sub}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <p className="max-w-[11rem] text-right text-[11px] leading-4 text-mute/60">
            {row.orders > 0
              ? `${formatNumber(row.orders)} order${row.orders === 1 ? '' : 's'} on the register${spec ? ` · ${spec.label.toLowerCase()}` : ''}`
              : 'On the directory, never ordered from'}
          </p>
          <button
            type="button"
            onClick={() => onOpen?.(row)}
            aria-label={`Open ${row.name}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-edge px-2.5 py-1 text-xs font-medium text-mute transition-colors hover:border-teal/50 hover:bg-white/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
          >
            <Eye className="h-3.5 w-3.5" />
            View record
          </button>
        </div>
      </div>
    </Card>
  )
}
