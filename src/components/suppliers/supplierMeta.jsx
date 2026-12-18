import { BadgeCheck, Ban, CircleDashed, Hourglass, Mail, Phone, WifiOff } from 'lucide-react'

import { Badge } from '@/components/common'
import { cn } from '@/utils/cn'
import { formatNumber } from '@/utils/format'
import {
  SUPPLIER_STATUSES,
  leadTimeLabel,
  performanceTone,
  telHref,
} from '@/utils/suppliers'

const toneClasses = {
  neutral: { pill: 'bg-white/5 text-mute', dot: 'bg-mute/60' },
  info: { pill: 'bg-sky-500/10 text-sky-400', dot: 'bg-sky-400' },
  warning: { pill: 'bg-warning/10 text-warning', dot: 'bg-warning' },
  success: { pill: 'bg-success/10 text-success', dot: 'bg-success' },
  danger: { pill: 'bg-danger/10 text-danger', dot: 'bg-danger' },
}

const statusIcon = {
  active: BadgeCheck,
  pending: Hourglass,
  inactive: Ban,
}

/** Where the record sits in its lifecycle. The hint is the vocabulary's own words. */
export function SupplierStatusBadge({ status, className }) {
  const spec = SUPPLIER_STATUSES[status] ?? {
    label: String(status ?? 'Unknown'),
    tone: 'neutral',
    hint: 'Not one of this system’s lifecycle states.',
  }
  const tone = toneClasses[spec.tone] ?? toneClasses.neutral
  const Icon = statusIcon[spec.value] ?? CircleDashed
  return (
    <span
      title={spec.hint}
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium',
        tone.pill,
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {spec.label}
      {!SUPPLIER_STATUSES[status] && (
        <span className="sr-only">(not one of this system’s states)</span>
      )}
    </span>
  )
}


//  A delivery verdict. Measured ones get their tone; unmeasured ones stay muted, so
//  "the register never dated this arrival" cannot be mistaken for "they delivered on
//  time".
 
export function DeliveryBadge({ delivery, className }) {
  if (!delivery) return null
  const tone = delivery.measured ? toneClasses[delivery.tone] ?? toneClasses.neutral : toneClasses.neutral
  return (
    <span
      title={delivery.hint}
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium',
        tone.pill,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', tone.dot)} aria-hidden="true" />
      {delivery.label}
    </span>
  )
}

export function ContactRoutes({ row, className }) {
  const email = row?.email?.trim()
  const phone = row?.phone?.trim()
  const href = telHref(phone)

  if (!email && !href)
    return (
      <span className={cn('inline-flex items-center gap-1.5 text-xs text-mute', className)}>
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        No contact route on file
      </span>
    )

  return (
    <div className={cn('flex flex-col gap-1 text-xs', className)}>
      {email && (
        <a
          href={`mailto:${email}`}
          className="inline-flex min-w-0 items-center gap-1.5 text-mute transition-colors hover:text-teal-soft"
          title={`Email ${email}`}
        >
          <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{email}</span>
        </a>
      )}
      {href && (
        <a
          href={href}
          className="inline-flex min-w-0 items-center gap-1.5 text-mute transition-colors hover:text-teal-soft"
          title={`Call ${phone}`}
        >
          <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{phone}</span>
        </a>
      )}
    </div>
  )
}

/** What the record does not state. Blank cells read as data; these read as gaps. */
export function GapBadges({ row, className }) {
  const gaps = row?.gaps ?? []
  if (gaps.length === 0)
    return (
      <span className={cn('text-xs text-mute/70', className)}>
        The record states everything the form asks for.
      </span>
    )
  return (
    <div className={cn('flex flex-wrap gap-1.5', className)}>
      {gaps.map((gap) => (
        <Badge key={gap} tone="warning">
          no {gap}
        </Badge>
      ))}
    </div>
  )
}

//  Ordered versus landed, for a row that is an aggregate rather than one order. 
export function MeterBar({ value = 0, total = 0, tone = 'success', className }) {
  const pct = total > 0 ? Math.max(0, Math.min(100, (value / total) * 100)) : 0
  const fill = { success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger', info: 'bg-sky-400' }
  return (
    <div
      className={cn('flex h-1.5 w-full overflow-hidden rounded-full bg-base/60 ring-1 ring-inset ring-edge', className)}
      role="img"
      aria-label={`${formatNumber(value)} of ${formatNumber(total)}`}
    >
      <span className={cn('h-full', fill[tone] ?? fill.success)} style={{ width: `${pct}%` }} />
    </div>
  )
}

// One measured figure, with the sample size that earned it printed alongside. 
export function Figure({ label, value, sub, tone = 'neutral', className, children }) {
  return (
    <div className={cn('rounded-xl border border-edge bg-base/40 px-3.5 py-3', className)}>
      <p className="text-[11px] uppercase tracking-wide text-mute/70">{label}</p>
      <p
        className={cn(
          'mt-1 text-lg font-semibold leading-6',
          tone === 'danger'
            ? 'text-danger'
            : tone === 'warning'
              ? 'text-warning'
              : tone === 'success'
                ? 'text-success'
                : 'text-ink',
        )}
      >
        {value}
      </p>
      {sub && <p className="mt-0.5 text-xs leading-4 text-mute/70">{sub}</p>}
      {children}
    </div>
  )
}

export function leadTimeStory(row) {
  const quoted = leadTimeLabel(row?.leadTimeDays)
  if (!row?.leadMeasured)
    return { headline: quoted, sub: 'No dated delivery to measure yet' }
  const avg = row.leadDaysAvg
  const gap = row.leadTimeDays == null ? null : Math.round((avg - row.leadTimeDays) * 10) / 10
  return {
    headline: `${avg} days actual`,
    sub:
      row.leadTimeDays == null
        ? `quoted no lead time · ${formatNumber(row.leadMeasured)} dated delivery${row.leadMeasured === 1 ? '' : 's'}`
        : `${quoted} quoted · ${gap > 0 ? `${gap} day${gap === 1 ? '' : 's'} slower` : gap < 0 ? `${Math.abs(gap)} day${Math.abs(gap) === 1 ? '' : 's'} quicker` : 'exactly as promised'} across ${formatNumber(row.leadMeasured)}`,
    tone: gap == null ? 'neutral' : gap > 0 ? 'warning' : 'success',
  }
}

//  On-time performance, always with the number of deliveries behind it. 
export function onTimeStory(row) {
  const measured = row?.onTimeMeasured ?? 0
  const rate = row?.onTimeRate ?? null
  const undated = row?.landedUndated ?? 0
  return {
    headline: measured ? `${rate}%` : 'Not measured',
    sub: measured
      ? `across ${formatNumber(measured)} dated deliver${measured === 1 ? 'y' : 'ies'}${undated ? ` · ${formatNumber(undated)} more landed with no arrival date` : ''}`
      : undated
        ? `${formatNumber(undated)} order${undated === 1 ? '' : 's'} arrived without the register dating it`
        : 'No delivery has been booked in here for them yet',
    tone: performanceTone(rate),
  }
}
