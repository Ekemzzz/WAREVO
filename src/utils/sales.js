// ---------------------------------------------------------------------------
// Sales vocabulary and money math.
//
// Pure helpers only: no records, no React. The service that writes a sale (and
// the stock behind it) and the components that show the money both read from
// here, so a payment method, a status or a total means the same thing on both
// sides of the boundary and neither direction has to import the other.
//
// Nothing here formats for display — currency and dates come from
// src/utils/format.js at the edge of the component tree.
// ---------------------------------------------------------------------------

/**
 * How the money arrived. This is a record of what the counter wrote down:
 * WAREVO holds no payment gateway and never moves funds (see `PAYMENT_NOTE`).
 * `leavesBalance` marks the methods where the sale is expected to close later,
 * so the form can prefill a status instead of asking twice.
 */
export const PAYMENT_METHODS = {
  cash: { value: 'cash', label: 'Cash', icon: 'banknote', settles: true },
  card: { value: 'card', label: 'Card', icon: 'receipt', settles: true },
  mobile: { value: 'mobile', label: 'Mobile money', icon: 'receipt', settles: true },
  bank: { value: 'bank', label: 'Bank transfer', icon: 'truck', settles: false },
  account: { value: 'account', label: 'On account', icon: 'users', settles: false },
}

export const PAYMENT_METHOD_LIST = Object.values(PAYMENT_METHODS)

/** Payment state of an invoice, derived from the money recorded against it. */
export const PAYMENT_STATUSES = {
  unpaid: { value: 'unpaid', label: 'Unpaid', tone: 'danger' },
  partial: { value: 'partial', label: 'Partially paid', tone: 'warning' },
  paid: { value: 'paid', label: 'Paid', tone: 'success' },
  refunded: { value: 'refunded', label: 'Refunded', tone: 'info' },
}

export const PAYMENT_STATUS_LIST = Object.values(PAYMENT_STATUSES)

/** Where the order came from. Mirrors the channel the dashboard reports on. */
export const SALE_CHANNELS = ['Counter', 'Online', 'Wholesale']

/** The brief calls customer information optional; an unnamed sale still needs a party. */
export const WALK_IN_CUSTOMER = 'Walk-in customer'

/** Stated on every receipt: this system records the sale, it does not take payment. */
export const PAYMENT_NOTE =
  'Recorded for the books, no payment was processed by this system.'

export function isKnownMethod(method) {
  return Object.prototype.hasOwnProperty.call(PAYMENT_METHODS, method ?? '')
}

export function paymentLabel(method) {
  return PAYMENT_METHODS[method]?.label ?? (String(method ?? '').trim() || 'Unspecified')
}

export function statusMeta(status) {
  return PAYMENT_STATUSES[status] ?? { value: status, label: String(status ?? 'Unknown'), tone: 'info' }
}

export function statusLabel(status) {
  return statusMeta(status).label
}

const number = (value) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/** Money is stored to the cent so the sum of the lines equals the printed total. */
export function roundMoney(value) {
  return Number(number(value).toFixed(2))
}

/** One line: units × the price the counter charged for it. */
export function lineTotal(line) {
  return roundMoney(Math.trunc(number(line?.qty)) * number(line?.price))
}

/** What the line cost the business, when the catalog figure came along. */
export function lineCost(line) {
  return roundMoney(Math.trunc(number(line?.qty)) * number(line?.costPrice))
}

export function unitsSold(lines = []) {
  return (lines ?? []).reduce((sum, line) => sum + Math.trunc(number(line.qty)), 0)
}

export function distinctProducts(lines = []) {
  return new Set((lines ?? []).map((line) => line.sku)).size
}

/**
 * The whole money picture of an order, from the lines alone. Discount comes off
 * first, tax is charged on what is left, and every figure is rounded once so the
 * receipt adds up to the cent instead of drifting.
 */
export function breakdown({ lines = [], discount = 0, taxRate = 0 } = {}) {
  const subtotal = roundMoney((lines ?? []).reduce((sum, line) => sum + lineTotal(line), 0))
  const discountAmount = roundMoney(Math.min(Math.max(number(discount), 0), subtotal))
  const taxable = roundMoney(subtotal - discountAmount)
  const rate = Math.max(number(taxRate), 0)
  const tax = roundMoney((taxable * rate) / 100)
  return {
    units: unitsSold(lines),
    products: distinctProducts(lines),
    subtotal,
    discount: discountAmount,
    taxable,
    taxRate: rate,
    tax,
    total: roundMoney(taxable + tax),
    cost: roundMoney((lines ?? []).reduce((sum, line) => sum + lineCost(line), 0)),
  }
}

/**
 * Payment state is derived, never typed: what has been handed over against what
 * is owed decides it, so an invoice cannot claim to be paid while it carries a
 * balance. A refund is a separate, recorded action, which is why it is only read
 * back here and never inferred. Nothing owed is nothing outstanding, so a zero
 * invoice closes rather than sitting unpaid.
 */
export function statusOf({ total = 0, amountPaid = 0, refunded = false } = {}) {
  if (refunded) return 'refunded'
  const owed = roundMoney(total)
  const paid = roundMoney(amountPaid)
  if (owed <= 0) return 'paid'
  if (paid <= 0) return 'unpaid'
  if (paid >= owed) return 'paid'
  return 'partial'
}

export function balanceOf({ total = 0, amountPaid = 0 } = {}) {
  return roundMoney(Math.max(number(total) - number(amountPaid), 0))
}

/**
 * What goes back across the counter. Only cash is handed back: an overpaid card or
 * transfer stays on the invoice as credit, because there is no gateway here to send
 * it through.
 */
export function changeDue({ method, total = 0, tendered = 0 } = {}) {
  if (method !== 'cash') return 0
  return roundMoney(Math.max(number(tendered) - number(total), 0))
}

/**
 * The part of a tender that actually settles the invoice. Everything above the total
 * is handed back as change or held as credit, so "collected" can never outgrow
 * "sold" in the books.
 */
export function retained({ total = 0, tendered = 0 } = {}) {
  return roundMoney(Math.min(Math.max(number(tendered), 0), Math.max(number(total), 0)))
}

export function isSettled(row) {
  return row?.status === 'paid' || balanceOf(row) <= 0
}

/** Demand per SKU inside one order, so two lines of the same item cannot over-sell. */
export function demandBySku(lines = []) {
  const tally = new Map()
  ;(lines ?? []).forEach((line) => {
    const key = String(line.sku ?? '').toUpperCase()
    if (!key) return
    tally.set(key, (tally.get(key) ?? 0) + Math.trunc(number(line.qty)))
  })
  return tally
}

/** '3 × MRP-1042, 2 × MRP-1008' — the one-line summary a toast or a badge quotes. */
export function describeLines(lines = []) {
  const list = (lines ?? []).filter((line) => line.sku)
  if (list.length === 0) return 'no lines'
  const head = list
    .slice(0, 2)
    .map((line) => `${Math.trunc(number(line.qty))} × ${line.sku}`)
    .join(', ')
  return list.length > 2 ? `${head} +${list.length - 2} more` : head
}
