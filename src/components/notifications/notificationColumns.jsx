import { Check, ExternalLink, Undo2 } from 'lucide-react'

import { IconButton, Tooltip } from '@/components/common'
import {
  NotificationStateChip,
  NotificationTile,
  NotificationTypeTag,
  SeverityChip,
} from './notificationMeta'
import { parseDate } from '@/utils/date'
import { formatDate, formatRelativeTime } from '@/utils/format'
import { typeLabel } from '@/utils/notifications'

/** One timestamp drives the label, the sort and the filter, so they cannot diverge. */
const atValue = (row) => (row.createdAt ? (parseDate(row.createdAt)?.getTime() ?? null) : null)

export function buildNotificationColumns({ onOpen, onToggleRead, busy = false }) {
  return [
    {
      key: 'title',
      label: 'Notification',
      sortable: true,
      sortValue: (row) => row.title,
      render: (row) => (
        <div className="flex min-w-0 items-start gap-2.5">
          <NotificationTile row={row} size="sm" />
          <div className="min-w-0">
            <p className={row.unread ? 'truncate text-sm font-semibold text-ink' : 'truncate text-sm text-ink/80'}>
              {row.title}
            </p>
            <p className="mt-0.5 max-w-[34rem] truncate text-xs text-mute/70">{row.body}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'type',
      label: 'Type',
      sortable: true,
      sortValue: (row) => typeLabel(row.type),
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <NotificationTypeTag type={row.type} severity={row.severity} />
          <SeverityChip severity={row.severity} className="!px-2 !py-0 !text-[10px]" />
        </div>
      ),
    },
    {
      key: 'related',
      label: 'Record',
      sortable: true,
      sortValue: (row) => row.ref ?? row.sku ?? null,
      render: (row) => (
        <div className="min-w-0">
          {row.ref ? (
            <p className="truncate font-medium text-ink/80">{row.ref}</p>
          ) : (
            <p className="truncate text-mute/60">No document reference</p>
          )}
          <p className="truncate text-xs text-mute/70">
            {row.product || row.sku || (row.quantity != null ? `${row.quantity} on hand` : '—')}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'State',
      sortable: true,
      sortValue: (row) => `${row.status}:${row.resolution ?? ''}`,
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <NotificationStateChip row={row} />
          {row.status === 'resolved' && row.resolvedAt && (
            <span className="text-[11px] text-mute/60">{formatRelativeTime(row.resolvedAt)}</span>
          )}
        </div>
      ),
    },
    {
      key: 'createdAt',
      label: 'Raised',
      sortable: true,
      defaultDir: 'desc',
      sortValue: atValue,
      render: (row) => (
        <div>
          <p className="text-ink/80">{formatDate(row.createdAt ?? null, { dateStyle: 'medium' })}</p>
          <p className="text-xs text-mute/70">
            {formatDate(row.createdAt ?? null, { timeStyle: 'short' })} · {formatRelativeTime(row.createdAt)}
          </p>
        </div>
      ),
    },
    {
      key: 'readAt',
      label: 'Acknowledged',
      sortable: true,
      sortValue: (row) => (row.readAt ? (parseDate(row.readAt)?.getTime() ?? null) : null),
      render: (row) =>
        row.readAt ? (
          <div>
            <p className="text-xs text-mute">{formatDate(row.readAt, { timeStyle: 'short' })}</p>
            <p className="text-[11px] text-mute/60">{formatRelativeTime(row.readAt)}</p>
          </div>
        ) : (
          <span className="text-xs font-medium text-teal-soft">Unread</span>
        ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="flex justify-end gap-1">
          {row.to && (
            <Tooltip label={row.actionLabel ?? 'Open the record'}>
              <IconButton
                aria-label={`Open ${row.ref || row.sku || 'the record'} for “${row.title}”`}
                onClick={() => onOpen?.(row, { acknowledge: false })}
              >
                <ExternalLink className="h-4 w-4" />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip label={row.unread ? 'Mark as read' : 'Mark as unread'}>
            <IconButton
              aria-label={row.unread ? `Mark “${row.title}” as read` : `Mark “${row.title}” as unread`}
              disabled={busy}
              onClick={() => onToggleRead?.(row)}
            >
              {row.unread ? <Check className="h-4 w-4" /> : <Undo2 className="h-4 w-4" />}
            </IconButton>
          </Tooltip>
        </div>
      ),
    },
  ]
}

export default buildNotificationColumns
