import { Link } from 'react-router-dom'
import { ArrowUpRight, BellOff } from 'lucide-react'

import { AccessNote, Badge, Button, Toggle } from '@/components/common'
import { notificationIcon } from '@/components/notifications'
import { cn } from '@/utils/cn'
import { NOTIFICATION_TYPE_LIST } from '@/utils/notifications'
import { isInAppEnabled } from '@/utils/settings'
import { FormFooter } from './meta'

const LABELS = NOTIFICATION_TYPE_LIST.reduce(
  (acc, type) => ({ ...acc, [type.value]: type.label }),
  {},
)

/** Which types the draft moves, in the vocabulary's own words. */
export function routingDirtyLabels(draft, stored) {
  return NOTIFICATION_TYPE_LIST.filter((type) => isInAppEnabled(draft, type.value) !== isInAppEnabled(stored, type.value)).map(
    (type) => LABELS[type.value],
  )
}

/** Draft → the object the service stores. Shape is fixed here so nothing else invents it. */
export function toPreferencePayload(draft) {
  return NOTIFICATION_TYPE_LIST.reduce(
    (acc, type) => ({ ...acc, [type.value]: { inApp: isInAppEnabled(draft, type.value) } }),
    {},
  )
}

// Alert routing — the six types, and whether each one still reaches the inbox.

export function AlertRoutingCard({
  draft,
  stored,
  onChange,
  onSave,
  onRevert,
  onAllOn,
  busy = false,
  canManage = true,
  lockedReason = null,
  impact = null,
}) {
  const dirtyList = routingDirtyLabels(draft, stored)
  const dirty = dirtyList.length > 0
  const off = NOTIFICATION_TYPE_LIST.filter((type) => !isInAppEnabled(draft, type.value))

  return (
    <form onSubmit={onSave} className="space-y-4">
      <AccessNote>{lockedReason}</AccessNote>

      <div className="space-y-2.5">
        {NOTIFICATION_TYPE_LIST.map((type) => {
          const Icon = notificationIcon(type.value)
          const on = isInAppEnabled(draft, type.value)
          const count = impact?.byType?.[type.value] ?? 0
          return (
            <div
              key={type.value}
              className={cn(
                'flex flex-wrap items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors',
                on ? 'border-edge bg-base/40' : 'border-warning/35 bg-warning/[0.05]',
              )}
            >
              <span
                className={cn(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                  on ? 'bg-teal/12 text-teal-soft' : 'bg-warning/12 text-warning',
                )}
                aria-hidden="true"
              >
                {on ? <Icon className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
              </span>

              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                  {type.label}
                  <Badge tone={type.defaultSeverity === 'danger' ? 'danger' : type.defaultSeverity === 'warning' ? 'warning' : 'neutral'}>
                    {type.nature === 'state' ? 'Condition' : 'Event'}
                  </Badge>
                  {count > 0 && (
                    <span className="text-[11px] text-mute">
                      {count} stored {count === 1 ? 'alert' : 'alerts'}
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-xs leading-5 text-mute">{type.blurb}</p>
                <p className={cn('mt-1 text-[11px] leading-5', on ? 'text-mute/80' : 'text-warning/90')}>
                  {on
                    ? 'Arrives in the bell and the notification centre.'
                    : `Hidden: no new ${type.label.toLowerCase()} alerts are written, and the ${
                        count
                      } already stored ${count === 1 ? 'row leaves' : 'rows leave'} the screen. Nothing is deleted, switching it back brings them with it.`}
                </p>
              </div>

              <Toggle
                checked={on}
                onChange={(next) => onChange(type.value, next)}
                disabled={busy || !canManage}
                label={`${type.label} in the inbox`}
              />
            </div>
          )
        })}
      </div>

      {off.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-mute">
          <span className="font-medium text-ink">
            {off.length} of {NOTIFICATION_TYPE_LIST.length} types switched off
          </span>
          {impact?.withheld > 0 && (
            <span>
              · {impact.withheld} stored {impact.withheld === 1 ? 'alert is' : 'alerts are'} hidden from the inbox right now
            </span>
          )}
          <Link
            to="/notifications"
            className="inline-flex items-center gap-1 text-teal-soft hover:underline"
          >
            Open the notification centre
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        </p>
      )}

      <p className="text-[11px] leading-5 text-mute/80">
        These switches decide what reaches the in-app inbox. There is no email or SMS transport in
        this build to route an alert to, so a type switched off here is simply absent from the
        workspace rather than being sent somewhere else, and an invitation is recorded and shown,
        never posted to the address it names.
      </p>

      {off.length > 0 && (
        <Button type="button" variant="ghost" size="sm" onClick={onAllOn} disabled={busy || !canManage}>
          Switch every type back on
        </Button>
      )}

      <FormFooter
        dirty={dirty}
        dirtyLabels={dirtyList}
        busy={busy}
        canSave={canManage}
        onSave={onSave}
        onRevert={onRevert}
        saveLabel="Save alert routing"
      />
    </form>
  )
}
