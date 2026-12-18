import { cn } from '@/utils/cn'
import { NOTIFICATION_TYPE_LIST } from '@/utils/notifications'
import { notificationIcon } from './notificationMeta'


//  The six types as a filter strip.
//   Counts come from `facets`, which the service builds from the same rows the list shows,
//  so a chip can never advertise an alert the feed cannot scroll to. A type with nothing in
//  it is still drawn, hiding it would suggest the system cannot produce that kind of alert,
//  when in fact it simply has not happened on this data.
 
export function NotificationTypeChips({ facets, value, onChange, total, className }) {
  const types = facets?.types?.length ? facets.types : NOTIFICATION_TYPE_LIST.map((spec) => ({ ...spec, total: 0, unread: 0 }))

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)} role="group" aria-label="Filter by notification type">
      <TypeChip
        value=""
        label="All types"
        count={total ?? types.reduce((sum, item) => sum + (item.total ?? 0), 0)}
        unread={null}
        active={value === ''}
        onChange={onChange}
      />
      {types.map((item) => (
        <TypeChip
          key={item.value}
          value={item.value}
          label={item.label}
          count={item.total ?? 0}
          unread={item.unread ?? 0}
          active={value === item.value}
          onChange={onChange}
        />
      ))}
    </div>
  )
}

function TypeChip({ value, label, count, unread, active, onChange }) {
  const Icon = value ? notificationIcon(value) : null
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onChange?.(active ? '' : value)}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors',
        active
          ? 'border-teal/50 bg-teal/12 text-teal-soft'
          : 'border-edge bg-card text-mute hover:border-teal/30 hover:text-ink',
        count === 0 && !active && 'opacity-70',
      )}
    >
      {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
      {label}
      <span className={cn('font-semibold', active ? 'text-teal-soft' : 'text-ink/60')}>{count}</span>
      {unread > 0 && (
        <span className="rounded-full bg-accent/20 px-1.5 py-0.5 text-[10px] font-semibold text-accent-soft">
          {unread} new
        </span>
      )}
    </button>
  )
}

export default NotificationTypeChips
