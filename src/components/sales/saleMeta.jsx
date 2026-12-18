import {
  Banknote,
  Boxes,
  Globe,
  Receipt,
  Store,
  Truck,
  Users,
} from 'lucide-react'

import { cn } from '@/utils/cn'
import { PAYMENT_METHODS, SALE_CHANNELS, paymentLabel, statusMeta } from '@/utils/sales'

export const methodMeta = {
  cash: { icon: Banknote, pill: 'bg-success/10 text-success', text: 'text-success' },
  card: { icon: Receipt, pill: 'bg-teal/10 text-teal-soft', text: 'text-teal-soft' },
  mobile: { icon: Receipt, pill: 'bg-accent/10 text-accent-soft', text: 'text-accent-soft' },
  bank: { icon: Truck, pill: 'bg-sky-500/10 text-sky-400', text: 'text-sky-400' },
  account: { icon: Users, pill: 'bg-warning/10 text-warning', text: 'text-warning' },
}

const fallbackMethod = { icon: Banknote, pill: 'bg-white/5 text-mute', text: 'text-mute' }

const channelMeta = {
  Counter: Store,
  Online: Globe,
  Wholesale: Boxes,
}

const statusTone = {
  success: { pill: 'bg-success/10 text-success', dot: 'bg-success' },
  warning: { pill: 'bg-warning/10 text-warning', dot: 'bg-warning' },
  danger: { pill: 'bg-danger/10 text-danger', dot: 'bg-danger' },
  info: { pill: 'bg-sky-500/10 text-sky-400', dot: 'bg-sky-400' },
}

export function methodIcon(method) {
  return (methodMeta[method] ?? fallbackMethod).icon
}

export function channelIcon(channel) {
  return channelMeta[channel] ?? Store
}

/** An unknown method prints what the row says, and never borrows a guessed icon. */
export function MethodTag({ method, className }) {
  const spec = PAYMENT_METHODS[method]
  const meta = methodMeta[method] ?? fallbackMethod
  const Icon = meta.icon
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs', meta.pill, className)}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {paymentLabel(method)}
      {!spec && <span className="sr-only">(not one of this system's methods)</span>}
    </span>
  )
}

// Derived state of an invoice. The label comes from `statusMeta`, never typed in. 
export function PaymentStatusBadge({ status, className }) {
  const spec = statusMeta(status)
  const tone = statusTone[spec.tone] ?? statusTone.info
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

export function ChannelTag({ channel, className }) {
  if (!SALE_CHANNELS.includes(channel)) return <span className={cn('text-mute', className)}>{channel || '—'}</span>
  const Icon = channelIcon(channel)
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-ink/80', className)}>
      <Icon className="h-3.5 w-3.5 text-mute/70" aria-hidden="true" />
      {channel}
    </span>
  )
}
