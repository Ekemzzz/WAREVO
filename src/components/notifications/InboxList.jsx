import { Bell } from 'lucide-react'

import { Card, EmptyState } from '@/components/common'
import { NotificationRow } from './NotificationRow'
import { groupByDay } from '@/utils/notifications'

export function InboxList({
  rows,
  onOpen,
  onToggleRead,
  busy = false,
  title = 'Feed',
  subtitle,
  actions,
  empty = null,
  className,
}) {
  const groups = groupByDay(rows)

  return (
    <Card
      title={title}
      subtitle={subtitle ?? `${rows.length} notification${rows.length === 1 ? '' : 's'}`}
      action={actions}
      bodyClassName="p-0"
      className={className}
    >
      {groups.length === 0 ? (
        <div className="p-4">
          {empty ?? (
            <EmptyState
              icon={Bell}
              title="Nothing needs you right now"
              description="New stock alerts, purchase updates and inventory activity appear here as they are recorded."
            />
          )}
        </div>
      ) : (
        <div className="divide-y divide-edge">
          {groups.map((group) => {
            const fresh = group.rows.filter((row) => row.unread).length
            return (
              <section key={group.key} aria-label={group.label}>
                <header className="flex flex-wrap items-center justify-between gap-2 bg-white/[0.02] px-4 py-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-mute">
                    {group.label}
                  </p>
                  <p className="text-[11px] text-mute/70">
                    {fresh > 0 ? `${fresh} new · ` : ''}
                    {group.rows.length} alert{group.rows.length === 1 ? '' : 's'}
                  </p>
                </header>
                <ul className="divide-y divide-edge">
                  {group.rows.map((row) => (
                    <NotificationRow
                      key={row.id}
                      row={row}
                      onOpen={onOpen}
                      onToggleRead={onToggleRead}
                      busy={busy}
                    />
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </Card>
  )
}

export default InboxList
