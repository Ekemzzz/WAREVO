import { forwardRef, useId } from 'react'
import { ChevronDown } from 'lucide-react'

import { cn } from '@/utils/cn'


export const Select = forwardRef(function Select(
  { label, error, hint, className, wrapperClassName, id, children, ...props },
  ref,
) {
  const autoId = useId()
  const selectId = id || props.name || autoId

  return (
    <div className={cn('flex flex-col gap-1.5', wrapperClassName)}>
      {label && (
        <label htmlFor={selectId} className="text-sm font-medium text-ink/90">
          {label}
        </label>
      )}
      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          className={cn(
            'h-9 w-full appearance-none rounded-lg border border-edge bg-base pl-3 pr-9 text-sm text-ink transition-colors focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20 disabled:cursor-not-allowed disabled:opacity-60',
            error && 'border-danger',
            className,
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" />
      </div>
      {error ? (
        <p className="text-xs text-danger">{error}</p>
      ) : hint ? (
        <p className="text-xs text-mute/70">{hint}</p>
      ) : null}
    </div>
  )
})
