// ---------------------------------------------------------------------------
// Notification vocabulary, copy and maths.
//
// Six kinds of thing are worth interrupting an inventory manager for, and this
// file defines each one exactly once: what it is called, how loud it is, the
// sentence the inbox shows, which record it points at, and the key that stops
// the same alert firing on every read. No records and no React live here —
// `notificationsService` stores what `describe()` returns, and the components
// take their icons and tones from components/notifications/notificationMeta.jsx.
//
// The import list is deliberately short: dates and number formatting only.
// Notifications are generated *by* the registers, so a register must never have
// to import this module back to say so — the write paths hand a plain event over
// and this file turns it into words.
// ---------------------------------------------------------------------------

import { DAY_MS, isoDay, parseDate, startOfDay } from '@/utils/date'
import { formatCurrency, formatNumber } from '@/utils/format'

/**
 * The six notification types the module produces. `state` marks the two that
 * describe a *condition* the shelf can leave again (so they can be resolved) as
 * against the four that describe something that *happened* (always historical).
 */
export const NOTIFICATION_TYPES = {
  low_stock: {
    value: 'low_stock',
    label: 'Low Stock',
    short: 'Low',
    nature: 'state',
    defaultSeverity: 'warning',
    blurb: 'An item has reached the minimum stock level configured on it.',
  },
  out_of_stock: {
    value: 'out_of_stock',
    label: 'Out of Stock',
    short: 'Out',
    nature: 'state',
    defaultSeverity: 'danger',
    blurb: 'An item is at zero on hand and cannot be sold until something lands.',
  },
  new_purchase: {
    value: 'new_purchase',
    label: 'New Purchase',
    short: 'Purchase',
    nature: 'event',
    defaultSeverity: 'info',
    blurb: 'A purchase order was raised, placed with a supplier, or booked in at the door.',
  },
  new_sale: {
    value: 'new_sale',
    label: 'New Sale',
    short: 'Sale',
    nature: 'event',
    defaultSeverity: 'success',
    blurb: 'An invoice was recorded at the counter or online.',
  },
  stock_adjustment: {
    value: 'stock_adjustment',
    label: 'Stock Adjustment',
    short: 'Adjustment',
    nature: 'event',
    defaultSeverity: 'warning',
    blurb: 'A counted adjustment, damage write-off, return or transfer moved the book.',
  },
  inventory_activity: {
    value: 'inventory_activity',
    label: 'Inventory Activity',
    short: 'Activity',
    nature: 'event',
    defaultSeverity: 'info',
    blurb: 'Important stock activity: a correction, a write-off, an opening balance, a delivery booked in.',
  },
}

export const NOTIFICATION_TYPE_LIST = Object.values(NOTIFICATION_TYPES)

export const NOTIFICATION_SEVERITIES = {
  danger: { value: 'danger', label: 'Critical', rank: 0 },
  warning: { value: 'warning', label: 'Warning', rank: 1 },
  info: { value: 'info', label: 'Notice', rank: 2 },
  success: { value: 'success', label: 'Recorded', rank: 3 },
}

/** Sort order for the inbox: loudest first, so a danger alert is never under a receipt. */
export const severityRank = (severity) => NOTIFICATION_SEVERITIES[severity]?.rank ?? 2

export const typeLabel = (type) => NOTIFICATION_TYPES[type]?.label ?? 'Notification'

/** The two alert types that describe the shelf rather than a document. */
export const STOCK_ALERT_TYPES = ['low_stock', 'out_of_stock']

// ---- Reading a stock change ----------------------------------------------

/**
 * What a posted movement is worth telling someone about, if anything.
 *
 * The rule that keeps the inbox readable: a document event announces itself once
 * from the document (`new_sale`, `new_purchase`), so the movements it issued are
 * not repeated line by line here. What is left — hand-recorded adjustments,
 * damage, transfers, reversals, write-offs and opening balances — is exactly the
 * stock activity a manager needs to see, and nothing else.
 */
export function classifyStockEvent({ movement, product } = {}) {
  if (!movement) return null

  // A balance that has just crossed its own reorder point outranks the movement
  // that did it: an empty shelf matters more than the invoice that emptied it.
  // `viaDocument` names the document that did it, so the alert can quote it.
  const state = stockAlertFor(product)
  if (state) {
    return { kind: state, viaDocument: isDocumentMovement(movement) ? movement.ref ?? null : null }
  }
  return classifyMovementEvent(movement)
}

/**
 * What a movement says about itself, ignoring where the shelf stands now.
 *
 * Reading an entry from last week has to use only the entry: the product's live
 * status describes today, and classifying a historical row by it would turn an
 * old transfer into a stock alert.
 */
export function classifyMovementEvent(movement) {
  if (!movement) return null
  const announced = isDocumentMovement(movement)

  if (movement.reverses) return { kind: 'inventory_activity', reason: 'reversal' }
  if (isRefundMovement(movement)) return { kind: 'inventory_activity', reason: 'refund' }
  if (movement.system) return { kind: 'inventory_activity', reason: systemReason(movement) }
  if (movement.type === 'adjust' || movement.type === 'damage') return { kind: 'stock_adjustment' }
  if (announced) return null
  if (movement.type === 'transfer' || movement.type === 'return') return { kind: 'stock_adjustment' }
  return { kind: 'inventory_activity', reason: 'movement' }
}

/** An alert type for a product whose live status is already low or out, else null. */
export function stockAlertFor(product) {
  if (!product) return null
  if (product.status === 'out') return 'out_of_stock'
  if (product.status === 'low') return 'low_stock'
  return null
}

/**
 * A movement issued by the document that already announces itself: a sale issued
 * by an invoice, or a goods receipt booked against a purchase order. The document
 * notification covers it, so the ledger lines behind it are not repeated here.
 * These reason strings are the ones salesService and purchasesService write.
 */
export function isDocumentMovement(movement) {
  const reason = String(movement?.reason ?? '')
  return /^\s*(Sold on|Received\s+\d)/i.test(reason)
}

/** Stock coming back on a refund: no sale notification covers it, so this one speaks. */
export function isRefundMovement(movement) {
  return /^\s*Returned to stock on refund/i.test(String(movement?.reason ?? ''))
}

function systemReason(movement) {
  const reason = String(movement?.reason ?? '').toLowerCase()
  if (reason.includes('opening')) return 'opening'
  if (reason.includes('delet') || reason.includes('write-off') || reason.includes('written off'))
    return 'write_off'
  return 'system'
}

// ---- The store -----------------------------------------------------------

/**
 * Whether a row should replace an existing one instead of joining it.
 *
 * Conditions deduplicate on the item and the state — one open "Low stock" row per
 * SKU, updated in place with the newest count — because a shelf that stays low for
 * a fortnight is one problem, not three hundred. Documents deduplicate on the
 * document itself, so re-saving an order cannot stack a second alert.
 */
export function dedupeKeyFor(row) {
  if (!row?.type) return null
  const spec = NOTIFICATION_TYPES[row.type]
  if (spec?.nature === 'event') {
    const ref = String(row.ref ?? row.invoice ?? row.po ?? '').trim()
    return ref ? `${row.type}:${ref.toUpperCase()}` : null
  }
  const sku = String(row.sku ?? row.entity ?? '').trim()
  return sku ? `${row.type}:${sku.toUpperCase()}` : null
}

/** True when `row` is an open condition alert the shelf has since outgrown. */
export function isStaleAlert(row, product) {
  if (!row || NOTIFICATION_TYPES[row.type]?.nature !== 'state') return false
  if (row.status !== 'open') return false
  if (!product) return false
  return product.status !== (row.type === 'out_of_stock' ? 'out' : 'low')
}

// ---- Copy ----------------------------------------------------------------

// Money is formatted per row inside `describe()`, from the currency the service
// stamps on the event, so a figure never reads in a currency the business does
// not use.
const count = (value) => formatNumber(Math.trunc(Number(value) || 0))
const signed = (value) => `${Number(value) > 0 ? '+' : ''}${count(value)}`
const units = (value) => `${count(value)} unit${Math.trunc(Number(value) || 0) === 1 ? '' : 's'}`
const clean = (value, fallback) => String(value ?? '').trim() || fallback

/** The three moments of a purchase worth a row of their own. */
const PURCHASE_STAGES = ['raised', 'placed', 'received']

/**
 * The one place a notification is put into words, so the bell, the inbox, the
 * history table and the stored row can never describe the same event differently.
 */
export function describe(event = {}) {
  const type = NOTIFICATION_TYPES[event.type] ? event.type : 'inventory_activity'
  const spec = NOTIFICATION_TYPES[type]
  const severity = event.severity ?? spec.defaultSeverity
  const at = event.at ?? new Date()
  const money = (value) => formatCurrency(Number(value) || 0, event.currency)

  switch (type) {
    case 'low_stock': {
      const gap = Math.max(0, Math.trunc((Number(event.reorderPoint) || 0) - (Number(event.quantity) || 0)))
      return {
        type,
        severity,
        title: `Low stock: ${clean(event.product, event.sku || 'Item')}`,
        body: `${clean(event.sku, 'This SKU')} is at ${count(event.quantity)} on hand against a reorder point of ${count(
          event.reorderPoint,
        )}${gap > 0 ? `, ${units(gap)} short of it` : ''}.${event.location ? ` Stored at ${event.location}.` : ''}${
          event.cause ? ` Triggered by ${event.cause}.` : ''
        }`,
        link: { to: `/products?q=${encodeURIComponent(String(event.sku ?? ''))}`, label: 'Open the product' },
      }
    }
    case 'out_of_stock':
      return {
        type,
        severity,
        title: `Out of stock: ${clean(event.product, event.sku || 'Item')}`,
        body: `${clean(event.sku, 'This SKU')} has reached zero on hand${
          event.reorderPoint ? `, against a reorder point of ${count(event.reorderPoint)}` : ''
        }. It cannot be sold until a receipt books units in.${
          event.cause ? ` Triggered by ${event.cause}.` : ''
        }`,
        link: { to: `/products?q=${encodeURIComponent(String(event.sku ?? ''))}`, label: 'Open the product' },
      }
    case 'new_sale':
      return {
        type,
        severity,
        title: `Sale ${clean(event.ref, 'recorded')}`,
        body: `${clean(event.customer, 'Walk-in customer')}, ${units(event.units)} across ${count(
          event.lines,
        )} line${Number(event.lines) === 1 ? '' : 's'} for ${money(event.amount)}.${
          event.balance && Number(event.balance) > 0 ? ` ${money(event.balance)} still outstanding.` : ' Settled.'
        }`,
        link: { to: `/sales?q=${encodeURIComponent(String(event.ref ?? ''))}`, label: 'Open the receipt' },
      }
    case 'new_purchase': {
      const stage = PURCHASE_STAGES.includes(event.stage) ? event.stage : 'raised'
      const doc = clean(event.ref, stage === 'received' ? 'goods receipt' : 'purchase order')
      const title =
        stage === 'received'
          ? `Stock received on ${doc}`
          : stage === 'placed'
            ? `Purchase order ${doc} placed`
            : `Purchase order ${doc} raised`
      return {
        type,
        severity,
        title,
        body:
          stage === 'received'
            ? `${units(event.units)} booked in${event.po ? ` against ${event.po}` : ''}${
                event.supplier ? ` from ${clean(event.supplier, 'a supplier')}` : ''
              }${event.location ? ` at ${event.location}` : ''}.`
            : `${units(event.units)} ordered from ${clean(event.supplier, 'a supplier')} for ${money(
                event.amount,
              )}.${stage === 'placed' && event.expected ? ` Expected ${event.expected}.` : ''}${
                stage === 'raised' && event.expected ? ` Expected ${event.expected}.` : ''
              }${stage === 'raised' && !event.expected ? ' No delivery date on the order.' : ''}`,
        link: {
          to: `/purchases?q=${encodeURIComponent(String(event.po ?? event.ref ?? ''))}`,
          label: stage === 'received' ? 'Open the receipt' : 'Open the order',
        },
      }
    }
    case 'stock_adjustment':
      return {
        type,
        severity,
        title: `${clean(event.movementLabel, 'Stock movement')} ${clean(event.ref, '')}`.trim(),
        body: `${clean(event.product, event.sku || 'Item')} (${clean(
          event.sku,
          'no SKU',
        )}): ${count(event.previousQuantity)} → ${count(event.newQuantity)}, ${signed(
          event.delta,
        )} units.${event.reason ? ` Reason: ${event.reason}.` : ''} By ${clean(event.user, 'a user')}.`,
        link: { to: `/stock-movements?q=${encodeURIComponent(String(event.ref ?? event.sku ?? ''))}`, label: 'Open the ledger entry' },
      }
    case 'inventory_activity':
    default:
      return {
        type,
        severity,
        title: clean(event.title, `${clean(event.movementLabel, 'Stock activity')} ${clean(event.ref, '')}`.trim()),
        body: clean(
          event.body,
          `${clean(event.product, event.sku || 'Item')}: ${signed(event.delta)} units (${count(
            event.previousQuantity,
          )} → ${count(event.newQuantity)}).${event.reason ? ` ${event.reason}.` : ''}`,
        ),
        link: event.link ?? {
          to: `/stock-movements?q=${encodeURIComponent(String(event.ref ?? event.sku ?? ''))}`,
          label: 'Open the ledger entry',
        },
      }
  }
}

/**
 * Why an open condition alert stops being open, said correctly.
 *
 * A shelf can leave a low-stock condition three different ways and they are not
 * the same sentence: it can be restocked (recovered), it can empty out entirely
 * (escalated — the problem got worse and now alerts as out-of-stock), or it can
 * come back above zero but stay under the reorder point (partly recovered, and a
 * low-stock alert takes over). Writing "recovered" on any of them would tell a
 * manager something the numbers contradict.
 */
export function resolveNoteFor(row, product) {
  const onHand = count(product?.quantity)
  const point = count(product?.reorderPoint)

  if (row?.type === 'low_stock' && product?.status === 'out') {
    return {
      kind: 'escalated',
      note: `Escalated: ${onHand} on hand is now out of stock, which alerts on its own.`,
    }
  }
  if (row?.type === 'out_of_stock' && product?.status === 'low') {
    return {
      kind: 'partial',
      note: `Partly recovered: ${onHand} on hand, still at or under the reorder point of ${point}, which alerts on its own.`,
    }
  }
  return {
    kind: 'recovered',
    note: `Recovered: ${onHand} on hand, back above its reorder point of ${point}.`,
  }
}

// ---- Reading the store back ---------------------------------------------

/**
 * A row is unread until someone acknowledges it, and nothing else decides that.
 * `readAt` is the stored column, so the bell and the page read the same fact.
 */
export const isUnread = (row) => Boolean(row) && !row.readAt

/**
 * Whether a row still owes somebody something: they have not read it, or the
 * condition behind it is still open on the shelf. This is the centre's default
 * view — everything else belongs to history.
 */
export const needsAttention = (row) =>
  Boolean(row) && (isUnread(row) || row.status === 'open')

/** Rows the centre shows. `includeRead` widens it to the whole feed. */
export function selectAttention(rows = [], { includeRead = false } = {}) {
  return includeRead ? [...rows] : rows.filter(needsAttention)
}

/** Rows newest first, with unread and louder severity breaking the tie. */
export function sortInbox(rows, now = new Date()) {
  return [...rows].sort((a, b) => {
    if (Boolean(a.unread) !== Boolean(b.unread)) return a.unread ? -1 : 1
    const time = timestamp(b.createdAt, now) - timestamp(a.createdAt, now)
    if (Math.abs(time) > 60_000) return time
    return severityRank(a.severity) - severityRank(b.severity)
  })
}

/** Rows strictly by time, which is how a history log has to read. */
export function sortHistory(rows, now = new Date()) {
  return [...rows].sort((a, b) => timestamp(b.createdAt, now) - timestamp(a.createdAt, now))
}

/**
 * The feed as day sections, newest day first.
 *
 * The order is worked out from the stamps themselves rather than from the order rows
 * arrive in: the inbox sorts unread to the top, so a fortnight-old unread alert would
 * otherwise drag its date heading into the middle of the centre and a manager would read
 * the sections as a sequence of events.
 */
export function groupByDay(rows, now = new Date()) {
  const today = startOfDay(now).getTime()
  const groups = []
  const index = new Map()
  sortInbox(rows, now).forEach((row) => {
    const at = parseDate(row.createdAt, now)
    const key = at ? isoDay(startOfDay(at)) : 'undated'
    if (!index.has(key)) {
      const day = at ? startOfDay(at).getTime() : null
      index.set(key, { key, day, label: dayLabel(day, today), rows: [] })
      groups.push(index.get(key))
    }
    index.get(key).rows.push(row)
  })
  return groups.sort((a, b) => (b.day ?? -1) - (a.day ?? -1))
}

function dayLabel(day, today) {
  if (day == null) return 'No date recorded'
  const diff = Math.round((today - day) / DAY_MS)
  if (diff <= 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  if (diff < 7) return new Date(day).toLocaleDateString('en-US', { weekday: 'long' })
  return new Date(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function timestamp(value, now) {
  return parseDate(value, now)?.getTime() ?? 0
}

// ---- Counts and filters -------------------------------------------------

/**
 * Everything the four cards and the type chips quote. Counts come from the rows
 * on hand, never from a stored counter, so the bell and the page cannot disagree.
 */
export function summarizeNotifications(rows = [], now = new Date()) {
  const today = startOfDay(now).getTime()
  const byType = NOTIFICATION_TYPE_LIST.reduce((acc, spec) => ({ ...acc, [spec.value]: 0 }), {})
  const unreadByType = NOTIFICATION_TYPE_LIST.reduce((acc, spec) => ({ ...acc, [spec.value]: 0 }), {})
  let unread = 0
  let open = 0
  let openCritical = 0
  let resolved = 0
  let todayCount = 0
  let critical = 0
  let oldest = null
  let newest = null

  rows.forEach((row) => {
    if (byType[row.type] != null) byType[row.type] += 1
    if (row.unread) {
      unread += 1
      if (unreadByType[row.type] != null) unreadByType[row.type] += 1
    }
    if (row.status === 'open') {
      open += 1
      // The shelf-empty-and-still-open count, which is what a manager reads as
      // "can I sell right now". `critical` below includes resolved rows, so it is
      // not the same number and the cards must not share it.
      if (row.severity === 'danger') openCritical += 1
    }
    if (row.status === 'resolved') resolved += 1
    if (row.severity === 'danger') critical += 1
    const at = parseDate(row.createdAt, now)
    if (!at) return
    const time = at.getTime()
    if (startOfDay(at).getTime() === today) todayCount += 1
    // Worked out here rather than trusting an incoming order, so the card is
    // correct whether it is fed the inbox sort or the history sort.
    if (oldest == null || time < oldest) oldest = time
    if (newest == null || time > newest) newest = time
  })

  return {
    total: rows.length,
    unread,
    read: rows.length - unread,
    open,
    openCritical,
    resolved,
    today: todayCount,
    critical,
    byType,
    unreadByType,
    oldest,
    newest,
  }
}

/** The filter the centre and the history table both run through. */
export function filterNotifications(
  rows = [],
  { type = '', severity = '', state = '', read = '', window = null, query = '', sku = '' } = {},
  now = new Date(),
) {
  const needle = String(query ?? '').trim().toLowerCase()
  return rows.filter((row) => {
    if (type && row.type !== type) return false
    if (severity && row.severity !== severity) return false
    if (state && row.status !== state) return false
    if (read === 'unread' && !row.unread) return false
    if (read === 'read' && row.unread) return false
    if (sku && String(row.sku ?? '').toUpperCase() !== String(sku).toUpperCase()) return false
    if (window?.from || window?.to) {
      const at = parseDate(row.createdAt, now)
      if (!at) return false
      const time = at.getTime()
      const from = window.from ? startOfDay(new Date(`${window.from}T00:00:00`)).getTime() : null
      const to = window.to ? startOfDay(new Date(`${window.to}T00:00:00`)).getTime() + DAY_MS : null
      if (from != null && time < from) return false
      if (to != null && time >= to) return false
    }
    if (!needle) return true
    return [row.title, row.body, row.sku, row.ref, row.product, row.user, row.supplier, row.customer]
      .filter(Boolean)
      .some((field) => String(field).toLowerCase().includes(needle))
  })
}

/**
 * The population a stock sweep has to reconcile against: an open condition alert
 * with no matching low/out product any more is resolved, and a low product with no
 * open alert gets one.
 */
export function planStockSweep(rows = [], products = [], now = new Date()) {
  const openBySku = new Map()
  rows
    .filter((row) => STOCK_ALERT_TYPES.includes(row.type) && row.status === 'open')
    .forEach((row) => openBySku.set(`${row.type}:${String(row.sku).toUpperCase()}`, row))

  const held = new Map(products.map((product) => [String(product.sku).toUpperCase(), product]))
  const resolve = []
  const create = []

  openBySku.forEach((row, key) => {
    const product = held.get(String(row.sku).toUpperCase())
    if (!product || isStaleAlert(row, product)) resolve.push({ row, product })
  })

  held.forEach((product) => {
    const type = stockAlertFor(product)
    if (!type) return
    if (openBySku.has(`${type}:${String(product.sku).toUpperCase()}`)) return
    create.push(product)
  })

  return { resolve, create, at: now }
}
