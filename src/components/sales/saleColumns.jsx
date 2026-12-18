import { HandCoins, ReceiptText } from 'lucide-react'

import { Avatar, IconButton, Tooltip } from '@/components/common'
import { ChannelTag, MethodTag, PaymentStatusBadge } from './saleMeta'
import { distinctProducts, statusMeta } from '@/utils/sales'
import { formatCurrency, formatDate, formatNumber } from '@/utils/format'

/** One timestamp drives both the label and the sort, so they cannot diverge. */
const atValue = (row) => (row.at ? new Date(row.at).getTime() : null)

// The register's columns, built once and handed to RecordTable.
 
//  Nothing here is editable — an invoice is corrected by collecting against it or
//   refunding it, both of which are recorded actions from the detail sheet. `onOpen`
//  shows the receipt, `onCollect` is offered only where a balance is still owed.
 
export function buildSaleColumns({ onOpen, onCollect }) {
  return [
    {
      key: 'invoice',
      label: 'Invoice',
      sortable: true,
      sortValue: (row) => Number(String(row.invoice).replace(/\D/g, '')) || 0,
      render: (row) => (
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => onOpen?.(row)}
            className="rounded font-medium text-teal-soft transition-colors hover:text-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
          >
            {row.invoice}
          </button>
          <p className="truncate text-xs text-mute/70">
            {row.reference ? `Ref ${row.reference}` : `${row.lines?.length ?? 0} line${(row.lines?.length ?? 0) === 1 ? '' : 's'}`}
          </p>
        </div>
      ),
    },
    {
      key: 'customer',
      label: 'Customer',
      sortable: true,
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={row.customer} size="sm" tone="neutral" />
          <div className="min-w-0">
            <p className="truncate text-ink/90">{row.customer}</p>
            <ChannelTag channel={row.channel} className="text-xs text-mute/70" />
          </div>
        </div>
      ),
    },
    {
      key: 'units',
      label: 'Sold',
      align: 'right',
      sortable: true,
      defaultDir: 'desc',
      sortValue: (row) => row.units,
      render: (row) => (
        <div className="text-right">
          <p className="font-medium text-ink/85">{formatNumber(row.units ?? 0)}</p>
          <p className="text-xs text-mute/70">
            {formatNumber(distinctProducts(row.lines ?? []))} SKU
            {distinctProducts(row.lines ?? []) === 1 ? '' : 's'}
          </p>
        </div>
      ),
    },
    {
      key: 'total',
      label: 'Total',
      align: 'right',
      sortable: true,
      defaultDir: 'desc',
      sortValue: (row) => row.total,
      render: (row) => (
        <span className="font-semibold text-ink">{formatCurrency(row.total)}</span>
      ),
    },
    {
      key: 'balance',
      label: 'Outstanding',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.balance,
      render: (row) =>
        row.balance > 0 ? (
          <span className="font-medium text-danger">{formatCurrency(row.balance)}</span>
        ) : (
          <span className="text-mute/60">—</span>
        ),
    },
    {
      key: 'status',
      label: 'Payment',
      sortable: true,
      sortValue: (row) => statusMeta(row.status).label,
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <PaymentStatusBadge status={row.status} />
          {row.method && <MethodTag method={row.method} />}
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
          <p className="text-ink/80">{formatDate(row.at, { dateStyle: 'medium' })}</p>
          <p className="text-xs text-mute/70">{formatDate(row.at, { timeStyle: 'short' })}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="flex justify-end gap-1">
          {row.balance > 0 && !row.refunded && (
            <Tooltip label="Record a payment">
              <IconButton
                aria-label={`Record a payment on ${row.invoice}`}
                onClick={() => onCollect?.(row)}
              >
                <HandCoins className="h-4 w-4" />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip label="View receipt">
            <IconButton
              aria-label={`View receipt ${row.invoice}`}
              onClick={() => onOpen?.(row)}
            >
              <ReceiptText className="h-4 w-4" />
            </IconButton>
          </Tooltip>
        </div>
      ),
    },
  ]
}
