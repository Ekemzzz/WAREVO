import { useNavigate } from 'react-router-dom'
import { AlertTriangle, Bell, CheckCheck, Inbox, Loader2 } from 'lucide-react'

import { Dropdown } from '@/components/common'
import { NotificationTile } from '@/components/notifications'
import { useInbox } from '@/context/InboxContext'
import { cn } from '@/utils/cn'
import { formatRelativeTime } from '@/utils/format'

export default function NotificationDropdown() {
  const navigate = useNavigate()
  const { recent, status, unreadCount, markRead, markAllRead, busy } = useInbox()
  const loading = status === 'loading'

  const open = (close, row) => {
    close()
    if (!row) {
      navigate('/notifications')
      return
    }
    if (row.unread) markRead(row.id)
    navigate(row.to ?? '/notifications')
  }

  return (
    <Dropdown
      panelClassName="w-[21rem] max-w-[calc(100vw-2rem)]"
      trigger={({ open: isOpen, toggle }) => (
        <button
          onClick={toggle}
          aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ', none unread'}`}
          aria-expanded={isOpen}
          className={cn(
            'relative flex h-9 w-9 items-center justify-center rounded-lg text-mute transition-colors hover:bg-white/5 hover:text-ink',
            isOpen && 'bg-white/5 text-ink',
          )}
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-warning ring-2 ring-panel" />
          )}
        </button>
      )}
    >
      {({ close }) => (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-edge px-4 py-3">
            <p className="text-sm font-semibold text-ink">
              Notifications{' '}
              {unreadCount > 0 && (
                <span className="text-xs font-medium text-accent-soft">· {unreadCount} unread</span>
              )}
            </p>
            <button
              type="button"
              onClick={markAllRead}
              disabled={unreadCount === 0 || busy}
              className="inline-flex items-center gap-1 text-xs text-mute transition-colors hover:text-teal-soft disabled:pointer-events-none disabled:opacity-45"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          </div>

          {loading ? (
            <p className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-mute">
              <Loader2 className="h-4 w-4 animate-spin text-teal-soft" />
              Reading this business’s alerts…
            </p>
          ) : status === 'error' ? (
            <div className="flex items-start gap-2.5 px-4 py-6 text-sm text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                The alert feed did not load.
                <button
                  type="button"
                  onClick={() => open(close)}
                  className="mt-1 block text-xs font-medium text-teal-soft underline-offset-2 hover:underline"
                >
                  Open the notification centre
                </button>
              </p>
            </div>
          ) : recent.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-mute">
              Nothing is waiting for you. New stock alerts, documents and inventory activity appear here as they
              are recorded.
            </p>
          ) : (
            <ul className="max-h-96 overflow-y-auto py-1">
              {recent.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => open(close, row)}
                    className="flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors hover:bg-white/5"
                  >
                    <NotificationTile row={row} size="sm" className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          'block truncate text-sm',
                          row.unread ? 'font-medium text-ink' : 'text-mute',
                        )}
                      >
                        {row.title}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-xs text-mute/70">
                        {formatRelativeTime(row.createdAt)}
                        {row.status === 'open' && (
                          <span className="rounded-full bg-warning/12 px-1.5 py-0.5 text-[10px] font-medium text-warning">
                            still open
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            onClick={() => open(close)}
            className="flex w-full items-center justify-center gap-1.5 border-t border-edge px-4 py-2.5 text-center text-xs font-medium text-teal-soft transition-colors hover:bg-white/5"
          >
            <Inbox className="h-3.5 w-3.5" />
            Open the notification centre
          </button>
        </>
      )}
    </Dropdown>
  )
}
