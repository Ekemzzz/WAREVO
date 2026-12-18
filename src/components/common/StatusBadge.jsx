import { cn } from '@/utils/cn'

const statusConfig = {
  in: { label: 'In Stock', dot: 'bg-success', text: 'text-success', bg: 'bg-success/10' },
  low: { label: 'Low Stock', dot: 'bg-warning', text: 'text-warning', bg: 'bg-warning/10' },
  out: { label: 'Out of Stock', dot: 'bg-danger', text: 'text-danger', bg: 'bg-danger/10' },
  pending: { label: 'Pending', dot: 'bg-sky-400', text: 'text-sky-400', bg: 'bg-sky-500/10' },
}

export function StatusBadge({ status, label, className }) {
  const config = statusConfig[status] ?? statusConfig.pending
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
        config.bg,
        config.text,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', config.dot)} />
      {label ?? config.label}
    </span>
  )
}
