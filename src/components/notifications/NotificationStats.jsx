import { BellRing, Gauge, ListChecks, PackageX } from 'lucide-react'

import { StatCard } from '@/components/dashboard/StatCard'
import { formatDate } from '@/utils/format'


//  The four figures the notification centre leads with.
//  Every one of them is a count of the rows on screen, taken from `summarizeNotifications()`
//  in the same read that produced the list — there is no stored counter to drift out of
//  step with the feed, and no number here that the list cannot be scrolled to and checked.

//  `unread` and `open` are deliberately separate cards. A manager can have read an alert
//  and still not have fixed the shelf, and the reverse is true: only the pair of them
//  tells you whether the inbox is quiet because work was done or because nobody looked.
 
export function NotificationStats({ stats, routing = null, className }) {
  if (!stats) return null

  const withheld = routing?.withheld ?? 0

  const acknowledged =
    stats.unread > 0
      ? `${stats.read} already acknowledged`
      : 'Nothing is waiting to be acknowledged'

  const conditions =
    stats.open > 0
      ? `${stats.openCritical} of ${stats.open} at zero on hand`
      : 'No SKU is at or under its reorder point'

  const critical =
    stats.openCritical > 0
      ? 'Cannot be sold until a receipt books units in'
      : stats.resolved > 0
        ? `${stats.resolved} condition${stats.resolved === 1 ? '' : 's'} resolved so far`
        : 'Nothing has run out on this feed'

  const span =
    stats.oldest != null
      ? `Earliest ${formatDate(new Date(stats.oldest), { dateStyle: 'medium' })} · ${stats.today} arrived today`
      : 'Nothing has met an alert condition yet'

  // Said on the card that counts the feed, because it is the feed that shrinks.
  const routed = withheld
    ? ` · ${withheld} stored ${withheld === 1 ? 'alert' : 'alerts'} kept off this feed by alert routing`
    : ''

  return (
    <section className={`grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 ${className ?? ''}`}>
      <StatCard
        index={0}
        label="Unread"
        value={stats.unread}
        icon={BellRing}
        tone="accent"
        caption={acknowledged}
      />
      <StatCard
        index={1}
        label="Open stock conditions"
        value={stats.open}
        icon={Gauge}
        tone="warning"
        caption={conditions}
      />
      <StatCard
        index={2}
        label="Out of stock now"
        value={stats.openCritical}
        icon={PackageX}
        tone="danger"
        caption={critical}
      />
      <StatCard
        index={3}
        label={withheld ? 'Alerts on this feed' : 'Alerts on file'}
        value={stats.total}
        icon={ListChecks}
        tone="teal"
        caption={`${span}${routed}`}
      />
    </section>
  )
}

export default NotificationStats
