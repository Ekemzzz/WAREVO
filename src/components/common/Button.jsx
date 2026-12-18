import { forwardRef } from 'react'

import { cn } from '@/utils/cn'

const variantClasses = {
  primary: 'bg-accent text-[#04231a] font-semibold hover:bg-accent-strong shadow-sm shadow-accent/20',
  secondary: 'bg-card text-ink border border-edge hover:border-teal/50 hover:bg-white/5',
  outline: 'border border-edge text-mute hover:text-ink hover:border-teal/60 hover:bg-accent/5',
  ghost: 'text-mute hover:bg-white/5 hover:text-ink',
  danger: 'bg-danger text-white font-semibold hover:bg-red-700 shadow-sm shadow-danger/20',
}

const sizeClasses = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-9 px-4 text-sm',
  lg: 'h-11 px-5 text-base',
}


export const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', className, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 disabled:pointer-events-none disabled:opacity-45',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    />
  )
})


export const IconButton = forwardRef(function IconButton(
  { className, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex h-8 w-8 items-center justify-center rounded-lg text-mute transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 disabled:pointer-events-none disabled:opacity-45',
        className,
      )}
      {...props}
    />
  )
})
