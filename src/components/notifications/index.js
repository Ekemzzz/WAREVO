// The notification centre's parts: the day-grouped feed, one row of it, the four count
// cards, the type strip, the history register's columns and the loading state. Icons and
// tones live in notificationMeta.jsx, and every word and figure comes from the stored row
// that src/utils/notifications.js wrote, so the bell and these components cannot disagree.
export { InboxList } from './InboxList'
export { buildNotificationColumns } from './notificationColumns'
export {
  NotificationStateChip,
  NotificationTile,
  NotificationTypeTag,
  SeverityChip,
  notificationIcon,
} from './notificationMeta'
export { NotificationRow } from './NotificationRow'
export { NotificationSkeleton } from './NotificationSkeleton'
export { NotificationStats } from './NotificationStats'
export { NotificationTypeChips } from './NotificationTypeChips'
