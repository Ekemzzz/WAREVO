import { forwardRef, useId } from 'react'

import { cn } from '@/utils/cn'

// Text input with label, error and hint slots — base for all forms. 
export const Input = forwardRef(function Input(
  { label, error, hint, className, id, ...props },
  ref,
) {
  const autoId = useId()
  const inputId = id || props.name || autoId

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-ink/90">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        className={cn(
          'h-9 w-full rounded-lg border border-edge bg-base px-3 text-sm text-ink transition-colors placeholder:text-mute/60 focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20 disabled:cursor-not-allowed disabled:opacity-60',
          error && 'border-danger focus:border-danger focus:ring-danger/20',
          className,
        )}
        {...props}
      />
      {error ? (
        <p className="text-xs text-danger">{error}</p>
      ) : hint ? (
        <p className="text-xs text-mute/70">{hint}</p>
      ) : null}
    </div>
  )
})
