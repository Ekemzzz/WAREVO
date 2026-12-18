import { ShieldCheck } from 'lucide-react'

import { cn } from '@/utils/cn'


export function AccessNote({ children, tone = 'warning' }) {
  if (!children) return null
  const classes =
    tone === 'info'
      ? 'border-teal/40 bg-teal/[0.07] text-teal-soft'
      : 'border-warning/40 bg-warning/[0.07] text-warning'
  return (
    <p className={cn('flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-5', classes)}>
      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

// A label/value line for the read-only halves of a card or dialog. 
export function FactRow({ label, children, className }) {
  return (
    <div className={cn('flex flex-wrap items-baseline justify-between gap-2 py-1.5', className)}>
      <span className="text-xs text-mute">{label}</span>
      <span className="text-right text-sm text-ink">{children ?? '—'}</span>
    </div>
  )
}
