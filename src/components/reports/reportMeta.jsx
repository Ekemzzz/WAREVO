import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'

import { Card } from '@/components/common'
import { cn } from '@/utils/cn'
import { formatCurrency, formatDelta, formatNumber } from '@/utils/format'
import { NOT_MEASURED } from '@/utils/reports'


const toneText = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  neutral: 'text-mute',
}

const toneSurface = {
  success: 'bg-success/15 text-success',
  warning: 'bg-warning/15 text-warning',
  danger: 'bg-danger/15 text-danger',
  neutral: 'bg-white/5 text-mute',
}

const toneBar = {
  success: 'bg-accent',
  warning: 'bg-warning',
  danger: 'bg-danger',
  neutral: 'bg-edge',
}

//  Bind every formatter on a section to one snapshot's currency and locale. 
export function reportFormat(report) {
  const currency = report?.business?.currency
  const locale = report?.business?.locale
  return {
    currency,
    locale,
    money: (value) => (value == null ? NOT_MEASURED : formatCurrency(value, currency, locale)),
    whole: (value) =>
      value == null ? NOT_MEASURED : formatCurrency(Math.round(value), currency, locale),
    num: (value) => (value == null ? NOT_MEASURED : formatNumber(value, locale)),
    pct: (value, digits = 1) =>
      value == null ? NOT_MEASURED : `${value.toFixed(digits).replace(/\.0$/, '')}%`,
    signed: (value) => (value == null ? NOT_MEASURED : formatDelta(value, 1)),
  }
}

//  A section card. Named here so every report block carries the same header weight. 
export function ReportCard({ title, subtitle, action, children, className, bodyClassName }) {
  return (
    <Card
      title={title}
      subtitle={subtitle}
      action={action}
      className={cn('h-full', className)}
      bodyClassName={cn('p-4 sm:p-5', bodyClassName)}
    >
      {children}
    </Card>
  )
}


//  Change against the previous period. `invert` is for measures where going down is the good
//   direction (stock-outs, days of cover), and a period with nothing before it renders a plain
//   "no comparison" note instead of borrowing a delta from somewhere else.
 
export function DeltaPill({ value, invert = false, suffix = '%', label = 'vs previous' }) {
  if (value == null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-mute">
        <Minus className="h-3 w-3" />
        No comparison
      </span>
    )
  }
  const up = value > 0
  const flat = value === 0
  const good = invert ? !up : up
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold',
        flat ? 'bg-white/5 text-mute' : good ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger',
      )}
      title={`${label} · ${up ? 'up' : flat ? 'level' : 'down'} ${Math.abs(value).toFixed(1)}${suffix}`}
    >
      <Icon className="h-3 w-3" />
      {formatDelta(value, 1, suffix)}
    </span>
  )
}

/** Labelled figure inside a card body — the report's answer to a definition list. */
export function FigureRow({ label, value, note, tone = 'neutral', strong = false, className }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 py-1.5', className)}>
      <span className="min-w-0">
        <span className={cn('text-xs', strong ? 'font-semibold text-ink' : 'text-mute')}>{label}</span>
        {note && <span className="block text-[11px] text-mute/70">{note}</span>}
      </span>
      <span
        className={cn(
          'shrink-0 text-right tabular-nums',
          strong ? 'text-base font-bold' : 'text-sm font-semibold',
          toneText[tone] ?? 'text-ink',
        )}
      >
        {value}
      </span>
    </div>
  )
}


export function BasisNote({ children, className }) {
  if (!children) return null
  return <p className={cn('mt-2 text-[11px] leading-relaxed text-mute/70', className)}>{children}</p>
}

export function MeterBar({ pct, tone = 'success', className }) {
  return (
    <span className={cn('block h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]', className)}>
      <span
        className={cn('block h-full rounded-full transition-[width] duration-500', toneBar[tone] ?? toneBar.success)}
        style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%` }}
      />
    </span>
  )
}

export function NothingMeasured({ children }) {
  return <p className="py-6 text-center text-xs text-mute">{children}</p>
}

export { NOT_MEASURED, toneSurface }
