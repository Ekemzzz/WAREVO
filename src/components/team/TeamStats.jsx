import { ShieldOff, UserCheck, UserPlus, Users } from 'lucide-react'

import { StatCard } from '@/components/dashboard/StatCard'
import { formatRelativeTime } from '@/utils/format'
import { ROLE_LIST } from '@/utils/team'

const count = (value, role) => `${value} ${value === 1 ? role.label : role.plural}`

// Who the workspace has, in four figures that are all counts of the rows on screen.

//  Nothing here is stored: `summarizeTeam()` walks the same member rows the table renders, so
//  a card and the roster below it cannot disagree, and there is no counter that could drift
//  out of step. The split sits under the total because "12 people" answers the wrong question
//  — what matters operationally is how many of them can reach settings and the team.

//  The total counts seats, not rows: an invitation is an offer the workspace has made and not
//  yet a person who belongs here, so it is carried by the third card instead. Whether a row sits
//  behind a real account is a fact about one member, so it is read per row in `MemberDetail`
//  rather than added up into a figure that would mix members with offers.
 
export function TeamStats({ stats, className }) {
  if (!stats) return null

  const split = ROLE_LIST.filter((role) => (stats.byRole?.[role.value] ?? 0) > 0)
    .map((role) => count(stats.byRole[role.value], role))
    .join(' · ')

  const pending = stats.invited ?? 0
  const waiting = stats.expired
    ? `${stats.expired} invitation${stats.expired === 1 ? '' : 's'} aged out and cannot be re-sent`
    : pending
      ? 'They hold no access until a sign-in answers that address'
      : 'Nothing is waiting on an answer'

  const stopped = stats.suspended ?? 0
  // Rows the workspace has written to but nobody has answered: listed on their own tab, so the
  // tile says where they went instead of leaving a reader to count rows and find a difference.
  const offers = Math.max((stats.total ?? 0) - (stats.seats ?? 0), 0)

  return (
    <section className={`grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 ${className ?? ''}`}>
      <StatCard
        index={0}
        label="On the roster"
        value={stats.seats}
        icon={Users}
        tone="accent"
        caption={
          split
            ? `${split}${offers ? ` · ${offers} offer${offers === 1 ? '' : 's'} listed under Invitations` : ''}`
            : 'Nobody has been added yet'
        }
      />
      <StatCard
        index={1}
        label="Active"
        value={stats.active}
        icon={UserCheck}
        tone="teal"
        caption={
          stats.lastSeen
            ? `Most recent sign-in ${formatRelativeTime(stats.lastSeen)}`
            : 'No member row on this roster has been signed in on'
        }
      />
      <StatCard
        index={2}
        label="Awaiting an answer"
        value={pending}
        icon={UserPlus}
        tone={stats.expired ? 'warning' : 'teal'}
        caption={waiting}
      />
      <StatCard
        index={3}
        label="Access stopped"
        value={stopped}
        icon={ShieldOff}
        tone={stopped ? 'danger' : 'accent'}
        caption={
          stopped
            ? 'The rows stay, and so does everything they recorded'
            : 'Nobody is suspended on this roster'
        }
      />
    </section>
  )
}
