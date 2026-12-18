// ---------------------------------------------------------------------------
// The purchasing vocabulary — pure functions and constants only.
//
// A purchase order runs two clocks on the same row and they deliberately do not
// read each other: the goods (draft → ordered → part-delivered → received) and the
// money owed to the supplier (unpaid → part-paid → settled). A crate can land
// before its invoice and an invoice can be settled while the goods are still on
// the road, so neither status is derived from the other.
//
// The money *arithmetic* lives in `utils/sales.js` (roundMoney, statusOf,
// balanceOf) because a supplier bill and a customer invoice are the same sum.
// What lives here is the part only a purchase has: the line-level receipt maths
// that decides what is still outstanding, so the same delivery can never be
// booked onto the shelf twice.
// ---------------------------------------------------------------------------

import { PAYMENT_STATUS_LIST, roundMoney, statusOf, statusLabel } from '@/utils/sales'

const number = (value) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * Where the order has got to. `typed` marks the states a buyer sets by acting on
 * the order; the other two fall out of the receipt ledger, which is why nothing
 * here lets a form write 'received' directly.
 */
export const PURCHASE_STATUSES = {
  draft: {
    value: 'draft',
    label: 'Draft',
    tone: 'neutral',
    typed: true,
    hint: 'Being built, not with the supplier yet, so nothing has been ordered or received.',
  },
  ordered: {
    value: 'ordered',
    label: 'Ordered',
    tone: 'info',
    typed: true,
    hint: 'Placed with the supplier, awaiting delivery.',
  },
  partial: {
    value: 'partial',
    label: 'Partially received',
    tone: 'warning',
    typed: false,
    hint: 'Some of the ordered units are booked into stock; the rest are still expected.',
  },
  received: {
    value: 'received',
    label: 'Received',
    tone: 'success',
    typed: false,
    hint: 'Every unit on the order has been booked into stock.',
  },
  cancelled: {
    value: 'cancelled',
    label: 'Cancelled',
    tone: 'danger',
    typed: true,
    hint: 'Stopped. Whatever was already received stays on the shelf and in the ledger.',
  },
}

export const PURCHASE_STATUS_LIST = Object.values(PURCHASE_STATUSES)

export function statusLabelPo(status) {
  return PURCHASE_STATUSES[status]?.label ?? String(status ?? 'Unknown')
}

/** One line's money: units ordered at the unit cost the supplier quoted. */
export function lineValue(line) {
  return roundMoney(Math.trunc(number(line?.qty)) * number(line?.cost))
}

export function orderedUnits(lines = []) {
  return (lines ?? []).reduce((sum, line) => sum + Math.trunc(number(line.qty)), 0)
}

export function receivedUnits(lines = []) {
  return (lines ?? []).reduce((sum, line) => sum + Math.trunc(number(line.received)), 0)
}

/** What has not landed yet, clamped so a strange figure can read as negative. */
export function lineOutstanding(line) {
  return Math.max(0, Math.trunc(number(line?.qty)) - Math.trunc(number(line?.received)))
}

export function outstandingUnits(lines = [], carried = 0) {
  return Math.max(0, orderedUnits(lines) - receivedUnits(lines) - Math.trunc(number(carried)))
}

/**
 * Ordered vs booked-in, as the progress bar and the detail sheet state it.
 *
 * `carried` is the units an order arrived with already received but with no line-level
 * record — the demo history stores one number per order. It counts towards what is on
 * the shelf (so it can never be booked a second time) and it is reported separately
 * (so the screen can say the split is unknown rather than guess one).
 */
export function receiptProgress(lines = [], carried = 0) {
  const ordered = orderedUnits(lines)
  const booked = receivedUnits(lines)
  const inherited = Math.trunc(number(carried))
  const received = booked + inherited
  return {
    ordered,
    booked,
    carried: inherited,
    received,
    outstanding: Math.max(0, ordered - received),
    pct: ordered > 0 ? Math.min(100, Math.round((received / ordered) * 100)) : 0,
    // 'unrecorded' is the case the receive form must not prefill: the units are known
    // to be in the building, which line they belong to is not.
    split: inherited > 0 && booked === 0 ? 'unrecorded' : 'recorded',
  }
}

/**
 * The money picture of an order. Freight is part of what the goods cost, so it is
 * taxed along with them; the discount comes off the goods only, because a supplier
 * discounts the catalogue, not the delivery. Every figure is rounded once so the
 * printed total adds up to the cent instead of drifting.
 */
export function poTotals({ lines = [], freight = 0, discount = 0, taxRate = 0 } = {}) {
  const list = lines ?? []
  const subtotal = roundMoney(list.reduce((sum, line) => sum + lineValue(line), 0))
  const discountAmount = roundMoney(Math.min(Math.max(number(discount), 0), subtotal))
  const freightAmount = roundMoney(Math.max(number(freight), 0))
  const goods = roundMoney(subtotal - discountAmount)
  const taxable = roundMoney(goods + freightAmount)
  const rate = Math.max(number(taxRate), 0)
  const tax = roundMoney((taxable * rate) / 100)
  return {
    units: orderedUnits(list),
    skus: new Set(list.map((line) => String(line.sku ?? '').toUpperCase()).filter(Boolean)).size,
    subtotal,
    discount: discountAmount,
    goods,
    freight: freightAmount,
    taxable,
    taxRate: rate,
    tax,
    total: roundMoney(taxable + tax),
  }
}

/**
 * The goods state, read off the receipts rather than typed. A draft is still
 * nobody's order and a cancellation is a decision, so those two are kept; the
 * rest falls out of how much of the order has actually been booked into stock,
 * which is what makes marking an order received twice a no-op instead of a
 * double-count.
 */
export function goodsStatusOf(row) {
  if (row?.status === 'draft') return 'draft'
  if (row?.status === 'cancelled') return 'cancelled'
  const { received, outstanding } = receiptProgress(row?.lines ?? [], row?.carriedReceived ?? 0)
  if (received <= 0) return 'ordered'
  return outstanding <= 0 ? 'received' : 'partial'
}

/** Can this order still take a delivery? The single place that answer is given. */
export function canReceive(row) {
  if (!row) return false
  if (row.status === 'draft' || row.status === 'cancelled') return false
  return outstandingUnits(row.lines ?? [], row.carriedReceived ?? 0) > 0
}

export function isPlaced(row) {
  return row?.status === 'ordered' || row?.status === 'partial' || row?.status === 'received'
}

/**
 * The payment states a supplier bill can hold, plus the honest answer when the
 * history records no money at all. A refund is a sales document, so 'Refunded' is
 * deliberately absent here.
 */
export const PURCHASE_MONEY_STATES = [
  ...PAYMENT_STATUS_LIST.filter((entry) => entry.value !== 'refunded'),
  { value: 'unrecorded', label: 'Not on file', tone: 'neutral' },
]

export function moneyLabelPo(status) {
  return (
    PURCHASE_MONEY_STATES.find((entry) => entry.value === status)?.label ?? statusLabel(status)
  )
}

/**
 * What has been paid the supplier and what is still owed, derived rather than typed.
 * A payment is never more than the balance: there is no gateway here to send an
 * overpayment anywhere, and a deposit against a future invoice is a different
 * document.
 *
 * `baseline: 'unrecorded'` marks an order whose money history predates this module —
 * the demo file states a total and nothing about what was paid against it. Until every
 * unit of that money is on file, the state reads 'unrecorded' instead of guessing:
 * calling the gap 'Unpaid' would invent a debt and calling it 'Paid' would invent a
 * cleared cheque. Orders raised here settle normally.
 */
export function moneyState({ total = 0, amountPaid = 0, baseline = 'recorded' } = {}) {
  const owed = roundMoney(Math.max(number(total), 0))
  const paid = roundMoney(Math.min(Math.max(number(amountPaid), 0), owed))
  return {
    total: owed,
    amountPaid: paid,
    balance: roundMoney(owed - paid),
    status:
      baseline === 'unrecorded' && paid < owed
        ? 'unrecorded'
        : statusOf({ total: owed, amountPaid: paid }),
  }
}

/** Which lines a delivery could still complete, so the receive form can prefill them. */
export function shortfallByLine(lines = []) {
  return (lines ?? []).map((line) => ({
    key: line.key ?? line.sku,
    sku: line.sku,
    name: line.name,
    qty: Math.trunc(number(line.qty)),
    received: Math.trunc(number(line.received)),
    outstanding: lineOutstanding(line),
  }))
}

/** '60 × MRP-1042, 40 × MRP-1008 +1 more' — the one-liner a toast or a row quotes. */
export function describePurchase(lines = []) {
  const list = lines ?? []
  if (list.length === 0) return 'no lines'
  const head = list
    .slice(0, 2)
    .map((line) => `${Math.trunc(number(line.qty))} × ${line.sku}`)
    .join(', ')
  return list.length > 2 ? `${head} +${list.length - 2} more` : head
}
