import { ScrollText } from 'lucide-react'

import { EmptyState } from '@/components/common'
import { formatDate, formatRelativeTime } from '@/utils/format'
import { RoleBadge } from './meta'


//   What the roster did to whom.
 
//  `teamService` writes one entry per accepted change, from the row it actually touched, so
//  the feed is a record of writes rather than a claim about intentions. The role tag is the
//  role in force on that row at the time: when a member is demoted, the earlier promotion
//  still reads as it happened, which is the only version of the story that is useful after
//  somebody asks how a sale came to be filed under a Staff account.
 
export function ActivityFeed({ activity = [], limit = 0 }) {
  const rows = limit > 0 ? activity.slice(0, limit) : activity

  if (!rows.length) {
    return (
      <EmptyState
        icon={ScrollText}
        title="No roster changes recorded yet"
        description="An invitation, a role change, a suspension or a removal each leave a line here. Nothing on this feed is written by anything other than a change that went through."
      />
    )
  }

  return (
    <ul className="space-y-2.5">
      {rows.map((entry) => (
        <li
          key={entry.id}
          className="flex flex-wrap items-baseline gap-x-2 gap-y-1.5 rounded-lg border border-edge bg-base/40 px-3.5 py-2.5"
        >
          <span className="text-xs font-medium text-ink">{entry.actor}</span>
          <span className="text-xs text-mute">{entry.action}</span>
          <span className="text-xs font-medium text-teal-soft">{entry.target}</span>
          {entry.role && <RoleBadge role={entry.role} className="scale-95" />}
          {entry.detail && <span className="text-xs text-mute/80">{entry.detail}</span>}
          <span
            className="ml-auto whitespace-nowrap text-[11px] text-mute/70"
            title={formatDate(new Date(entry.at))}
          >
            {formatRelativeTime(new Date(entry.at))}
          </span>
        </li>
      ))}
    </ul>
  )
}
