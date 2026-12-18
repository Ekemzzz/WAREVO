import { Check, ExternalLink, Undo2 } from 'lucide-react'

import { IconButton, Tooltip } from '@/components/common'
import {
  NotificationStateChip,
  NotificationTile,
  NotificationTypeTag,
} from './notificationMeta'
import { cn } from '@/utils/cn'
import { formatRelativeTime } from '@/utils/format'

export function NotificationRow({ row, onOpen, onToggleRead, busy = false, className }) {
  const unread = Boolean(row.unread)
  const link = row.to || null

  return (
    <li
      className={cn(
        'flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-white/[0.03]',
        unread && 'bg-teal/[0.045]',
        className,
      )}
    >
      <NotificationTile row={row} className="mt-0.5" />

      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onOpen?.(row)}
          className="block w-full rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
        >
          <span className="flex items-center gap-2">
            <span
              className={cn(
                'text-sm leading-snug',
                unread ? 'font-semibold text-ink' : 'font-medium text-ink/75',
              )}
            >
              {row.title}
            </span>
            {unread && (
              <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-teal-soft">
                <span className="h-1.5 w-1.5 rounded-full bg-teal" aria-hidden="true" />
                New
              </span>
            )}
          </span>
          <span className="mt-1 block text-xs leading-relaxed text-mute">{row.body}</span>
        </button>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-mute/70">
          <NotificationTypeTag type={row.type} severity={row.severity} />
          {row.ref && <span className="font-medium text-ink/60">{row.ref}</span>}
          {row.sku && row.sku !== row.ref && <span className="font-mono">{row.sku}</span>}
          <span>{formatRelativeTime(row.createdAt)}</span>
          {row.user && <span>· {row.user}</span>}
          {row.updatedAt && (
            <span>· updated {formatRelativeTime(row.updatedAt)}</span>
          )}
        </div>

        {/* The sentence that says why a condition stopped being open, or how it was read. */}
        {row.note && (
          <p className="mt-1.5 border-l-2 border-edge pl-2 text-[11px] leading-relaxed text-mute/70">
            {row.note}
          </p>
        )}
      </div>

      <div className="flex shrink-0 flex-col items-end gap-2">
        <NotificationStateChip row={row} />
        <div className="flex items-center gap-1">
          {link && (
            <Tooltip label={row.actionLabel ?? 'Open the record'}>
              <IconButton
                aria-label={`Open ${row.ref || row.sku || 'the record'} this alert points at`}
                onClick={() => onOpen?.(row, { acknowledge: false })}
              >
                <ExternalLink className="h-4 w-4" />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip label={unread ? 'Mark as read' : 'Mark as unread'}>
            <IconButton
              aria-label={unread ? `Mark “${row.title}” as read` : `Mark “${row.title}” as unread`}
              disabled={busy}
              onClick={() => onToggleRead?.(row)}
            >
              {unread ? <Check className="h-4 w-4" /> : <Undo2 className="h-4 w-4" />}
            </IconButton>
          </Tooltip>
        </div>
      </div>
    </li>
  )
}

export default NotificationRow
