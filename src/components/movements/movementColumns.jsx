import { Eye } from 'lucide-react'

import { IconButton, ProductCell, Tooltip } from '@/components/common'
import {
  BalanceShift,
  MovementQuantity,
  MovementTypeBadge,
  movementDate,
  movementLocationLabel,
  movementTime,
} from './movementMeta'
import { MOVEMENT_TYPES, isTransfer } from '@/utils/movements'

const atValue = (row) => (row.at ? new Date(row.at).getTime() : null)

export function buildMovementColumns({ onView }) {
  return [
    {
      key: 'ref',
      label: 'Reference',
      sortable: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-ink/85">{row.ref}</p>
          <p className="text-xs text-mute/70">
            {row.system ? 'System entry' : row.reverses ? `Reverses ${row.reverses}` : 'Manual entry'}
          </p>
        </div>
      ),
    },
    {
      key: 'type',
      label: 'Type',
      sortable: true,
      sortValue: (row) => MOVEMENT_TYPES[row.type]?.label ?? '',
      render: (row) => <MovementTypeBadge type={row.type} />,
    },
    {
      key: 'product',
      label: 'Product',
      sortable: true,
      sortValue: (row) => row.product,
      render: (row) => (
        <button
          type="button"
          onClick={() => onView?.(row)}
          title={`View ${row.ref}`}
          className="min-w-0 rounded-lg text-left transition-colors hover:text-teal-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
        >
          <ProductCell
            name={row.product}
            category={row.category}
            sku={row.sku}
            image={row.image}
            showSku
            size="sm"
          />
        </button>
      ),
    },
    {
      key: 'quantity',
      label: 'Qty',
      align: 'right',
      sortable: true,
      defaultDir: 'desc',
      sortValue: (row) => row.quantity,
      render: (row) => <MovementQuantity row={row} />,
    },
    {
      key: 'balance',
      label: 'Balance',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.newQuantity,
      render: (row) => <BalanceShift row={row} />,
    },
    {
      key: 'location',
      label: 'Location',
      sortable: true,
      sortValue: (row) => movementLocationLabel(row),
      render: (row) => (
        <span className={isTransfer(row.type) ? 'text-teal-soft' : 'text-ink/80'}>
          {movementLocationLabel(row)}
        </span>
      ),
    },
    {
      key: 'user',
      label: 'Responsible',
      sortable: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-ink/85">{row.user}</p>
          {row.recordedBy && row.recordedBy !== row.user && (
            <p className="truncate text-xs text-mute/70">posted by {row.recordedBy}</p>
          )}
        </div>
      ),
    },
    {
      key: 'at',
      label: 'Date & Time',
      sortable: true,
      defaultDir: 'desc',
      sortValue: atValue,
      render: (row) => (
        <div>
          <p className="text-ink/80">{movementDate(row)}</p>
          <p className="text-xs text-mute/70">{movementTime(row)}</p>
        </div>
      ),
    },
    {
      key: 'reason',
      label: 'Reason',
      render: (row) => (
        <span className="line-clamp-2 max-w-xs text-xs text-mute/80">{row.reason}</span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="flex justify-end">
          <Tooltip label="View movement">
            <IconButton
              aria-label={`View movement ${row.ref}`}
              onClick={() => onView?.(row)}
            >
              <Eye className="h-4 w-4" />
            </IconButton>
          </Tooltip>
        </div>
      ),
    },
  ]
}
