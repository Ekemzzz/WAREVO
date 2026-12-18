// ---------------------------------------------------------------------------
// The supplier-master vocabulary — pure functions and constants only.
//
// A supplier row holds two kinds of fact, and keeping them apart is the whole
// design of the module. What the buyer RECORDS about the supplier (name, the
// business name on their invoice, email, phone, address, the categories they
// trade in, the lead time they quoted, notes) is stored here. What the purchase
// register PROVES about them (orders held, units awaiting, spend on record,
// whether they delivered when they said they would) is summed from those orders
// by suppliersService and never stored, so a supplier card can never disagree
// with the Purchases page the way a hand-kept figure drifts.
//
// Nothing here imports a service, and nothing formats currency — the page does
// that through utils/format.js.
// ---------------------------------------------------------------------------

import { parseDate, startOfDay } from '@/utils/date'

const DAY_MS = 24 * 60 * 60 * 1000

const amount = (value) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * The lifecycle a supplier record moves through. `orders` is the one flag the rest
 * of the app reads: whether a NEW purchase order may name this supplier. History is
 * never deleted with the lifecycle — an inactive supplier's orders, receipts and
 * payments all stay readable.
 */
export const SUPPLIER_STATUSES = {
  active: {
    value: 'active',
    label: 'Active',
    tone: 'success',
    orders: true,
    hint: 'Trading normally, purchase orders go out to them.',
  },
  pending: {
    value: 'pending',
    label: 'Pending verification',
    tone: 'info',
    orders: true,
    hint: 'On file but not verified yet, so orders run on details nobody has confirmed.',
  },
  inactive: {
    value: 'inactive',
    label: 'Inactive',
    tone: 'neutral',
    orders: false,
    hint: 'Stopped. Their history stays on the register; no new order names them.',
  },
}

export const SUPPLIER_STATUS_LIST = Object.values(SUPPLIER_STATUSES)

export function statusLabelSp(status) {
  return SUPPLIER_STATUSES[status]?.label ?? String(status ?? 'Unknown')
}

/** May a new purchase order name this supplier? The single place that answers. */
export function canOrderFrom(row) {
  return SUPPLIER_STATUSES[row?.status]?.orders === true
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function hasEmail(value) {
  return EMAIL_PATTERN.test(String(value ?? '').trim())
}

/** A phone is only useful if it can be dialled, so it is judged by its digits. */
export function phoneDigits(value) {
  return (String(value ?? '').match(/\d/g) ?? []).length
}

export function hasPhone(value) {
  return phoneDigits(value) >= 7
}

/** `tel:` link for the dial button; blank when there is nothing to dial. */
export function telHref(value) {
  const phone = String(value ?? '').trim()
  return hasPhone(phone) ? `tel:${phone.replace(/[^\d+]/g, '')}` : ''
}

/** How an order can actually reach this supplier. An empty list means unreachable. */
export function contactRoutes(row) {
  const routes = []
  if (hasEmail(row?.email)) routes.push('email')
  if (hasPhone(row?.phone)) routes.push('phone')
  return routes
}

/**
 * Address lines as written. Newlines divide lines (a street block, a city block);
 * commas stay inside a line, because "Nairobi, KE" is one line of an address and
 * splitting it would put a country code where a street belongs.
 */
export function addressLines(address) {
  return String(address ?? '')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

/** One-line form for a tight table cell. */
export function addressHead(address) {
  return addressLines(address)[0] ?? ''
}

/** The label a row prints under the name: the place, or the gap that explains it. */
export function placeLabel(row) {
  return addressHead(row?.address) || 'Address not recorded'
}

/**
 * The country a free-text address states. Only a trailing 2-3 letter code in caps
 * counts, because matching a city name to a country would put the directory's
 * filters on a guess. Anything else reads as unstated.
 */
export function countryOf(address) {
  const lines = addressLines(address)
  const last = lines.at(-1) ?? ''
  const parts = last.split(',').map((part) => part.trim()).filter(Boolean)
  const tail = parts.at(-1) ?? ''
  return /^[A-Z]{2,3}$/.test(tail) ? tail : ''
}

export const COUNTRY_UNSTATED = 'Not stated'

/** Comma-separated form input → the stored list, trimmed and deduped by name. */
export function parseCategoryList(text) {
  const seen = new Set()
  return String(text ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter((name) => {
      const key = name.toLowerCase()
      if (!name || seen.has(key)) return false
      seen.add(key)
      return true
    })
}

export function categoryLabel(categories) {
  const list = categories ?? []
  if (list.length === 0) return 'Categories not recorded'
  return list.slice(0, 3).join(', ') + (list.length > 3 ? ` +${list.length - 3}` : '')
}

/** The lead time the supplier quoted, or the honest statement that they never did. */
export function leadTimeLabel(days) {
  if (days == null || !Number.isFinite(Number(days))) return 'Lead time not quoted'
  const value = Math.trunc(Number(days))
  if (value <= 0) return 'Same-day collection'
  return `${value} day${value === 1 ? '' : 's'}`
}

/**
 * On-time performance always carries its sample size. "96%" from a demo file and
 * "96% across 25 measured deliveries" are different claims, and only the second
 * one can be checked — so the first one is never printed.
 */
export function onTimeLabel({ rate = null, measured = 0 } = {}) {
  if (!measured) return 'No delivery measured yet'
  return `${rate}% on time across ${measured} delivery${measured === 1 ? '' : 's'}`
}

export function performanceTone(rate) {
  if (rate == null) return 'neutral'
  if (rate >= 90) return 'success'
  if (rate >= 75) return 'warning'
  return 'danger'
}

/**
 * Quoted against delivered, in days. A supplier who promises 7 and takes 19 is the
 * conversation the directory exists to make possible, so the gap is stated with
 * both numbers rather than folded into a score.
 */
export function leadTimeGap({ quoted = null, measured = null } = {}) {
  if (quoted == null || measured == null) return null
  return Math.round((Number(measured) - Number(quoted)) * 10) / 10
}

/**
 * How one order delivered, read off the register's own stamps. A row can only be
 * scored when the register dated BOTH halves of the promise — the expected day and
 * the receipt that closed it — so demo orders, which state an arrival quantity but
 * never an arrival date, come back as unmeasured instead of a guess. The label says
 * which kind of gap it is, because "no measurement" and "delivered late" are
 * different conversations to have with a supplier.
 */
export function deliveryOutcome(row, now = new Date()) {
  if (!row) return { key: 'unknown', label: 'No order', tone: 'neutral' }

  if (row.status === 'cancelled')
    return {
      key: 'cancelled',
      label: amount(row.receivedUnits) > 0 ? `Cancelled · ${amount(row.receivedUnits)} landed` : 'Cancelled',
      tone: 'neutral',
      measured: false,
      hint: 'The order stopped. Anything already received stayed on the shelf.',
    }
  if (row.status === 'draft')
    return {
      key: 'draft',
      label: 'Draft, not promised',
      tone: 'neutral',
      measured: false,
      hint: 'Nothing has been sent to the supplier yet, so nothing can be late.',
    }

  const promised = row.expectedAt ? startOfDay(parseDate(row.expectedAt, now)) : null
  const landed = row.receivedAt ? startOfDay(parseDate(row.receivedAt, now)) : null
  const outstanding = amount(row.outstandingUnits)

  if (landed && promised) {
    const days = Math.round((landed.getTime() - promised.getTime()) / DAY_MS)
    if (days <= 0)
      return {
        key: days === 0 ? 'onDay' : 'early',
        label: days === 0 ? 'On the promised day' : `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} early`,
        tone: 'success',
        measured: true,
        days,
      }
    return {
      key: 'late',
      label: `${days} day${days === 1 ? '' : 's'} late`,
      tone: days <= 3 ? 'warning' : 'danger',
      measured: true,
      days,
    }
  }
  if (landed)
    return {
      key: 'unpromised',
      label: 'Dated arrival, no date promised',
      tone: 'neutral',
      measured: false,
    }
  if (outstanding <= 0)
    return {
      key: 'carried',
      label: 'Received, arrival not dated',
      tone: 'neutral',
      measured: false,
      hint: 'The history counted these units in without a goods receipt to date.',
    }

  if (promised && promised.getTime() < startOfDay(now).getTime()) {
    const days = Math.max(0, Math.round((startOfDay(now).getTime() - promised.getTime()) / DAY_MS))
    return {
      key: 'overdue',
      label: `${days} day${days === 1 ? '' : 's'} past due`,
      tone: days <= 7 ? 'warning' : 'danger',
      measured: false,
      days,
      outstanding,
    }
  }
  return {
    key: promised ? 'expected' : 'undated',
    label: promised ? `Due ${row.expected}` : 'No delivery date',
    tone: promised ? 'info' : 'neutral',
    measured: false,
    outstanding,
  }
}

/**
 * What the record does not state. The detail sheet prints these rather than
 * leaving blank cells, because a directory whose gaps are invisible reads as
 * complete data, and the buyer makes calls on it.
 */
export function missingFields(row) {
  const missing = []
  if (!String(row?.businessName ?? '').trim()) missing.push('business name')
  if (!hasEmail(row?.email)) missing.push('email')
  if (!hasPhone(row?.phone)) missing.push('phone')
  if (addressLines(row?.address).length === 0) missing.push('address')
  if ((row?.categories ?? []).length === 0) missing.push('categories')
  if (row?.leadTimeDays == null) missing.push('lead time')
  return missing
}

/**
 * How much of the master is actually usable for placing an order. `reachable` is
 * the count with at least one contact route; `orderable` also excludes suppliers no
 * new purchase order may name.
 */
export function readiness(rows = []) {
  const reachable = rows.filter((row) => contactRoutes(row).length > 0).length
  const orderable = rows.filter((row) => canOrderFrom(row)).length
  const unreachable = rows.length - reachable
  return { reachable, orderable, unreachable }
}
