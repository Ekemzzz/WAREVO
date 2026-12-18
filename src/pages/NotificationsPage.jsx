import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCheck,
  Clock,
  Database,
  Eye,
  Inbox,
  Info,
  RefreshCw,
  WifiOff,
} from 'lucide-react'

import { Badge, Button, Card, EmptyState, Tabs } from '@/components/common'
import {
  InboxList,
  NotificationSkeleton,
  NotificationStats,
  NotificationTypeChips,
  buildNotificationColumns,
} from '@/components/notifications'
import { RecordTable } from '@/components/table/RecordTable'
import PageHeader from '@/components/layout/PageHeader'
import { useInbox } from '@/context/InboxContext'
import { useToast } from '@/context/ToastContext'
import { NOTIFICATION_SEVERITIES, NOTIFICATION_TYPE_LIST, selectAttention } from '@/utils/notifications'

const historyFilters = [
  {
    key: 'type',
    allLabel: 'All types',
    options: NOTIFICATION_TYPE_LIST.map((spec) => ({ value: spec.value, label: spec.label })),
  },
  {
    key: 'severity',
    allLabel: 'Any weight',
    width: 'w-36',
    options: Object.values(NOTIFICATION_SEVERITIES).map((spec) => ({ value: spec.value, label: spec.label })),
  },
  {
    key: 'status',
    allLabel: 'Any state',
    width: 'w-36',
    options: [
      { value: 'open', label: 'Still open' },
      { value: 'resolved', label: 'Resolved' },
      { value: 'logged', label: 'Logged' },
    ],
  },
  {
    key: 'read',
    allLabel: 'Read or unread',
    width: 'w-40',
    options: [
      { value: 'unread', label: 'Unread' },
      { value: 'read', label: 'Acknowledged' },
    ],
    match: (row, value) => (value === 'unread' ? Boolean(row.unread) : !row.unread),
  },
]


//  The notification centre: what still needs somebody, and the register behind it.

//  Two views of one read. The centre shows rows that are unread or whose condition is
//  still open on the shelf; history is the same rows read strictly by time, searchable
//  and filterable. Both come from the single feed `InboxProvider` holds, so the header
//  bell, the sidebar badge and this page cannot quote different numbers.
 
//  Nothing is computed in the render beyond filtering rows the utils already describe:
//  counts come from `stats`, grouping from `groupByDay`, and every sentence from the
//  stored row that `describe()` wrote when the alert was raised.
 
export default function NotificationsPage() {
  const navigate = useNavigate()
  const { push } = useToast()
  const {
    status,
    error,
    rows,
    history,
    attention,
    stats,
    facets,
    routing,
    limits,
    live,
    persistedIn,
    busy,
    reload,
    markRead,
    markUnread,
    markAllRead,
    unreadCount,
  } = useInbox()

  const [tab, setTab] = useState('centre')
  const [type, setType] = useState('')
  const [includeRead, setIncludeRead] = useState(false)

  const centre = useMemo(() => {
    const scoped = selectAttention(rows, { includeRead })
    return type ? scoped.filter((row) => row.type === type) : scoped
  }, [rows, includeRead, type])

  
  //  Acknowledgements go to the store before the screen changes. A failed write is
  //  announced rather than swallowed: an alert that silently stays unread on the server
  //  is an obligation this screen would be pretending to have cleared.
   
  const settle = (produce, failure) =>
    Promise.resolve()
      .then(produce)
      .catch(() => push({ title: 'The alert was not updated', description: failure, tone: 'danger' }))

  const toggleRead = (row) =>
    settle(
      () => (row.unread ? markRead(row.id) : markUnread(row.id)),
      row.unread
        ? 'It could not be marked as read, so it is still counting as new.'
        : 'It could not be put back, so it will not reappear in the bell.',
    )

  const openRow = (row, { acknowledge = true } = {}) => {
    if (acknowledge && row.unread) toggleRead(row)
    if (row.to) navigate(row.to)
  }

  const readEverything = () =>
    settle(markAllRead, 'Some alerts may still be waiting for you in the bell.')

  const columns = useMemo(
    () => buildNotificationColumns({ onOpen: openRow, onToggleRead: toggleRead, busy }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy, markRead, markUnread],
  )

  const liveLabel = live === 'postgres_changes' ? 'Supabase Realtime' : 'this session'

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Stock alerts, documents recorded and inventory activity worth a second look."
      >
        <Badge tone={unreadCount ? 'accent' : 'neutral'}>
          {unreadCount ? `${unreadCount} unread` : 'Nothing unread'}
        </Badge>
        <Button variant="secondary" onClick={reload} disabled={status === 'loading'}>
          <RefreshCw className={busy ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
          Reload
        </Button>
        <Button onClick={readEverything} disabled={unreadCount === 0 || busy}>
          <CheckCheck className="h-4 w-4" />
          Mark all read
        </Button>
      </PageHeader>

      {status === 'loading' && <NotificationSkeleton />}

      {status === 'error' && rows.length === 0 && (
        <EmptyState
          icon={WifiOff}
          title="Notifications could not be loaded"
          description={error?.message ?? 'The alert query did not return, so nothing below is a measurement.'}
        >
          <Button onClick={reload}>
            <RefreshCw className="h-4 w-4" />
            Try again
          </Button>
        </EmptyState>
      )}

      {status === 'ready' && (
        <>
          {error && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                The feed could not be refreshed ({error.message ?? 'the alert query did not return'}). What is on
                screen is the last read, not the current shelf.
              </p>
            </div>
          )}

          <NotificationStats stats={stats} routing={routing} />

          <Tabs
            value={tab}
            onChange={setTab}
            className="mt-6 w-fit"
            items={[
              { value: 'centre', label: 'Notification centre', icon: Inbox, count: attention.length },
              { value: 'history', label: 'History', icon: Clock, count: history.length },
            ]}
          />

          {tab === 'centre' && (
            <div className="mt-4">
              <NotificationTypeChips
                facets={facets}
                value={type}
                onChange={setType}
                total={stats?.total ?? 0}
                className="mb-4"
              />
              <InboxList
                rows={centre}
                onOpen={openRow}
                onToggleRead={toggleRead}
                busy={busy}
                title={type ? `${NOTIFICATION_TYPE_LIST.find((spec) => spec.value === type)?.label ?? ''} alerts` : 'Needs attention'}
                subtitle={
                  includeRead
                    ? 'Every alert on the feed, read ones included'
                    : `${attention.length} unread or still open · ${stats?.today ?? 0} arrived today`
                }
                actions={
                  <Button variant="ghost" size="sm" onClick={() => setIncludeRead((value) => !value)}>
                    <Eye className="h-3.5 w-3.5" />
                    {includeRead ? 'Only what needs attention' : 'Include read'}
                  </Button>
                }
                empty={
                  <EmptyState
                    icon={CheckCheck}
                    title={type ? `No ${NOTIFICATION_TYPE_LIST.find((spec) => spec.value === type)?.label.toLowerCase()} alerts pending` : 'Nothing needs you right now'}
                    description={
                      type
                        ? 'Switch back to all types to see the rest of the feed, or open History for what has already been dealt with.'
                        : 'Every alert has been acknowledged and no SKU is at or under its reorder point. New activity appears here as it is recorded.'
                    }
                  >
                    {(type || includeRead) && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setType('')
                          setIncludeRead(false)
                        }}
                      >
                        <RefreshCw className="h-4 w-4" />
                        Clear the filters
                      </Button>
                    )}
                  </EmptyState>
                }
              />
            </div>
          )}

          {tab === 'history' && (
            <div className="mt-4">
              <RecordTable
                title="Notification history"
                subtitle={`${history.length} alerts on this feed · kept in ${persistedIn}`}
                columns={columns}
                rows={history}
                searchPlaceholder="Search alerts, SKUs, documents…"
                searchKeys={['title', 'body', 'sku', 'ref', 'product', 'user']}
                filters={historyFilters}
                initialSort={{ key: 'createdAt', dir: 'desc' }}
                pageSize={12}
                pageSizeOptions={[12, 25, 50]}
                emptyMessage="No alert matches these filters. History covers the records this business holds."
              />
            </div>
          )}

          <Card
            className="mt-4"
            title="How this feed is built"
            subtitle={`Alerts are raised by the registers themselves, stored in ${persistedIn} and pushed to an open screen over ${liveLabel}.`}
            action={
              <span className="inline-flex items-center gap-1.5 text-xs text-mute">
                <Database className="h-3.5 w-3.5" />
                {persistedIn}
              </span>
            }
          >
            <ul className="space-y-2 text-xs leading-relaxed text-mute">
              <li className="flex gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-soft" />
                <span>
                  A low-stock alert fires when an item reaches the minimum stock level configured on it, and stays
                  open until the shelf leaves that condition, one row per SKU, not one per movement.
                </span>
              </li>
              <li className="flex gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-soft" />
                <span>
                  A document announces itself once: an invoice or a goods receipt gets a row, and the ledger lines
                  behind it are not repeated here.
                </span>
              </li>
              {(limits ?? []).map((line) => (
                <li key={line} className="flex gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                  <span>{line}</span>
                </li>
              ))}
              <li className="flex gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mute/70" />
                <span>
                  Settings → Notification preferences routes this feed: a type switched off there
                  stops writing new alerts here and hides the rows already stored for it, and
                  switching it back brings those rows with it. A type that is off says so on this
                  card, with the count of stored alerts it is holding back.
                </span>
              </li>
            </ul>
          </Card>
        </>
      )}
    </div>
  )
}
