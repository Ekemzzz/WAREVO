import { CircleDashed, CircleX, PackageCheck, PackageOpen, Truck } from 'lucide-react'

import { cn } from '@/utils/cn'
import { formatNumber } from '@/utils/format'
import { PURCHASE_MONEY_STATES, PURCHASE_STATUSES, moneyLabelPo } from '@/utils/purchases'

const toneClasses = {
  neutral: { pill: 'bg-white/5 text-mute', dot: 'bg-mute/60' },
  info: { pill: 'bg-sky-500/10 text-sky-400', dot: 'bg-sky-400' },
  warning: { pill: 'bg-warning/10 text-warning', dot: 'bg-warning' },
  success: { pill: 'bg-success/10 text-success', dot: 'bg-success' },
  danger: { pill: 'bg-danger/10 text-danger', dot: 'bg-danger' },
}

const goodsIcon = {
  draft: CircleDashed,
  ordered: Truck,
  partial: PackageOpen,
  received: PackageCheck,
  cancelled: CircleX,
}

// / Where the goods are. The label always comes from the status vocabulary. 
export function GoodsStatusBadge({ status, className, title }) {
  const spec = PURCHASE_STATUSES[status] ?? { label: String(status ?? 'Unknown'), tone: 'info' }
  const tone = toneClasses[spec.tone] ?? toneClasses.info
  const Icon = goodsIcon[status]
  return (
    <span
      title={title ?? spec.hint}
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium',
        tone.pill,
        className,
      )}
    >
      {Icon ? (
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <span className={cn('h-1.5 w-1.5 rounded-full', tone.dot)} aria-hidden="true" />
      )}
      {spec.label}
      {!PURCHASE_STATUSES[status] && (
        <span className="sr-only">(not one of this system's states)</span>
      )}
    </span>
  )
}

// What has been paid the supplier. 'Not on file' is a real answer, not a gap in the UI. 
export function MoneyStatusBadge({ status, className }) {
  const spec = PURCHASE_MONEY_STATES.find((entry) => entry.value === status) ?? {
    value: status,
    label: moneyLabelPo(status),
    tone: 'neutral',
  }
  const tone = toneClasses[spec.tone] ?? toneClasses.neutral
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium',
        tone.pill,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', tone.dot)} aria-hidden="true" />
      {spec.label}
    </span>
  )
}

const pct = (value, total) =>
  total > 0 ? Math.max(0, Math.min(100, (value / total) * 100)) : 0


//  Ordered versus booked in, with the two kinds of received units drawn apart.
 
//  A segment filled solid is a unit this register received: it has a goods-receipt note
//  and stock movements behind it. A segment drawn in outline is a unit the demo history
//  only counts at order level — it is in the building, but which line it came off is not
//  on file, and the legend says so rather than blending the two together.
 
export function ReceiptBar({ row, className }) {
  const ordered = Math.trunc(Number(row.units) || 0)
  const booked = Math.trunc(Number(row.bookedUnits) || 0)
  const carried = Math.trunc(Number(row.carriedReceived) || 0)
  const outstanding = Math.trunc(Number(row.outstandingUnits) || 0)

  if (ordered <= 0)
    return (
      <p className={cn('text-xs text-mute/70', className)}>No units on this order yet.</p>
    )

  return (
    <div className={cn('space-y-1', className)}>
      <div
        className="flex h-2 w-full overflow-hidden rounded-full bg-base/60 ring-1 ring-inset ring-edge"
        role="img"
        aria-label={`${formatNumber(booked + carried)} of ${formatNumber(ordered)} units booked into stock`}
      >
        <span className="h-full bg-success" style={{ width: `${pct(booked, ordered)}%` }} />
        <span
          className="h-full bg-[repeating-linear-gradient(45deg,rgba(52,211,153,0.55)_0_3px,transparent_3px_6px)] ring-1 ring-inset ring-success/40"
          style={{ width: `${pct(carried, ordered)}%` }}
        />
      </div>
      <p className="text-[11px] leading-4 text-mute/70">
        <span className="font-medium text-ink/80">{formatNumber(booked + carried)}</span> of{' '}
        {formatNumber(ordered)} in
        {outstanding > 0 && ` · ${formatNumber(outstanding)} still expected`}
        {carried > 0 && ` · ${formatNumber(carried)} counted, with no line record`}
      </p>
    </div>
  )
}
