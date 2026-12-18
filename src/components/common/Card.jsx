import { cn } from '@/utils/cn'


//  Dark surface panel with an optional header row.
//  `title` / `subtitle` render left, `action` renders right.
 
export function Card({ title, subtitle, action, className, bodyClassName, children, ...props }) {
  return (
    <section
      className={cn('rounded-xl border border-edge bg-card', className)}
      {...props}
    >
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-edge px-5 py-4">
          <div className="min-w-0">
            {title && <h3 className="text-sm font-semibold text-ink">{title}</h3>}
            {subtitle && <p className="mt-0.5 truncate text-xs text-mute">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className={cn('p-5', bodyClassName)}>{children}</div>
    </section>
  )
}
