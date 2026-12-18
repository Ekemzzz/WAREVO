import { Inbox } from 'lucide-react'

// Friendly placeholder for empty tables, modules awaiting data, or 404s. 
export function EmptyState({ icon: Icon = Inbox, title, description, children }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-edge bg-card/40 px-6 py-14 text-center">
      {Icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-accent/10 text-accent">
          <Icon className="h-6 w-6" />
        </div>
      )}
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1 max-w-md text-sm text-mute">{description}</p>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  )
}
