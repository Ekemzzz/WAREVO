import { useId } from 'react'
import { motion } from 'framer-motion'

import { cn } from '@/utils/cn'

export function Tabs({ items, value, onChange, className, size = 'md', fill = false }) {
  // Scoped per instance so two Tabs groups never animate into each other.
  const pillId = useId()

  return (
    <div
      role="tablist"
      className={cn('flex flex-wrap items-center gap-1 rounded-xl border border-edge bg-card p-1', className)}
    >
      {items.map((item) => {
        const active = item.value === value
        const Icon = item.icon
        return (
          <button
            key={item.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange?.(item.value)}
            className={cn(
              'relative inline-flex items-center gap-2 rounded-lg font-medium transition-colors',
              size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3.5 text-sm',
              fill && 'grow basis-auto justify-center whitespace-nowrap',
              active ? 'text-teal-soft' : 'text-mute hover:text-ink',
            )}
          >
            {active && (
              <motion.span
                layoutId={pillId}
                transition={{ type: 'spring', duration: 0.38, bounce: 0.12 }}
                className="absolute inset-0 rounded-lg bg-teal/15"
              />
            )}
            <span className="relative flex items-center gap-1.5">
              {Icon && <Icon className="h-4 w-4" />}
              {item.label}
              {item.count != null && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                    active ? 'bg-teal/20 text-teal-soft' : 'bg-white/5 text-mute',
                  )}
                >
                  {item.count}
                </span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
