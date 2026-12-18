import { Building2, History } from 'lucide-react'

import { Badge, EmptyState, FactRow } from '@/components/common'
import { formatDate, formatRelativeTime } from '@/utils/format'
import { fieldLabel } from '@/utils/settings'


//  The identity strip: which workspace this is, where its values are kept, and when the
//  screen last wrote. `persistedIn` comes from the service rather than from a caption, so
//  the page cannot claim PostgreSQL while it is still saving into localStorage.
 
export function SettingsSummary({ business, legalId = null, persistedIn, source, savedAt, changeCount, canManage }) {
  return (
    <div className="rounded-xl border border-edge bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal/12 text-teal-soft">
            <Building2 className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">{business?.name ?? 'No business on this session'}</p>
            <p className="mt-0.5 text-xs text-mute">
              {business?.id ? `Workspace ${business.id}` : 'Settings are read-only until a business is attached.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={canManage ? 'accent' : 'warning'}>
            {canManage ? 'You can change workspace settings' : 'Read-only for your role'}
          </Badge>
          <Badge tone={source === 'supabase' ? 'teal' : 'neutral'}>
            {source === 'supabase' ? 'Supabase connected' : 'Demo mode'}
          </Badge>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
        <FactRow label="Values stored in">{persistedIn ?? '—'}</FactRow>
        <FactRow label="Last saved from this screen">
          {savedAt ? `${formatDate(new Date(savedAt))} · ${formatRelativeTime(new Date(savedAt))}` : 'Nothing saved yet'}
        </FactRow>
        <FactRow label="Changes recorded here">{changeCount ?? 0}</FactRow>
        <FactRow label="Registration number">{legalId || 'Not on file'}</FactRow>
      </div>
    </div>
  )
}


export function ChangeLog({ changes = [], limit = 0 }) {
  const rows = limit > 0 ? changes.slice(0, limit) : changes
  if (!rows.length) {
    return (
      <EmptyState
        icon={History}
        title="Nothing has been changed from this screen"
        description="Once a profile field, a format, a logo or an alert switch moves, it is recorded here with the value it had before."
      />
    )
  }

  return (
    <ul className="space-y-2.5">
      {rows.map((entry) => (
        <li key={entry.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-lg border border-edge bg-base/40 px-3.5 py-2.5">
          <span className="text-xs font-medium text-ink">{entry.actor}</span>
          <span className="text-xs text-mute">{entry.action}</span>
          <span className="text-xs font-medium text-teal-soft">{fieldLabel(entry.field)}</span>
          <span className="text-xs text-mute">
            from <span className="text-mute/80 line-through decoration-mute/40">{entry.from}</span> to{' '}
            <span className="text-ink">{entry.to}</span>
          </span>
          <span className="ml-auto whitespace-nowrap text-[11px] text-mute/70" title={formatDate(new Date(entry.at))}>
            {formatRelativeTime(new Date(entry.at))}
          </span>
        </li>
      ))}
    </ul>
  )
}
