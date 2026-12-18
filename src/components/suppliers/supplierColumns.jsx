import { FolderOpen, Pencil, Plus, Trash2, UserRoundSearch } from 'lucide-react'

import { Avatar, IconButton, Tooltip } from '@/components/common'
import { ContactRoutes, GapBadges, SupplierStatusBadge } from './supplierMeta'
import { cn } from '@/utils/cn'
import { formatCurrencyWhole, formatNumber } from '@/utils/format'
import { categoryLabel, leadTimeLabel, placeLabel } from '@/utils/suppliers'

export function buildSupplierColumns({ onOpen, onEdit, onOrder, onDelete }) {
  return [
    {
      key: 'name',
      label: 'Supplier',
      sortable: true,
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={row.name} size="sm" tone={row.orderable ? 'teal' : 'neutral'} />
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onOpen?.(row)}
              className="max-w-full truncate rounded text-left font-medium text-teal-soft transition-colors hover:text-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
            >
              {row.name}
            </button>
            <p className="truncate text-xs text-mute/70">
              {row.businessName?.trim() ? `${row.businessName} · ` : ''}
              {placeLabel(row)}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'contact',
      label: 'Contact',
      sortable: true,
      sortValue: (row) => row.reachable ? (row.email || row.phone) : 'zzzz',
      render: (row) => (
        <div className="min-w-0 max-w-[15rem]">
          <ContactRoutes row={row} />
          {row.contact?.trim() && (
            <p className="truncate text-[11px] text-mute/60">{row.contact}</p>
          )}
        </div>
      ),
    },
    {
      key: 'categories',
      label: 'Supplies',
      sortable: true,
      sortValue: (row) => row.categories.length,
      render: (row) => (
        <div className="min-w-0">
          <p className={cn('truncate', row.categories.length ? 'text-ink/85' : 'text-mute/70')}>
            {categoryLabel(row.categories)}
          </p>
          <p className="truncate text-xs text-mute/70">
            {formatNumber(row.skus)} SKU{row.skus === 1 ? '' : 's'} ordered
            {row.unstatedCategories.length > 0 && (
              <span className="text-warning">
                {' '}
                · {row.unstatedCategories.length} outside their stated list
              </span>
            )}
          </p>
        </div>
      ),
    },
    {
      key: 'leadTimeDays',
      label: 'Lead time',
      sortable: true,
      // Blank quotes sort last, the way blanks always do.
      sortValue: (row) => row.leadTimeDays,
      render: (row) => (
        <div>
          <p className={row.leadTimeDays == null ? 'text-mute/70' : 'text-ink/85'}>
            {leadTimeLabel(row.leadTimeDays)}
          </p>
          <p className="text-xs text-mute/70">
            {row.leadMeasured
              ? `${row.leadDaysAvg} days proven`
              : 'not yet proven by a dated delivery'}
          </p>
        </div>
      ),
    },
    {
      key: 'orders',
      label: 'Orders',
      align: 'right',
      sortable: true,
      defaultDir: 'desc',
      render: (row) => (
        <div className="text-right">
          <p className="font-medium text-ink/85">{formatNumber(row.orders)}</p>
          <p className={cn('text-xs', row.overdueOrders ? 'text-danger' : 'text-mute/70')}>
            {row.openOrders
              ? `${formatNumber(row.openOrders)} open · ${formatNumber(row.awaitingUnits)} units due`
              : row.orders
                ? 'nothing outstanding'
                : 'never ordered'}
          </p>
        </div>
      ),
    },
    {
      key: 'spend',
      label: 'Spend / Owed',
      align: 'right',
      sortable: true,
      defaultDir: 'desc',
      render: (row) => (
        <div className="text-right">
          <p className="font-semibold text-ink">{formatCurrencyWhole(row.spend)}</p>
          <p className={cn('text-xs', row.owed > 0 ? 'text-warning' : 'text-mute/70')}>
            {row.moneyUnrecorded > 0 && row.owed === 0
              ? `${formatNumber(row.moneyUnrecorded)} order${row.moneyUnrecorded === 1 ? '' : 's'} with no money on file`
              : row.owed > 0
                ? `${formatCurrencyWhole(row.owed)} owed`
                : 'nothing owed'}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      sortValue: (row) => row.status,
      render: (row) => (
        <div className="flex flex-col items-start gap-1.5">
          <SupplierStatusBadge status={row.status} />
          {row.gaps.length > 0 && (
            <GapBadges row={row} className="max-w-[13rem]" />
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="flex justify-end gap-1">
          <Tooltip label="Open the supplier record">
            <IconButton aria-label={`Open ${row.name}`} onClick={() => onOpen?.(row)}>
              <UserRoundSearch className="h-4 w-4" />
            </IconButton>
          </Tooltip>
          {row.orderable && (
            <Tooltip label="Raise a purchase order">
              <IconButton aria-label={`Order from ${row.name}`} onClick={() => onOrder?.(row)}>
                <Plus className="h-4 w-4" />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip label="Edit the record">
            <IconButton aria-label={`Edit ${row.name}`} onClick={() => onEdit?.(row)}>
              <Pencil className="h-4 w-4" />
            </IconButton>
          </Tooltip>
          <Tooltip
            label={row.deletable ? 'Delete the record' : 'Their orders have to be re-filed first'}
          >
            <IconButton aria-label={`Delete ${row.name}`} onClick={() => onDelete?.(row)}>
              {row.deletable ? (
                <Trash2 className="h-4 w-4" />
              ) : (
                <FolderOpen className="h-4 w-4" />
              )}
            </IconButton>
          </Tooltip>
        </div>
      ),
    },
  ]
}
