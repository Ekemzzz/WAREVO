import {
  Activity,
  AlertTriangle,
  Bell,
  PackageX,
  ReceiptText,
  ShoppingCart,
  SlidersHorizontal,
} from 'lucide-react'

import { Badge } from '@/components/common'
import { cn } from '@/utils/cn'
import { NOTIFICATION_SEVERITIES, NOTIFICATION_TYPES, typeLabel } from '@/utils/notifications'


 
//  The icon follows the type; the colour follows the severity. Those are two separate
//  facts: an alert that escalates to danger should change colour, and an unknown type
//  still gets a neutral bell rather than a borrowed meaning.
 
const typeIcon = {
  low_stock: AlertTriangle,
  out_of_stock: PackageX,
  new_purchase: ShoppingCart,
  new_sale: ReceiptText,
  stock_adjustment: SlidersHorizontal,
  inventory_activity: Activity,
}

//  Loudness, as the solid tile behind an icon and as text where there is no tile. 
const severityTile = {
  danger: 'bg-danger/12 text-danger ring-danger/25',
  warning: 'bg-warning/12 text-warning ring-warning/25',
  info: 'bg-sky-500/12 text-sky-400 ring-sky-500/25',
  success: 'bg-success/12 text-success ring-success/25',
}

const severityText = {
  danger: 'text-danger',
  warning: 'text-warning',
  info: 'text-sky-400',
  success: 'text-success',
}

const severityBadge = {
  danger: 'danger',
  warning: 'warning',
  info: 'info',
  success: 'success',
}

const fallbackTile = 'bg-white/6 text-mute ring-white/10'

const statusChip = {
  open: { label: 'Still open', tone: 'warning' },
  resolved: { label: 'Resolved', tone: 'neutral' },
  logged: { label: 'Logged', tone: 'neutral' },
}

const resolutionChip = {
  escalated: { label: 'Escalated', tone: 'danger' },
  partial: { label: 'Partly recovered', tone: 'warning' },
  recovered: { label: 'Recovered', tone: 'success' },
}

export function notificationIcon(type) {
  return typeIcon[type] ?? Bell
}

export function notificationAccent(severity) {
  return severityText[severity] ?? 'text-mute'
}

// The type's own words, falling back to the generic label for a value this build has. 
export function NotificationTypeTag({ type, severity = null, className }) {
  const spec = NOTIFICATION_TYPES[type]
  const Icon = notificationIcon(type)
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs text-ink/80', className)}>
      <Icon
        className={cn('h-3.5 w-3.5', severity ? notificationAccent(severity) : 'text-mute/70')}
        aria-hidden="true"
      />
      {typeLabel(type)}
      {!spec && <span className="sr-only">(not one of this system’s types)</span>}
    </span>
  )
}

//  Loudness in the vocabulary's own words ("Critical", "Warning", "Notice", "Recorded"). 
export function SeverityChip({ severity, className }) {
  const tone = severityBadge[severity] ?? 'neutral'
  return (
    <Badge tone={tone} className={cn('whitespace-nowrap', className)}>
      {NOTIFICATION_SEVERITIES[severity]?.label ?? 'Notice'}
    </Badge>
  )
}

export function NotificationStateChip({ row, className }) {
  const resolution = row?.status === 'resolved' ? resolutionChip[row.resolution] : null
  if (resolution) {
    return (
      <Badge tone={resolution.tone} className={cn('whitespace-nowrap', className)}>
        {resolution.label}
      </Badge>
    )
  }
  const chip = statusChip[row?.status] ?? statusChip.logged
  return (
    <Badge
      tone={row?.status === 'open' ? (severityBadge[row.severity] ?? 'warning') : chip.tone}
      className={cn('whitespace-nowrap', className)}
    >
      {chip.label}
    </Badge>
  )
}

export function NotificationTile({ row, size = 'md', className }) {
  const Icon = notificationIcon(row?.type)
  const box = size === 'sm' ? 'h-8 w-8' : 'h-10 w-10'
  const glyph = size === 'sm' ? 'h-4 w-4' : 'h-[18px] w-[18px]'
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-lg ring-1 ring-inset',
        box,
        severityTile[row?.severity] ?? fallbackTile,
        className,
      )}
      aria-hidden="true"
    >
      <Icon className={glyph} />
    </span>
  )
}

export { resolutionChip as NOTIFICATION_RESOLUTIONS }
