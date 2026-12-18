import { CircleDollarSign, PackageCheck, ReceiptText, Send } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Avatar, IconButton, Tooltip } from '@/components/common'
import { GoodsStatusBadge, MoneyStatusBadge, ReceiptBar } from './purchaseMeta'
import { daysLate } from '@/services/purchasesService'
import { formatCurrency, formatDate, formatNumber } from '@/utils/format'
import { describePurchase } from '@/utils/purchases'

//  The buyer's register: what was ordered, what has landed and what is owed.
export function buildPurchaseColumns({ onOpen, onReceive, onPlace, onPay }) {
  return [
    {
      key: 'po',
      label: 'PO',
      sortable: true,
      sortValue: (row) => Number(String(row.po).replace(/\D/g, '')) || 0,
      render: (row) => (
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => onOpen?.(row)}
            className="rounded font-medium text-teal-soft transition-colors hover:text-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
          >
            {row.po}
          </button>
          <p className="truncate text-xs text-mute/70">
            {row.reference ? `Ref ${row.reference}` : describePurchase(row.lines ?? [])}
          </p>
        </div>
      ),
    },
    {
      key: 'supplier',
      label: 'Supplier',
      sortable: true,
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={row.supplier} size="sm" tone="neutral" />
          <div className="min-w-0">
            <Link
              to={`/suppliers?supplier=${encodeURIComponent(row.supplier)}`}
              title={`Open ${row.supplier} on the supplier master`}
              className="block truncate rounded text-ink/90 transition-colors hover:text-teal-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
            >
              {row.supplier}
            </Link>
            <p className="truncate text-xs text-mute/70">
              {(row.lines ?? []).length} line{(row.lines ?? []).length === 1 ? '' : 's'}
              {row.placedBy ? ` · ${row.placedBy}` : row.recordedBy ? ` · ${row.recordedBy}` : ''}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'units',
      label: 'Ordered',
      align: 'right',
      sortable: true,
      defaultDir: 'desc',
      sortValue: (row) => row.units,
      render: (row) => (
        <div className="text-right">
          <p className="font-medium text-ink/85">{formatNumber(row.units ?? 0)}</p>
          <p className="text-xs text-mute/70">{formatCurrency(row.subtotal)} of goods</p>
        </div>
      ),
    },
    {
      key: 'landed',
      label: 'Landed',
      sortable: true,
      sortValue: (row) => row.receivedUnits,
      render: (row) => <ReceiptBar row={row} className="w-40" />,
    },
    {
      key: 'total',
      label: 'Total',
      align: 'right',
      sortable: true,
      defaultDir: 'desc',
      sortValue: (row) => row.total,
      render: (row) => <span className="font-semibold text-ink">{formatCurrency(row.total)}</span>,
    },
    {
      key: 'status',
      label: 'Goods',
      sortable: true,
      sortValue: (row) => row.statusLabel,
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <GoodsStatusBadge status={row.status} />
          {row.receivedAt && (
            <span className="text-[11px] text-mute/60">In on {row.receivedLabel}</span>
          )}
        </div>
      ),
    },
    {
      key: 'paymentStatus',
      label: 'Payment',
      sortable: true,
      sortValue: (row) => row.paymentStatusLabel,
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          {row.paymentStatus !== 'unrecorded' && (
            <MoneyStatusBadge status={row.paymentStatus} />
          )}
          <span className="text-[11px] text-mute/60">
            {row.paymentStatus === 'unrecorded'
              ? `${formatCurrency(row.amountPaid)} on file`
              : row.balance > 0
                ? `${formatCurrency(row.balance)} owed`
                : 'Cleared'}
          </span>
        </div>
      ),
    },
    {
      key: 'ordered',
      label: 'Ordered / Expected',
      sortable: true,
      defaultDir: 'desc',
      // An undated draft has no timestamp to sort by; 0 puts it at the oldest end.
      sortValue: (row) => (row.orderedAt ? new Date(row.orderedAt).getTime() : 0),
      render: (row) => {
        const late = daysLate(row)
        return (
          <div>
            <p className="text-ink/80">
              {row.orderedAt
                ? formatDate(row.orderedAt, { dateStyle: 'medium' })
                : 'Not dated'}
            </p>
            <p className={late > 0 ? 'text-xs text-danger' : 'text-xs text-mute/70'}>
              {row.expectedAt
                ? `Due ${row.expected}${late > 0 ? ` · ${late} day${late === 1 ? '' : 's'} late` : ''}`
                : 'No delivery date'}
            </p>
          </div>
        )
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="flex justify-end gap-1">
          {row.status === 'draft' && (
            <Tooltip label="Send to the supplier">
              <IconButton
                aria-label={`Place ${row.po}`}
                onClick={() => onPlace?.(row)}
              >
                <Send className="h-4 w-4" />
              </IconButton>
            </Tooltip>
          )}
          {row.canReceive && (
            <Tooltip label="Book a delivery into stock">
              <IconButton
                aria-label={`Receive ${row.po}`}
                onClick={() => onReceive?.(row)}
              >
                <PackageCheck className="h-4 w-4" />
              </IconButton>
            </Tooltip>
          )}
          {row.status !== 'draft' && row.status !== 'cancelled' && row.balance > 0 && (
            <Tooltip label="Record a payment to the supplier">
              <IconButton aria-label={`Pay against ${row.po}`} onClick={() => onPay?.(row)}>
                <CircleDollarSign className="h-4 w-4" />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip label="View purchase order">
            <IconButton aria-label={`Open ${row.po}`} onClick={() => onOpen?.(row)}>
              <ReceiptText className="h-4 w-4" />
            </IconButton>
          </Tooltip>
        </div>
      ),
    },
  ]
}
