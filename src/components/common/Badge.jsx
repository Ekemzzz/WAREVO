import { cn } from '@/utils/cn'

const toneClasses = {
  neutral: 'bg-white/5 text-mute',
  accent: 'bg-accent/10 text-accent-soft',
  teal: 'bg-teal/10 text-teal-soft',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  danger: 'bg-danger/10 text-danger',
  info: 'bg-sky-500/10 text-sky-400',
}


export function Badge({ tone = 'neutral', className, children, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium',
        toneClasses[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  )
}
