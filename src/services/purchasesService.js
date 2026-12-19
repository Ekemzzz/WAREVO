// ---------------------------------------------------------------------------
// Purchases data access — the buying side of the catalog.
//
// A purchase order is a promise about stock that has not arrived yet, so this
// module is organised around one rule: **quantities move when goods are
// received, never when a document is written.** Drafting, placing, paying or
// cancelling an order changes no on-hand figure. The one action that does —
// `receivePurchase` — plans its movements through productsService, the same
// single code path the Sales module uses, so stock cannot be increased by any
// other route.
//
// Duplicate protection is structural rather than a flag. Each delivery is an
// appended receipt event holding its own per-line quantities and the movement
// references it posted; a line's received total is the sum of those events, and a
// delivery may only book what is still outstanding. Marking the same order
// received twice therefore finds nothing left to book and refuses, so the second
// click cannot put the crate on the shelf again. `goodsStatusOf()` derives
// 'received' from that arithmetic, which is why no form can type it in.
//
// The Supabase step turns receivePurchase() into one RPC — receive_purchase(...)
// inserting into purchase_receipts, purchase_receipt_lines and stock_movements,
// updating the order status and bumping product quantities inside a single
// transaction, with a SELECT ... FOR UPDATE per product so two clerks receiving
// the same delivery cannot both book it. The plan-then-write ordering below is
// deliberately the same shape, so the swap is a body change, not a redesign.
// ---------------------------------------------------------------------------

import { purchases as seedPurchases, suppliers as seedSuppliers } from '@/data/mockData'
import { ensureCatalog, getCatalog, postStockMovements } from '@/services/productsService'
import { getCurrentBusiness, getBusinessId, getCurrentUser, requireBusiness } from '@/services/sessionService'
import { createEmitter } from '@/utils/emitter'
import { DATE_RANGES, isoDay, parseDate, startOfDay, withinWindow } from '@/utils/date'
import { PAYMENT_NOTE, isKnownMethod, paymentLabel, roundMoney } from '@/utils/sales'
import { canOrderFrom, statusLabelSp } from '@/utils/suppliers'
import {
  PURCHASE_MONEY_STATES,
  PURCHASE_STATUSES,
  PURCHASE_STATUS_LIST,
  canReceive,
  describePurchase,
  goodsStatusOf,
  isPlaced,
  lineOutstanding,
  moneyLabelPo,
  moneyState,
  orderedUnits,
  outstandingUnits,
  poTotals,
  receiptProgress,
  statusLabelPo,
} from '@/utils/purchases'

const READ_LATENCY_MS = 500
const WRITE_LATENCY_MS = 650

/**
 * Who the register tells about an order changing hands.
 *
 * An order has three moments worth an alert — raised, placed, booked in at the
 * door — and this seam announces each one after the row has landed. The units
 * themselves are announced by productsService, which owns the ledger; a receipt
 * therefore arrives as one document alert rather than as one line per crate.
 * notificationsService subscribes on load and a throwing listener is skipped, so a
 * notification can never cost a delivery its stock.
 */
const purchaseEvents = createEmitter({ label: 'purchase' })

/** Subscribe to orders as they move. Returns the unsubscribe. */
export const onPurchaseEvent = purchaseEvents.subscribe

function announcePurchase(event) {
  purchaseEvents.emit(event)
}

/** A purchase the buyer must fix before it can be filed. `fields` keys form inputs. */
export class PurchaseValidationError extends Error {
  constructor(fields, message = 'Some fields need attention') {
    super(message)
    this.name = 'PurchaseValidationError'
    this.fields = fields
  }
}

const snapshot = (row) => ({
  ...row,
  lines: (row.lines ?? []).map((line) => ({ ...line })),
  receipts: (row.receipts ?? []).map((event) => ({ ...event })),
  payments: (row.payments ?? []).map((entry) => ({ ...entry })),
})

const read = (value) =>
  new Promise((resolve) => setTimeout(() => resolve(value), READ_LATENCY_MS))

const write = (produce) =>
  new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(produce())
      } catch (error) {
        reject(error)
      }
    }, WRITE_LATENCY_MS)
  })

const number = (value) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

const hasValue = (value) => String(value ?? '').trim() !== ''
const whole = (value) => Number.isInteger(Number(value)) && Number(value) > 0

const DAY_MS = 24 * 60 * 60 * 1000

const dayLabel = (date) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit', year: 'numeric' }).format(date)

/**
 * The ledger names a line's field `quantity`; the order form names it `qty`. One
 * vocabulary reaches the screen, so a refusal from either side underlines one box.
 */
function asLineFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([field, message]) => [
    field.endsWith('.quantity') ? `${field.slice(0, -'.quantity'.length)}.qty` : field,
    message,
  ]))
}

// ---- Suppliers -----------------------------------------------------------

/**
 * The supplier master, owned by the Suppliers module. It hands its rows over
 * through `registerSupplierSource` exactly as the category master does for products,
 * so this module never imports the service that reads this one — and an order can
 * name a supplier without the register needing to know who keeps the directory.
 * Until that module loads, the demo list answers, which is the same six names.
 */
let supplierSource = () => seedSuppliers

export function registerSupplierSource(getter) {
  if (typeof getter === 'function') supplierSource = getter
}

function supplierRows() {
  return supplierSource() ?? []
}

function findSupplier(name) {
  const needle = String(name ?? '').trim().toLowerCase()
  return supplierRows().find((supplier) => String(supplier.name).toLowerCase() === needle) ?? null
}

/**
 * Re-files every order from one supplier name to another, because an order cites
 * the supplier as text and a rename would otherwise strand it pointing at a name no
 * longer on the directory. Only the citation changes: totals, receipts and payments
 * are re-derived from the same stored lines, and the stock movements a receipt
 * posted keep their original reason — a ledger entry records what was written at the
 * time, so rewriting it would falsify the audit trail.
 *
 * Called by suppliersService on a rename and on a delete-with-reassignment.
 */
export function retitleSupplier({ from, to, supplierId = null } = {}) {
  const needle = String(from ?? '').trim().toLowerCase()
  const target = String(to ?? '').trim()
  if (!needle || !target) return 0
  let refiled = 0
  rows = rows.map((row) => {
    if (String(row.supplier).trim().toLowerCase() !== needle) return row
    refiled += 1
    return settle({ ...row, supplier: target, supplierId })
  })
  return refiled
}

// ---- Rows ----------------------------------------------------------------

/**
 * One line of an order. `productId` ties it to the catalog so a receipt can move
 * stock; `received` is what the receipt ledger has booked against this line, which
 * is what makes a second delivery of the same crate come back as "nothing left".
 */
function purchaseLine(line, product) {
  const qty = Math.trunc(number(line.qty))
  const cost = roundMoney(line.cost)
  return {
    key: line.key,
    productId: product?.id ?? null,
    sku: product?.sku ?? line.sku,
    name: product?.name ?? line.name,
    category: product?.category ?? '',
    image: product?.image ?? '',
    qty,
    cost,
    received: Math.max(0, Math.trunc(number(line.received))),
    lineValue: roundMoney(qty * cost),
  }
}

/**
 * Both halves of an order are recomputed from what was recorded, never typed in.
 *
 * `status` is the goods state, falling out of the receipt events (and the units a
 * seeded order arrived with); `paymentStatus` is the money state, falling out of
 * the payments. They are kept apart on purpose: stock can be in the building
 * against an unpaid invoice, and an invoice can be settled for goods still at sea.
 *
 * `carriedReceived` and `carriedPaid` are the baselines an order arrives with. The demo
 * history stores an order-level unit count and nothing at all about money, so those units
 * count towards what is on the shelf (they can never be booked twice) while the money
 * state reads 'unrecorded' until a payment is booked here. An order raised here carries
 * zeros and a 'recorded' baseline, and everything is then receipts.
 */
function settle(row) {
  const lines = row.lines ?? []
  const progress = receiptProgress(lines, row.carriedReceived)
  const entries = row.payments ?? []
  const status = goodsStatusOf({ ...row, lines, carriedReceived: progress.carried })
  const money = moneyState({
    total: row.total,
    amountPaid:
      number(row.carriedPaid) +
      entries.reduce((sum, entry) => sum + number(entry.amount), 0),
    baseline: row.moneyBaseline ?? 'recorded',
  })

  return {
    ...row,
    lines,
    units: progress.ordered,
    bookedUnits: progress.booked,
    carriedReceived: progress.carried,
    receivedUnits: progress.received,
    outstandingUnits: progress.outstanding,
    receiptPct: progress.pct,
    receiptSplit: progress.split,
    // The goods clock. `claimedStatus` keeps the word the demo history used, so where
    // the arithmetic restates it the screen can say so instead of hiding the edit.
    status,
    statusLabel: statusLabelPo(status),
    statusRestated: Boolean(row.claimedStatus) && row.claimedStatus !== status,
    // The money clock, from the other ledger entirely.
    amountPaid: money.amountPaid,
    balance: money.balance,
    paymentStatus: money.status,
    paymentStatusLabel: moneyLabelPo(money.status),
    canReceive: status !== 'draft' && status !== 'cancelled' && progress.outstanding > 0,
  }
}

/**
 * Demo records are shaped like the orders this module writes, plus the gaps they
 * predate. Three things are restated rather than invented: `items` (the seed mixes line
 * counts with unit counts, so units are recomputed from the lines), the goods state (the
 * seed's `receivedQty` is the authority, and where it disagrees with the status word the
 * status follows the number and says so) and `orderedAt` (the seed stores a day, not a
 * time — and for an unplaced draft, not even that).
 *
 * The per-line receipt split is only backfilled where one number can mean only one
 * thing: every unit landed. Otherwise the units are carried at order level until a
 * delivery is booked here, because guessing which line they belonged to would put stock
 * on a SKU that may never have arrived.
 *
 * `audited: false` marks goods the demo history claims arrived without a ledger row to
 * show for it, and `moneyBaseline: 'unrecorded'` marks an order whose payments predate
 * this module. The detail states both instead of implying the trail exists.
 */
function fromSeed(row) {
  const catalog = getCatalog()
  const bySku = new Map(catalog.map((product) => [String(product.sku).toUpperCase(), product]))
  const rawLines = row.lines ?? []
  const counted = orderedUnits(rawLines)
  const landed = Math.min(Math.max(Math.trunc(number(row.receivedQty)), 0), counted)
  const allIn = counted > 0 && landed >= counted
  const lines = rawLines.map((line, index) => {
    const product = bySku.get(String(line.sku).toUpperCase())
    return purchaseLine(
      {
        ...line,
        // Indexed, because one SKU can legitimately appear twice on a supplier quote.
        key: `seed-${row.po}-${index}-${line.sku}`,
        received: allIn ? Math.trunc(number(line.qty)) : 0,
      },
      product,
    )
  })

  const money = poTotals({ lines })
  const orderedAt = parseDate(row.ordered)
  const expectedAt = parseDate(row.expected)
  const total = Number.isFinite(row.total) ? roundMoney(row.total) : money.total

  return settle({
    id: row.id,
    po: row.po,
    businessId: getBusinessId(),
    supplier: row.supplier,
    supplierId: findSupplier(row.supplier)?.id ?? null,
    lines,
    subtotal: money.subtotal,
    discount: 0,
    freight: 0,
    taxRate: 0,
    tax: 0,
    total,
    carriedReceived: allIn ? 0 : landed,
    carriedPaid: 0,
    moneyBaseline: 'unrecorded',
    claimedStatus: PURCHASE_STATUSES[row.status]?.value ?? null,
    reference: '',
    note: '',
    ordered: orderedAt ? dayLabel(orderedAt) : '—',
    orderedAt: orderedAt ? orderedAt.toISOString() : null,
    expected: expectedAt ? dayLabel(expectedAt) : '—',
    expectedAt: expectedAt ? expectedAt.toISOString() : null,
    status: row.status,
    method: null,
    payments: [],
    receipts: [],
    movementRefs: [],
    audited: false,
    recordedBy: '',
    placedBy: '',
    receivedAt: null,
    receivedLabel: '',
    cancelledAt: null,
    cancelReason: '',
    unreconciled: roundMoney(total - money.total),
  })
}

const poTime = (row) => (row.orderedAt ? new Date(row.orderedAt).getTime() : 0)

const newestFirst = (a, b) =>
  poTime(b) - poTime(a) ||
  (Number(String(b.po).replace(/\D/g, '')) || 0) - (Number(String(a.po).replace(/\D/g, '')) || 0)

let rows = seedPurchases.map(fromSeed).sort(newestFirst)

let purchaseSequence = Math.max(0, ...rows.map((row) => row.id ?? 0)) + 1
let lineSequence = 0
let receiptSequence = 0
let paymentSequence = 0

const nextPo = () => {
  const highest = rows.reduce(
    (max, row) => Math.max(max, Number(String(row.po).replace(/\D/g, '')) || 0),
    0,
  )
  return `PO-${highest + 1}`
}

// ---- Form state ----------------------------------------------------------

/** A draft line. The picker fills sku/name/cost; the buyer types qty. */
export function newPurchaseLine(product = null, quantity = '') {
  lineSequence += 1
  return {
    key: `line-${lineSequence}`,
    productId: product?.id ?? null,
    sku: product?.sku ?? '',
    name: product?.name ?? '',
    category: product?.category ?? '',
    qty: quantity,
    // The catalog's cost price is the starting quote, not a verdict: a buyer types
    // what the supplier actually charged.
    cost: product?.costPrice != null ? String(product.costPrice) : '',
    received: 0,
  }
}

/** What the New order dialog starts from: one empty line, ordered next week. */
export function emptyPurchaseForm(supplier = '') {
  return {
    supplier,
    lines: [newPurchaseLine()],
    reference: '',
    expected: '',
    freight: '',
    discount: '',
    taxRate: '',
    place: 'ordered',
    amountPaid: '',
    method: 'bank',
    note: '',
  }
}

/**
 * What the order adds up to while it is being typed. The write runs the same
 * function over the same lines, so the preview cannot disagree with the row.
 */
export function previewPurchase(values = {}) {
  const lines = (values.lines ?? []).filter((line) => hasValue(line.sku))
  return poTotals({
    lines: lines.map((line) => ({ ...line, qty: Math.trunc(number(line.qty)), cost: number(line.cost) })),
    freight: values.freight,
    discount: values.discount,
    taxRate: values.taxRate,
  })
}

// ---- Validation ----------------------------------------------------------

/**
 * Every rule the write enforces, in one place, so the form can refuse while the
 * buyer is still typing and the service can refuse again at save time.
 */
export function validatePurchase(values = {}, { id = null } = {}) {
  const errors = {}
  const supplier = String(values.supplier ?? '').trim()
  const listed = findSupplier(supplier)
  // Editing an order is not the same as choosing a supplier. An order already sitting
  // with someone who has since been stopped stays editable — its goods still have to be
  // booked in and its money still has to be recorded — while a new order, or one being
  // moved to a different supplier, may only name someone the master says is orderable.
  const retargeting =
    id == null ||
    String(rows.find((row) => row.id === Number(id))?.supplier ?? '').trim() !== supplier
  if (!supplier) errors.supplier = 'Choose the supplier this order goes to'
  else if (!listed) errors.supplier = `${supplier} is not in the supplier list`
  else if (retargeting && !canOrderFrom(listed))
    errors.supplier = `${listed.name} is ${statusLabelSp(listed.status).toLowerCase()} on the supplier master, reactivate them or choose another`

  const lines = (values.lines ?? []).filter((line) => hasValue(line.sku) || hasValue(line.qty))
  if (lines.length === 0) errors.lines = 'Add at least one product to the order'

  const seen = new Map()
  ;(values.lines ?? []).forEach((line) => {
    const sku = String(line.sku ?? '').trim().toUpperCase()
    const qty = Math.trunc(number(line.qty))
    if (!sku) {
      if (hasValue(line.qty) || hasValue(line.cost)) errors[`${line.key}.sku`] = 'Pick the product this line orders'
      return
    }
    if (!line.productId && !getCatalog().some((product) => String(product.sku).toUpperCase() === sku))
      errors[`${line.key}.sku`] = `${sku} is no longer in the catalog`
    if (!whole(line.qty)) errors[`${line.key}.qty`] = 'Enter a whole number of units above zero'
    else if (qty > 0 && qty < 1) errors[`${line.key}.qty`] = 'Order at least one unit'
    if (!hasValue(line.cost) || !Number.isFinite(Number(line.cost)) || Number(line.cost) < 0)
      errors[`${line.key}.cost`] = 'Enter the unit cost the supplier quoted'
    // The same SKU may be ordered twice at two prices, which is a real supplier
    // quote. It may not be an accidental duplicate of the identical line.
    const cost = roundMoney(line.cost)
    if (seen.has(sku) && roundMoney(seen.get(sku)) === cost)
      errors[`${line.key}.sku`] = `${sku} is already on this order at the same unit cost`
    else seen.set(sku, cost)
  })

  const money = previewPurchase(values)
  if (money.units <= 0 && lines.length > 0 && !errors.lines)
    errors.lines = 'Every line needs a quantity before the order can be raised'
  if (hasValue(values.discount) && number(values.discount) < 0)
    errors.discount = 'A discount cannot be negative'
  else if (number(values.discount) > money.subtotal)
    errors.discount = `That is more than the ${roundMoney(money.subtotal)} the lines add up to`
  if (hasValue(values.freight) && number(values.freight) < 0)
    errors.freight = 'Freight cannot be negative'
  if (hasValue(values.taxRate) && (number(values.taxRate) < 0 || number(values.taxRate) > 100))
    errors.taxRate = 'Tax rate is a percentage between 0 and 100'
  if (values.place === 'ordered' && money.total <= 0)
    errors.lines = 'An order that is being placed needs a value'
  if (hasValue(values.amountPaid) && number(values.amountPaid) > money.total)
    errors.amountPaid = `The supplier cannot be paid more than the ${roundMoney(money.total)} owed`
  // A draft is not yet a bill, so it cannot be part-settled.
  else if (values.place === 'draft' && number(values.amountPaid) > 0)
    errors.amountPaid = 'A draft owes nothing, place the order first'
  if (number(values.amountPaid) > 0 && !isKnownMethod(values.method))
    errors.method = 'Say how the supplier was paid'

  // The supplier's own quote or invoice number on two orders is nearly always a double
  // entry rather than a coincidence, and it is the one thing that catches one.
  const reference = String(values.reference ?? '').trim().toUpperCase()
  if (
    reference &&
    rows.some((row) => row.id !== Number(id) && String(row.reference).toUpperCase() === reference)
  )
    errors.reference = `${reference} is already on another purchase order`

  if (id != null) {
    const existing = rows.find((row) => row.id === Number(id))
    if (!existing) errors.po = 'That order is no longer in the register'
    // Once units have landed they are tied to the lines that booked them (and, on a demo
    // order, to the count the history arrived with). Re-cutting those lines would break
    // that tie, so the order closes to edits at its first receipt.
    else if ((existing.receipts?.length ?? 0) > 0 || existing.receivedUnits > 0)
      errors.po = `${existing.po} already has ${existing.receivedUnits} units received, the lines cannot be re-cut once goods have landed`
    else if (existing.status === 'cancelled') errors.po = 'A cancelled order cannot be edited'
  }

  return errors
}

/**
 * What the edit dialog starts from.
 *
 * The row is turned back into the same field names the write reads, so the form and
 * `updatePurchase` cannot drift apart. The money fields are deliberately left blank: a
 * deposit is a payment event on the ledger, and re-typing it on the order would book it a
 * second time. Each line keeps its `received` count, which is what lets the guard that
 * closes an order after its first delivery see what has already landed.
 */
export function purchaseForm(row) {
  if (!row) return emptyPurchaseForm()
  const lines = (row.lines ?? []).map((line) => ({
    ...line,
    qty: String(line.qty ?? ''),
    cost: String(line.cost ?? ''),
  }))
  return {
    supplier: row.supplier ?? '',
    lines: lines.length > 0 ? lines : [newPurchaseLine()],
    reference: row.reference ?? '',
    expected: row.expectedAt ? isoDay(parseDate(row.expectedAt)) : '',
    freight: row.freight ? String(row.freight) : '',
    discount: row.discount ? String(row.discount) : '',
    taxRate: row.taxRate ? String(row.taxRate) : '',
    place: row.status === 'draft' ? 'draft' : 'ordered',
    amountPaid: '',
    method: row.method ?? 'bank',
    note: row.note ?? '',
  }
}

/**
 * What the order can still take, spread over the lines that are short.
 *
 * `all` has to mean "everything this order can still receive", not "everything every line
 * is missing": on an order that arrived with units counted at order level only, the line
 * caps add up to more than the register still expects, and booking all of them would put
 * the same stock on the shelf twice. The remainder is filled line by line in the order the
 * lines were entered — the split of a delivery is the buyer's own record, so any spread
 * that respects each line's cap is theirs to make, and the total is the figure that is
 * genuinely outstanding.
 */
export function outstandingAllocation(row) {
  let room = outstandingUnits(row?.lines ?? [], row?.carriedReceived)
  const units = {}
  ;(row?.lines ?? []).forEach((line) => {
    const take = Math.min(lineOutstanding(line), room)
    if (take > 0) {
      units[line.key] = take
      room -= take
    }
  })
  return units
}

/**
 * What a delivery would book, line by line. Returns the plan rather than writing
 * it, so the form can show "60 units onto the shelf, 40 still expected" before the
 * buyer commits, and the write can reuse the same maths.
 */
export function receiptPlan(row, input = {}) {
  const lines = row?.lines ?? []
  const requested =
    input.units ?? (input.all ? outstandingAllocation(row) : {})
  const headroom = outstandingUnits(lines, row.carriedReceived)
  const plan = []

  lines.forEach((line) => {
    const cap = Math.max(0, Math.trunc(number(line.qty)) - Math.trunc(number(line.received)))
    const given = Object.prototype.hasOwnProperty.call(requested, line.key)
      ? requested[line.key]
      : 0
    const units = Math.trunc(number(given))
    if (units === 0) return
    plan.push({
      key: line.key,
      productId: line.productId,
      sku: line.sku,
      name: line.name,
      lineQty: Math.trunc(number(line.qty)),
      alreadyReceived: Math.trunc(number(line.received)),
      cap,
      units,
      clamped: units > cap,
      over: units > cap,
    })
  })

  const total = plan.reduce((sum, entry) => sum + entry.units, 0)
  return { plan, total, headroom, wouldExceed: Math.max(0, total - headroom) }
}

function validateReceipt(row, input = {}) {
  const errors = {}
  if (!row) return { id: 'That order is no longer in the register' }

  if (row.status === 'cancelled')
    return { lines: `${row.po} is cancelled, a delivery cannot be booked against it` }
  if (row.status === 'draft')
    return { lines: 'Place the order before booking a delivery against it' }
  if (!canReceive(row))
    return {
      lines: `${row.po} is fully received, all ${row.units} units are already booked into stock, so nothing was moved`,
    }

  const { plan, total, headroom } = receiptPlan(row, input)
  if (total <= 0) errors.units = 'Enter how many units arrived on this delivery'

  plan.filter((entry) => entry.over).forEach((entry) => {
    errors[`${entry.key}.units`] = entry.cap > 0
      ? `${entry.sku} has ${entry.lineQty} ordered and ${entry.alreadyReceived} already booked, at most ${entry.cap} more can come in on this line`
      : `All ${entry.lineQty} units of ${entry.sku} on this order are already received`
  })

  if (total > headroom && plan.every((entry) => !entry.over))
    errors.units = `Only ${headroom} units are still outstanding on ${row.po}`

  const grn = String(input.grn ?? '').trim()
  if (grn && (row.receipts ?? []).some((event) => String(event.grn).toLowerCase() === grn.toLowerCase()))
    errors.grn = `${grn} is already booked on this order, that delivery has been recorded`

  // A delivery note carries a date and is often entered a day late, but it cannot come
  // before the order it delivers or after today.
  if (hasValue(input.receivedAt)) {
    const when = parseDate(input.receivedAt)
    const tomorrow = startOfDay(new Date())
    tomorrow.setDate(tomorrow.getDate() + 1)
    const raised = parseDate(row.orderedAt)
    if (!when) errors.receivedAt = 'Enter the date the goods arrived'
    else if (when >= tomorrow) errors.receivedAt = 'A delivery cannot be booked for a future date'
    else if (raised && when < startOfDay(raised))
      errors.receivedAt = `${row.po} was ordered on ${row.ordered}, a delivery cannot predate it`
  }

  const reason = String(input.note ?? '').trim()
  if (reason.length > 240) errors.note = 'Keep the delivery note under 240 characters'

  return errors
}

function validatePayment(values = {}, row) {
  const errors = {}
  const amount = number(values.amount)
  if (!hasValue(values.amount) || !Number.isFinite(Number(values.amount)))
    errors.amount = 'Enter what was paid the supplier'
  else if (amount <= 0) errors.amount = 'A payment has to be above zero'
  else if (row && amount > row.balance)
    errors.amount = `Only ${roundMoney(row.balance)} is still owed on ${row.po}`

  if (!isKnownMethod(values.method)) errors.method = 'Say how the supplier was paid'
  if (row && row.status === 'draft') errors.amount = 'A draft owes nothing, place the order first'
  // Cancelling an order that already landed does not cancel the debt for it: the goods
  // are on the shelf. An order cancelled empty owes nothing, so paying it would be a gift.
  if (row && row.status === 'cancelled' && row.receivedUnits <= 0)
    errors.amount = `${row.po} was cancelled before anything arrived, nothing is owed on it`

  const reference = String(values.reference ?? '').trim().toUpperCase()
  if (
    reference &&
    rows.some((item) => item.id !== Number(row?.id) && String(item.reference).toUpperCase() === reference)
  )
    errors.reference = `${reference} is already on another purchase order`

  return errors
}

// ---- Writes --------------------------------------------------------------

/** The row behind an id, or null. */
export function findPurchase(id) {
  return rows.find((row) => row.id === Number(id)) ?? null
}

function requirePurchase(id) {
  const row = findPurchase(id)
  if (!row) throw new Error('That purchase order is no longer in the register')
  return row
}

const replace = (row) => {
  rows = rows.map((item) => (item.id === row.id ? row : item))
  return row
}

/**
 * The catalog fields a receipt changes, returned so the page can patch its product picker
 * with the figures the ledger actually wrote instead of holding a stale list and showing
 * an on-hand number that a moment ago became untrue.
 */
function projectPurchaseProduct(product) {
  if (!product) return null
  return {
    id: product.id,
    sku: product.sku,
    name: product.name,
    category: product.category,
    quantity: product.quantity,
    sellingPrice: product.sellingPrice,
    costPrice: product.costPrice,
    reorderPoint: product.reorderPoint,
    status: product.status,
    warehouse: product.warehouse,
  }
}

/**
 * Goods-receipt note number: unique per order, derived from how many deliveries are
 * already booked on it, so a re-submitted dialog cannot mint a second copy of one. The
 * ledger mints its own movement refs (`RC-…`), which have to stay unique across the whole
 * business — which is why the GRN travels in the movement reason and on the receipt event
 * instead of being handed over as a movement reference.
 */
const nextGrn = (row) =>
  `GRN-${String(row.po).replace(/\D/g, '') || row.id}-${(row.receipts?.length ?? 0) + 1}`

const resolveProduct = (line, byId, bySku) =>
  byId.get(Number(line.productId)) ?? bySku.get(String(line.sku).toUpperCase()) ?? null

/**
 * Raises a purchase order. No quantity moves: an order is a promise about stock that has
 * not arrived, and `receivePurchase` is the only writer of the shelf. Keeping the document
 * and the delivery apart is what makes a repeated status change harmless — the document
 * can be re-written all day, and the stock only changes when a crate is booked in.
 */
export function createPurchase(input = {}) {
  return write(() => {
    requireBusiness()
    const errors = validatePurchase(input)
    if (Object.keys(errors).length > 0) throw new PurchaseValidationError(errors)

    const catalog = getCatalog()
    const byId = new Map(catalog.map((product) => [product.id, product]))
    const bySku = new Map(catalog.map((product) => [String(product.sku).toUpperCase(), product]))
    const lines = (input.lines ?? [])
      .filter((line) => hasValue(line.sku))
      .map((line) => purchaseLine(line, resolveProduct(line, byId, bySku)))
      .map((line) => ({ ...line, received: 0 }))

    const money = poTotals({
      lines,
      freight: input.freight,
      discount: input.discount,
      taxRate: input.taxRate,
    })
    const placing = input.place !== 'draft'
    const now = new Date()
    const me = getCurrentUser()?.name ?? 'Unknown user'
    const expected = parseDate(input.expected)
    const deposit = hasValue(input.amountPaid) ? roundMoney(input.amountPaid) : 0

    const row = settle({
      id: purchaseSequence++,
      po: nextPo(),
      businessId: getBusinessId(),
      supplier: String(input.supplier).trim(),
      supplierId: findSupplier(input.supplier)?.id ?? null,
      lines,
      subtotal: money.subtotal,
      discount: money.discount,
      freight: money.freight,
      taxRate: money.taxRate,
      tax: money.tax,
      total: money.total,
      carriedReceived: 0,
      carriedPaid: 0,
      moneyBaseline: 'recorded',
      claimedStatus: null,
      reference: String(input.reference ?? '').trim().toUpperCase(),
      note: String(input.note ?? '').trim(),
      // A draft is raised today and placed later; `placePurchase` re-stamps the order
      // date for the day it actually goes to the supplier, which is what the date window
      // and the overdue watch read.
      ordered: dayLabel(now),
      orderedAt: now.toISOString(),
      expected: expected ? dayLabel(expected) : '—',
      expectedAt: expected ? expected.toISOString() : null,
      status: placing ? 'ordered' : 'draft',
      method: deposit > 0 ? input.method : null,
      payments:
        deposit > 0
          ? [
              {
                id: ++paymentSequence,
                amount: deposit,
                method: input.method,
                at: now.toISOString(),
                user: me,
                note: 'Deposit with the supplier',
              },
            ]
          : [],
      receipts: [],
      movementRefs: [],
      // Nothing has landed yet, so there is nothing to trace yet: every receipt this row
      // goes on to take will carry its own ledger references.
      audited: true,
      recordedBy: me,
      placedBy: placing ? me : '',
      receivedAt: null,
      receivedLabel: '',
      cancelledAt: null,
      cancelReason: '',
      unreconciled: 0,
    })

    rows = [row, ...rows]
    const created = snapshot(row)
    announcePurchase({ purchase: created, stage: placing ? 'placed' : 'raised' })
    return { purchase: created, movements: [], units: 0, nextPo: nextPo() }
  })
}

/**
 * Sends a draft to the supplier. Nothing moves but the clock the order is on: still no
 * stock, still no payment — just a promise the business has now made out loud.
 */
export function placePurchase(id) {
  return write(() => {
    requireBusiness()
    const row = requirePurchase(id)
    if (row.status !== 'draft')
      throw new PurchaseValidationError(
        { status: `${row.po} is already ${row.statusLabel.toLowerCase()}, only a draft can be placed` },
        'Nothing changed',
      )
    if ((row.lines ?? []).length === 0)
      throw new PurchaseValidationError({ lines: 'Add at least one product before placing the order' })

    const now = new Date()
    const me = getCurrentUser()?.name ?? 'Unknown user'
    const next = settle({
      ...row,
      status: 'ordered',
      ordered: dayLabel(now),
      orderedAt: now.toISOString(),
      placedBy: me,
      recordedBy: row.recordedBy || me,
    })
    const placed = snapshot(replace(next))
    announcePurchase({ purchase: placed, stage: 'placed' })
    return placed
  })
}

/**
 * Re-lines an order before anything lands. Money already paid is kept: the deposit was a
 * real event, so the edit refuses rather than quietly reinterpreting it against a new total.
 */
export function updatePurchase(id, input = {}) {
  return write(() => {
    requireBusiness()
    const row = requirePurchase(id)
    const errors = validatePurchase(input, { id })
    if (Object.keys(errors).length > 0) throw new PurchaseValidationError(errors)

    const catalog = getCatalog()
    const byId = new Map(catalog.map((product) => [product.id, product]))
    const bySku = new Map(catalog.map((product) => [String(product.sku).toUpperCase(), product]))
    const lines = (input.lines ?? [])
      .filter((line) => hasValue(line.sku))
      .map((line) => purchaseLine(line, resolveProduct(line, byId, bySku)))
      .map((line) => ({ ...line, received: Math.trunc(number(line.received)) }))

    const money = poTotals({
      lines,
      freight: input.freight,
      discount: input.discount,
      taxRate: input.taxRate,
    })
    if (row.amountPaid > money.total)
      throw new PurchaseValidationError({
        lines: `${row.po} already has ${roundMoney(row.amountPaid)} paid on it, which these lines do not owe`,
      })

    const expected = parseDate(input.expected)
    const placing = input.place !== 'draft'
    const next = settle({
      ...row,
      supplier: String(input.supplier).trim(),
      supplierId: findSupplier(input.supplier)?.id ?? null,
      lines,
      subtotal: money.subtotal,
      discount: money.discount,
      freight: money.freight,
      taxRate: money.taxRate,
      tax: money.tax,
      total: money.total,
      reference: String(input.reference ?? '').trim().toUpperCase(),
      note: String(input.note ?? '').trim(),
      expected: expected ? dayLabel(expected) : '—',
      expectedAt: expected ? expected.toISOString() : null,
      status: placing ? (row.status === 'draft' ? 'draft' : 'ordered') : 'draft',
      // Re-editing a placed order does not un-place it: the day it went out is history.
      placedBy: placing ? row.placedBy || getCurrentUser()?.name || '' : '',
      unreconciled: 0,
    })
    return snapshot(replace(next))
  })
}

/**
 * Books a delivery: the units onto the shelf, the movements that tie them and the
 * goods-receipt note that says which crate, as one unit of work.
 *
 * The order of operations is the guarantee, and it is the shape Sales already proved: the
 * delivery is validated against what is still outstanding, `postStockMovements` plans
 * every line against the running balances and throws before it touches a quantity, and
 * only after the stock has actually moved is the receipt appended. A refused delivery
 * writes no movement, adds no receipt and leaves the status exactly where it was.
 *
 * Why marking the same order received twice cannot double-count: the receipt ledger *is*
 * the definition of received. `outstandingUnits()` is what is left after every booked
 * delivery (plus the units a demo order arrived with), a delivery may book only that
 * remainder per line and in total, and once it reaches zero a second attempt has nothing
 * left to book — `validateReceipt` refuses with the figure already on the shelf instead of
 * posting a duplicate movement. The status falls out of the same arithmetic, so there is
 * no 'received' flag for a repeated update to flip back on. Against a real database this
 * is one `receive_purchase(...)` RPC in one transaction with a SELECT ... FOR UPDATE per
 * product, which additionally closes the window between two clerks reading the remainder.
 */
export function receivePurchase(id, input = {}) {
  return write(() => {
    requireBusiness()
    const row = requirePurchase(id)
    const errors = validateReceipt(row, input)
    if (Object.keys(errors).length > 0)
      throw new PurchaseValidationError(errors, 'Nothing was booked into stock')

    const { plan, total } = receiptPlan(row, input)
    const grn = String(input.grn ?? '').trim() || nextGrn(row)
    const when = parseDate(input.receivedAt) ?? new Date()
    const me = String(input.user ?? '').trim() || getCurrentUser()?.name || 'Unknown user'

    // 1. The shelf, as one all-or-nothing batch. A line whose SKU has since left the
    //    catalog comes back keyed to that line, so the form can point at it.
    let dispatched
    try {
      dispatched = postStockMovements(
        plan.map((entry) => ({
          key: entry.key,
          type: 'in',
          productId: entry.productId,
          quantity: entry.units,
          reason: `Received ${entry.units} × ${entry.sku} on ${row.po} from ${row.supplier} (${grn})`,
          user: me,
          at: when.toISOString(),
        })),
      )
    } catch (failure) {
      if (failure?.fields)
        throw new PurchaseValidationError(asLineFields(failure.fields), 'Nothing was booked into stock')
      throw failure
    }

    // 2. The receipt event, carrying the references it consumed, and the per-line counts
    //    that make the next delivery read what is left rather than what was ordered.
    const booked = new Map(plan.map((entry) => [entry.key, entry.units]))
    const stamped = new Date().toISOString()
    const next = settle({
      ...row,
      lines: (row.lines ?? []).map((line) =>
        booked.has(line.key)
          ? { ...line, received: Math.trunc(number(line.received)) + booked.get(line.key) }
          : line,
      ),
      receipts: [
        ...(row.receipts ?? []),
        {
          id: ++receiptSequence,
          grn,
          date: dayLabel(when),
          at: when.toISOString(),
          bookedAt: stamped,
          units: total,
          lines: plan.map((entry) => ({ key: entry.key, sku: entry.sku, units: entry.units })),
          refs: dispatched.map((entry) => entry.movement.ref),
          user: me,
          note: String(input.note ?? '').trim(),
        },
      ],
      movementRefs: [
        ...(row.movementRefs ?? []),
        ...dispatched.map((entry) => entry.movement.ref),
      ],
      receivedAt: when.toISOString(),
      receivedLabel: dayLabel(when),
      // A demo order's earlier units still have no ledger row behind them, so `audited`
      // is not flipped on: the detail keeps naming that gap instead of hiding it.
      audited: row.audited,
    })

    const stored = replace(next)
    const received = snapshot(stored)
    // Announced last: the shelf has moved, the receipt is on file, so the alert
    // describes a delivery that has actually happened.
    announcePurchase({ purchase: received, stage: 'received', grn, units: total })
    return {
      purchase: received,
      grn,
      units: total,
      movements: dispatched.map((entry) => entry.movement),
      products: dispatched.map((entry) => projectPurchaseProduct(entry.product)),
      outstanding: stored.outstandingUnits,
      complete: stored.outstandingUnits <= 0,
      status: stored.status,
      statusLabel: stored.statusLabel,
    }
  })
}

/**
 * Books money against the supplier's bill. No stock moves — it is either in the building
 * or it is not — and no gateway is called: this writes down what the buyer says was paid,
 * and the payment status falls out of the arithmetic. An order whose money history
 * predates this module stays 'unrecorded' until the whole total is on file, because the
 * gap is unknown rather than unpaid.
 */
export function recordPayment(id, { amount, method, note, reference } = {}) {
  return write(() => {
    requireBusiness()
    const row = requirePurchase(id)
    const errors = validatePayment({ amount, method, reference }, row)
    if (Object.keys(errors).length > 0)
      throw new PurchaseValidationError(errors, 'The payment was not recorded')

    const paid = roundMoney(number(amount))
    const me = getCurrentUser()?.name ?? 'Unknown user'
    const given = String(reference ?? '').trim().toUpperCase()
    const next = settle({
      ...row,
      method,
      reference: given || row.reference,
      payments: [
        ...(row.payments ?? []),
        {
          id: ++paymentSequence,
          amount: paid,
          method,
          at: new Date().toISOString(),
          user: me,
          note: String(note ?? '').trim() || 'Payment recorded',
        },
      ],
    })
    return snapshot(replace(next))
  })
}

/**
 * Stops an order. What has already landed stays on the shelf and in the ledger: reversing
 * stock that is physically in the building would make the on-hand figure a lie, and the
 * honest way to send goods back to a supplier is a Stock Return movement (step 8), which
 * is its own record with its own reason. What has not landed simply stops being expected,
 * and the debt for what did land stands until it is paid.
 */
export function cancelPurchase(id, { reason } = {}) {
  return write(() => {
    requireBusiness()
    const row = requirePurchase(id)
    if (row.status === 'cancelled')
      throw new PurchaseValidationError({ status: `${row.po} is already cancelled` }, 'Nothing changed')
    if (row.status === 'received')
      throw new PurchaseValidationError(
        {
          status: `${row.po} is fully received, there is nothing left to stop. Send the goods back with a stock return instead`,
        },
        'Nothing changed',
      )
    const note = String(reason ?? '').trim()
    if (!note)
      throw new PurchaseValidationError({ reason: 'A cancellation needs a reason for the audit trail' })

    const now = new Date()
    const next = settle({
      ...row,
      status: 'cancelled',
      cancelledAt: now.toISOString(),
      cancelReason: note,
      recordedBy: row.recordedBy || getCurrentUser()?.name || 'Unknown user',
    })
    const stored = replace(next)
    return {
      purchase: snapshot(stored),
      landed: stored.receivedUnits,
      owed: stored.balance,
      expected: stored.outstandingUnits,
    }
  })
}

// ---- Reads ---------------------------------------------------------------

/** The live register, newest first. Everything else about purchases reads through here. */
export function getPurchases() {
  return rows.map(snapshot)
}

export function getPurchase(id) {
  const row = findPurchase(id)
  return row ? snapshot(row) : null
}

/** Every order a supplier holds — "what do we still owe them for?". */
export function purchasesForSupplier(name) {
  const needle = String(name ?? '').trim().toLowerCase()
  return rows
    .filter((row) => String(row.supplier).toLowerCase() === needle)
    .map(snapshot)
}

/** Every order a SKU appears on, newest first — "where did this stock come from?". */
export function purchasesForSku(sku) {
  const needle = String(sku ?? '').trim().toUpperCase()
  return rows
    .filter((row) => (row.lines ?? []).some((line) => String(line.sku).toUpperCase() === needle))
    .map(snapshot)
}

/**
 * Rows inside a window. An empty window means "no date filter", so it is skipped instead
 * of being run through `withinWindow`: an unplaced draft the history never dated has no
 * timestamp to fall inside, and it must still appear when nobody asked for a period. Once
 * a period *is* asked for, an undated order is honestly excluded — it cannot be claimed to
 * be in the last seven days.
 */
export function purchasesWithin(window = {}, now = new Date()) {
  if (!window?.range && !window?.from && !window?.to) return rows.slice()
  return rows.filter((row) => row.orderedAt && withinWindow(row.orderedAt, { ...window, now }))
}

/**
 * Past its expected date and still expecting something. A draft is not late (nothing was
 * promised), a fully received order is not late (it is done) and an order with no expected
 * date is undated rather than overdue — the page says which, because they are different
 * problems to solve.
 */
export function isOverdue(row, now = new Date()) {
  if (!row?.expectedAt) return false
  if (!isPlaced(row) || row.outstandingUnits <= 0) return false
  const at = parseDate(row.expectedAt, now)
  return Boolean(at) && at.getTime() < startOfDay(now).getTime()
}

/** Days past the expected date, 0 when the delivery is not late. */
export function daysLate(row, now = new Date()) {
  if (!isOverdue(row, now)) return 0
  const at = parseDate(row.expectedAt, now)
  return Math.max(0, Math.round((startOfDay(now).getTime() - at.getTime()) / DAY_MS))
}

/**
 * The supplier master shaped for a picker. `ordersHeld`, `unitsAwaiting` and
 * `lastLandedLabel` are read back off the register, and they are the only figures the
 * picker quotes: the master deliberately stores no order count or spend, so nothing here
 * can drift away from the purchase list. A supplier card that disagrees with the register
 * is worse than one with fewer figures.
 *
 * Only placed orders count. A draft is not with the supplier yet, so counting its units as
 * something they are owed would make the picker disagree with the purchase list, which
 * excludes drafts from every "awaiting" rollup for the same reason.
 */
export function getSuppliers() {
  return supplierRows().map((supplier) => {
    const needle = String(supplier.name).trim().toLowerCase()
    const theirs = rows.filter((row) => String(row.supplier).toLowerCase() === needle)
    const live = theirs.filter((row) => row.status !== 'cancelled')
    const placed = live.filter(isPlaced)
    const landed = theirs
      .map((row) => row.receivedAt)
      .filter(Boolean)
      .sort()
      .at(-1)
    return {
      ...supplier,
      ordersHeld: placed.length,
      drafts: live.length - placed.length,
      unitsAwaiting: placed.reduce((sum, row) => sum + number(row.outstandingUnits), 0),
      valueAwaiting: roundMoney(placed.reduce((sum, row) => sum + number(row.total), 0)),
      lastLandedAt: landed ?? null,
      lastLandedLabel: landed ? dayLabel(parseDate(landed)) : '',
    }
  })
}

/**
 * The supplier each SKU last came from, newest non-cancelled order first. `rows` is already
 * sorted newest-first, so the first hit is the most recent one. A SKU nobody has ever
 * bought has no entry, which is the answer the low-stock card should print ("assign a
 * supplier") instead of naming a guess.
 */
export function supplierBySku() {
  const map = new Map()
  rows.forEach((row) => {
    if (row.status === 'cancelled') return
    ;(row.lines ?? []).forEach((line) => {
      const key = String(line.sku ?? '').toUpperCase()
      if (key && !map.has(key)) map.set(key, row.supplier)
    })
  })
  return map
}

/**
 * The register plus everything the page derives around it: the filter facets, the live
 * catalog the order lines pick from, the supplier master and the session that signs the
 * order.
 */
export async function fetchPurchases() {
  await ensureCatalog()
  const catalog = getCatalog()
  return read({
    rows: rows.map(snapshot),
    // The picker needs live figures: an order line has to name a product that exists.
    products: catalog.map(projectPurchaseProduct).sort((a, b) => a.name.localeCompare(b.name)),
    suppliers: getSuppliers().sort((a, b) => a.name.localeCompare(b.name)),
    facets: {
      suppliers: [...new Set(rows.map((row) => row.supplier))].sort(),
      statuses: PURCHASE_STATUS_LIST,
      paymentStates: PURCHASE_MONEY_STATES,
      categories: [...new Set(catalog.map((product) => product.category).filter(Boolean))].sort(),
    },
    ranges: DATE_RANGES,
    me: getCurrentUser()?.name ?? '',
    business: getCurrentBusiness()?.name ?? null,
    // The next number the register will hand out, so the form can show it before saving.
    nextPo: nextPo(),
  })
}

export {
  DATE_RANGES,
  PAYMENT_NOTE,
  PURCHASE_MONEY_STATES,
  PURCHASE_STATUSES,
  PURCHASE_STATUS_LIST,
  moneyLabelPo,
  statusLabelPo,
}

// ---- Derived figures -----------------------------------------------------

/**
 * Totals for the page. Everything is summed from the rows handed in, so the cards and the
 * table cannot disagree, and nothing is compared against an invented previous period — the
 * caption quotes a count that exists in these rows.
 *
 * Three figures are deliberately split out rather than folded into a headline: drafts (a
 * promise not yet made), the units a demo order arrived with but cannot trace (`untraceable`)
 * and orders whose money state is unrecorded (`moneyUnrecorded`) — calling that bucket
 * `owed` would book a debt the history never stated. A draft is left out of `owed` for the
 * same reason in the other direction: it has no bill yet, so its total is committed spend,
 * not money due.
 *
 * Money and goods use different populations on purpose. Every goods figure below is measured
 * over orders that were never cancelled; `paid` and `owed` additionally keep a cancelled
 * order that had received goods, because stopping the rest of an order does not cancel the
 * debt for the crates already in the building (`owedCancelled` states that slice so the two
 * populations can still be reconciled).
 */
export function summarizePurchases(list = rows, now = new Date()) {
  const live = list.filter((row) => row.status !== 'cancelled')
  const drafts = live.filter((row) => row.status === 'draft')
  const placed = live.filter((row) => isPlaced(row))
  const awaiting = placed.filter((row) => row.outstandingUnits > 0)
  const complete = placed.filter((row) => row.outstandingUnits <= 0)
  const money = (entries) => roundMoney(entries.reduce((sum, row) => sum + number(row.total), 0))

  // Everything the module has a stated money record for, cancelled orders included.
  const billed = list.filter(
    (row) => row.status !== 'draft' && row.paymentStatus !== 'unrecorded',
  )
  const moneyUnrecorded = live.filter((row) => row.paymentStatus === 'unrecorded')
  // Everything goods-side is measured over placed orders only: that is the population where
  // "ordered versus arrived" means something, so the rate can never outgrow 100%.
  const orderedTotal = placed.reduce((sum, row) => sum + number(row.units), 0)
  const landedTotal = placed.reduce((sum, row) => sum + number(row.receivedUnits), 0)
  const stillExpected = placed.reduce((sum, row) => sum + number(row.outstandingUnits), 0)
  // Units that landed on an order later cancelled: real stock, so it is stated, but it is
  // kept out of the fulfilment rate rather than quietly inflating it.
  const cancelledLanded = list
    .filter((row) => row.status === 'cancelled')
    .reduce((sum, row) => sum + number(row.receivedUnits), 0)

  const byStatus = PURCHASE_STATUS_LIST.reduce((acc, entry) => {
    const mine = list.filter((row) => row.status === entry.value)
    acc[entry.value] = { count: mine.length, value: money(mine), units: mine.reduce((sum, row) => sum + number(row.units), 0) }
    return acc
  }, {})

  const byPayment = PURCHASE_MONEY_STATES.reduce((acc, entry) => {
    const mine = list.filter((row) => row.paymentStatus === entry.value)
    acc[entry.value] = { count: mine.length, value: money(mine), balance: roundMoney(mine.reduce((sum, row) => sum + number(row.balance), 0)) }
    return acc
  }, {})

  const bySupplier = new Map()
  live.forEach((row) => {
    const entry = bySupplier.get(row.supplier) ?? {
      supplier: row.supplier,
      orders: 0,
      value: 0,
      awaitingUnits: 0,
      landedUnits: 0,
      owed: 0,
    }
    entry.orders += 1
    entry.value = roundMoney(entry.value + number(row.total))
    // A draft is not yet expected, so it contributes no awaiting units.
    entry.awaitingUnits += isPlaced(row) ? number(row.outstandingUnits) : 0
    entry.landedUnits += number(row.receivedUnits)
    if (row.status !== 'draft' && row.paymentStatus !== 'unrecorded')
      entry.owed = roundMoney(entry.owed + number(row.balance))
    bySupplier.set(row.supplier, entry)
  })

  const late = list.filter((row) => isOverdue(row, now))
  const stamps = list.map((row) => parseDate(row.orderedAt, now)?.getTime()).filter(Boolean)
  const suppliersRanked = [...bySupplier.values()].sort((a, b) => b.value - a.value)

  return {
    orders: list.length,
    suppliers: new Set(live.map((row) => row.supplier)).size,
    skus: new Set(live.flatMap((row) => (row.lines ?? []).map((line) => line.sku))).size,
    lines: live.reduce((sum, row) => sum + (row.lines ?? []).length, 0),
    // Money.
    committedValue: money(placed),
    draftValue: money(drafts),
    totalValue: money(live),
    cancelledValue: money(list.filter((row) => row.status === 'cancelled')),
    average: placed.length ? roundMoney(money(placed) / placed.length) : 0,
    largest: placed.length ? roundMoney(Math.max(...placed.map((row) => number(row.total)))) : 0,
    paid: roundMoney(billed.reduce((sum, row) => sum + number(row.amountPaid), 0)),
    owed: roundMoney(billed.reduce((sum, row) => sum + number(row.balance), 0)),
    owedCancelled: roundMoney(
      billed
        .filter((row) => row.status === 'cancelled')
        .reduce((sum, row) => sum + number(row.balance), 0),
    ),
    // Goods.
    orderedUnits: orderedTotal,
    landedUnits: landedTotal,
    stillExpected,
    cancelledLanded,
    receiptRate: orderedTotal > 0 ? Math.min(100, Math.round((landedTotal / orderedTotal) * 100)) : 0,
    // Where the orders are, and what is wrong with them.
    drafts: drafts.length,
    awaiting: awaiting.length,
    complete: complete.length,
    cancelled: list.filter((row) => row.status === 'cancelled').length,
    overdue: late.length,
    overdueValue: money(late),
    overdueUnits: late.reduce((sum, row) => sum + number(row.outstandingUnits), 0),
    undated: live.filter((row) => !row.orderedAt).length,
    untraceable: list.filter((row) => number(row.carriedReceived) > 0).length,
    carriedUnits: Math.trunc(list.reduce((sum, row) => sum + number(row.carriedReceived), 0)),
    moneyUnrecorded: moneyUnrecorded.length,
    moneyUnrecordedValue: money(moneyUnrecorded),
    restated: list.filter((row) => row.statusRestated).length,
    unreconciled: list.filter((row) => Math.abs(number(row.unreconciled)) > 0.005).length,
    byStatus,
    byPayment,
    bySupplier: suppliersRanked,
    topSuppliers: suppliersRanked.slice(0, 5),
    newestAt: stamps.length ? Math.max(...stamps) : null,
    oldestAt: stamps.length ? Math.min(...stamps) : null,
  }
}

// ---- The document --------------------------------------------------------

/**
 * The printable order: what was bought, from whom, what has landed and what is owed. The
 * component renders this and holds no maths of its own, so a PDF export or an emailed copy
 * later builds from the same object. The money is re-derived from the stored lines rather
 * than read back off the row, which is what lets `unreconciled` name the gap on a demo
 * order whose printed total and line values disagree.
 */
export function buildPurchaseDocument(row, { business = null, supplier = null } = {}) {
  if (!row) return null
  const money = poTotals({
    lines: row.lines,
    freight: row.freight,
    discount: row.discount,
    taxRate: row.taxRate,
  })
  return {
    po: row.po,
    issuedAt: row.orderedAt,
    date: row.ordered,
    expected: row.expected,
    business,
    supplier: supplier ?? { name: row.supplier },
    buyer: row.placedBy || row.recordedBy || '',
    recordedBy: row.recordedBy || '',
    reference: row.reference,
    note: row.note,
    lines: (row.lines ?? []).map((line) => ({ ...line, outstanding: lineOutstanding(line) })),
    units: row.units ?? money.units,
    subtotal: money.subtotal,
    discount: money.discount,
    goods: money.goods,
    freight: money.freight,
    taxable: money.taxable,
    taxRate: money.taxRate,
    tax: money.tax,
    total: row.total,
    // The goods clock, with the receipts that produced it.
    status: row.status,
    statusLabel: row.statusLabel,
    statusRestated: row.statusRestated,
    claimedStatusLabel: row.claimedStatus ? statusLabelPo(row.claimedStatus) : null,
    receivedUnits: row.receivedUnits,
    bookedUnits: row.bookedUnits,
    carriedReceived: row.carriedReceived,
    outstandingUnits: row.outstandingUnits,
    receiptPct: row.receiptPct,
    receiptSplit: row.receiptSplit,
    receipts: row.receipts ?? [],
    canReceive: row.canReceive,
    receivedLabel: row.receivedLabel,
    movements: row.movementRefs ?? [],
    audited: row.audited,
    // The money clock.
    amountPaid: row.amountPaid,
    balance: row.balance,
    paymentStatus: row.paymentStatus,
    paymentStatusLabel: row.paymentStatusLabel,
    method: row.method,
    methodLabel: paymentLabel(row.method),
    payments: row.payments ?? [],
    moneyUnrecorded: row.moneyBaseline === 'unrecorded',
    cancelledAt: row.cancelledAt,
    cancelReason: row.cancelReason,
    unreconciled: row.unreconciled,
    footer: PAYMENT_NOTE,
  }
}

/** What a toast or a summary line says about an order, without re-deriving it. */
export function describeOrder(row) {
  if (!row) return 'an order'
  return `${row.po} · ${row.supplier} · ${describePurchase(row.lines ?? [])}`
}
