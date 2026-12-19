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
// The Supabase step is complete on the write side. The register is read off
// `purchases` and `purchase_items`, and all six acts go through doors the workspace
// owns: raise_purchase(...) files an order and its lines in one transaction with the PO
// drawn from next_po(), place_purchase(...) sends a draft, update_purchase(...) re-lines
// a draft or corrects a placed order's logistics, receive_purchase(...) books a delivery
// — the ledger entries, the line balances, the order and the receipt event that names the
// goods-receipt note — inside one row lock, record_purchase_payment(...) appends a payment
// against what is still owed and cancel_purchase(...) stops an order. Nothing below issues
// an UPDATE on purchases or a DELETE on purchase_items, which is what makes a double
// click, a second clerk and a re-submitted dialog all come back as one order.
//
// The plan-then-write ordering below is deliberately the same shape as those functions,
// so the browser validates for the form's sake and the door decides for the table's. A
// refusal from either side arrives as the same PurchaseValidationError, and a refusal from
// the door is quoted in the door's own words rather than paraphrased here.
// ---------------------------------------------------------------------------

import { purchases as seedPurchases, suppliers as seedSuppliers } from '@/data/mockData'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { ensureCatalog, getCatalog, postStockMovements, resyncCatalog } from '@/services/productsService'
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

//  The same seam in the other direction, which productsService keeps for categories:
//  the directory is now a table read, so an order raised against the workspace has to
//  be able to name a supplier that is actually on it. suppliersService hands its loader
//  down at module load, so this module never imports the service that imports it.

let supplierPrimer = null

export function registerSupplierPrimer(loader) {
  if (typeof loader === 'function') supplierPrimer = loader
}

/** Loads the supplier directory, when a module has said how. */
export function primeSuppliers() {
  return supplierPrimer ? supplierPrimer() : Promise.resolve(false)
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
 *
 * Against the table the rename half is already done: `purchases_supplier_per_business`
 * is ON UPDATE CASCADE, so the workspace re-cites its own orders the moment the master
 * row changes, and the UPDATE issued here simply matches nothing. The statement this
 * function has to make real is the second case, where an order moves to a *different*
 * supplier because the old row is being deleted — no cascade reaches that, and
 * ON DELETE RESTRICT would refuse the deletion while any order still named them.
 * The in-memory copy is re-titled either way, so the register agrees with the table
 * without waiting for the next read.
 */
export async function retitleSupplier({ from, to, supplierId = null } = {}) {
  const needle = String(from ?? '').trim().toLowerCase()
  const target = String(to ?? '').trim()
  if (!needle || !target) return 0

  // The spellings the register actually holds, because the column is matched exactly
  // and a case-insensitive filter is not something PostgREST can express.
  const cited = [
    ...new Set(
      rows
        .filter((row) => String(row.supplier).trim().toLowerCase() === needle)
        .map((row) => row.supplier),
    ),
  ]

  if (isLive() && cited.length > 0) {
    const { error } = await supabase
      .from('purchases')
      .update({ supplier: target })
      .eq('business_id', getBusinessId())
      .in('supplier', cited)
    if (error)
      throw new Error(`${from}'s orders could not be moved to ${target}: ${error.message}`)
  }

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
    // The table's own row id, carried through an edit so a placed order can resend the
    // lines it already has. update_purchase() compares what arrives against what is
    // stored by id, and receive_purchase() lands a delivery on one row rather than on
    // whichever line shares the SKU. A line that has never been filed has no id yet.
    itemId: line.itemId ?? null,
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
 * Whether the lines on the form are still the lines on the order.
 *
 * Compared as a sorted multiset of (row id, quantity, unit cost) rather than in order,
 * because a line can be retyped without being changed: the form holds text, so '5' and
 * '5.00' are the same order. A line with no id was not on the order at all, which is
 * itself a change. This is the same comparison update_purchase() makes inside the
 * transaction, so the dialog and the table refuse the same edit for the same reason.
 */
function samePurchaseLines(stored = [], incoming = []) {
  const shape = (list) =>
    (list ?? [])
      .filter((line) => hasValue(line.sku))
      .map((line) => `${line.itemId ?? 'unfiled'}|${Math.trunc(number(line.qty))}|${roundMoney(line.cost)}`)
      .sort()
  const before = shape(stored)
  const after = shape(incoming)
  return before.length === after.length && before.every((entry, index) => entry === after[index])
}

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
  // The table refuses a delivery promised before the order itself existed
  // (purchases_lifecycle_is_coherent), and it is right to. A new order is raised
  // today, so the earliest day it can promise is today; an order already on the
  // register can still promise a day in the past, because that is what an overdue
  // one looks like. Measured by day, not by instant: the form records a date, and
  // the day the order was raised counts as promiseable.
  if (hasValue(values.expected)) {
    const promised = parseDate(values.expected)
    const existing = id == null ? null : rows.find((row) => row.id === Number(id))
    const raised = existing ? parseDate(existing.orderedAt) : null
    if (!promised) errors.expected = 'Enter the day the goods are expected'
    else if (raised && promised < startOfDay(raised))
      errors.expected = `${existing.po} was raised on ${existing.ordered}, a delivery cannot be promised before it`
    else if (!raised && promised < startOfDay(new Date()))
      errors.expected = 'An order cannot promise a delivery date that has already passed'
  }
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
    // Once an order has gone to the supplier its lines are the deal that was struck, not a
    // draft being tidied. The table refuses a re-cut — purchase_items_delete requires
    // placed_at is null — and the register now refuses it here too, so the demo and the
    // workspace say the same sentence. The date, the reference and the note stay editable:
    // those are logistics, and the door agrees.
    else if (existing.status !== 'draft' && !samePurchaseLines(existing.lines, values.lines))
      errors.lines = `${existing.po} is already with ${existing.supplier}, so its lines are what was agreed. Correct the date, the reference or the note here, or cancel it and raise the new order.`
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
      itemId: line.itemId ?? null,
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

// ---- PostgreSQL ----------------------------------------------------------
//
// The register is the table's. Each order is read from `purchases` with its
// `purchase_items` in the same round trip, and every figure the page quotes is still
// derived rather than stored: the goods state falls out of the three timestamps and
// the line balances, the money state out of the payments, the units out of the
// ledger. What the columns add over the demo register is that none of it is re-rolled
// on load — an order raised last week is the same order this week, with the same
// lines, the same deposit and the same name against it.

/** 'demo' while mockData is behind the screen, 'supabase' once the table is. */
let registerOrigin = 'demo'
let registerSyncFailure = null
let registerLoadedFor = null
let registerLoading = null

// PostgREST caps a response at the project's max-rows setting, 1000 by default.
const PAGE_CEILING = 1000

export function getRegisterOrigin() {
  return registerOrigin
}

/** Why the register is demo data rather than the table, when it is. */
export function getRegisterSyncFailure() {
  return registerSyncFailure
}

/** True when the table — not mockData — is behind the screen. */
function isLive() {
  return registerOrigin === 'supabase' && Boolean(supabase)
}

function dbProblem(error, subject) {
  return new Error(`${subject} was refused by the workspace: ${error.message}`)
}

/**
 * numeric(14,2) arrives as a string over the REST interface, and a register that
 * sums money cannot do it against text.
 */
const moneyNumber = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0)

/**
 * One purchase_items row, as a line of an order.
 *
 * `key` is the line's own id rather than a sequence number, because a receipt has to
 * land against one row and an order may quote the same SKU twice at two prices. The
 * product id is kept as the table holds it: when a SKU leaves the catalog,
 * purchase_items.product_id is set null while the name and the sku stay as snapshot,
 * so the order remains readable and receive_purchase() is the one to say which units
 * cannot be put on a shelf.
 */
function fromDbPurchaseLine(item, product) {
  const qty = Math.trunc(Number(item.qty_ordered) || 0)
  const cost = roundMoney(item.unit_cost)
  return {
    key: `db-${item.id}`,
    itemId: Number(item.id),
    position: Number(item.position) || 0,
    productId: item.product_id == null ? product?.id ?? null : Number(item.product_id),
    sku: item.sku,
    name: item.product_name,
    category: item.category ?? '',
    image: product?.image ?? '',
    qty,
    cost,
    received: Math.trunc(Number(item.qty_received) || 0),
    lineValue: roundMoney(qty * cost),
  }
}

/**
 * A purchases row and its lines, in the shape the register reads.
 *
 * Three things the demo history stores are recomputed here, because the table
 * deliberately has no column for them:
 *
 *   `status` — cancelled_at set, placed_at null, or the line arithmetic in between;
 *   the money state — from the payments, so a deposit booked weeks ago still counts;
 *   `method` — the last payment's, not a field a form writes.
 *
 * `carriedReceived` is 0 and `moneyBaseline` is 'recorded' on every row, because the
 * columns state their lines and their money: the two confessions the demo history
 * needs — units counted at order level with no line to belong to, and payments that
 * predate this module — have nothing to stand for against a table. `unreconciled` is
 * still measured rather than assumed, so a row that ever states a total its lines
 * refuse to add up to is still reported rather than quietly corrected.
 */
function fromDbPurchase(row, items) {
  const catalog = getCatalog()
  const byId = new Map(catalog.map((product) => [product.id, product]))
  const bySku = new Map(catalog.map((product) => [String(product.sku).toUpperCase(), product]))
  const lines = (items ?? [])
    .slice()
    .sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0))
    .map((item) =>
      fromDbPurchaseLine(
        item,
        byId.get(Number(item.product_id)) ?? bySku.get(String(item.sku).toUpperCase()),
      ),
    )

  const payments = Array.isArray(row.payments) ? row.payments : []
  const receipts = Array.isArray(row.receipts) ? row.receipts : []
  const orderedAt = parseDate(row.ordered_at)
  const expectedAt = parseDate(row.expected_at)
  const landedAt = parseDate(row.received_at)
  const total = moneyNumber(row.total)
  const money = poTotals({
    lines,
    freight: row.freight,
    discount: row.discount,
    taxRate: row.tax_rate,
  })

  return settle({
    id: Number(row.id),
    po: row.po,
    businessId: row.business_id,
    supplier: row.supplier,
    supplierId: findSupplier(row.supplier)?.id ?? null,
    lines,
    subtotal: moneyNumber(row.subtotal),
    discount: moneyNumber(row.discount),
    freight: moneyNumber(row.freight),
    taxRate: moneyNumber(row.tax_rate),
    tax: moneyNumber(row.tax),
    total,
    reference: row.reference ?? '',
    note: row.note ?? '',
    ordered: orderedAt ? dayLabel(orderedAt) : '—',
    orderedAt: orderedAt ? orderedAt.toISOString() : null,
    expected: expectedAt ? dayLabel(expectedAt) : '—',
    expectedAt: expectedAt ? expectedAt.toISOString() : null,
    // The lifecycle, read back off the three timestamps that are the whole state.
    status: row.cancelled_at ? 'cancelled' : row.placed_at == null ? 'draft' : 'ordered',
    method: payments.at(-1)?.method ?? null,
    payments: payments.map((entry) => ({ ...entry, amount: moneyNumber(entry.amount) })),
    receipts,
    movementRefs: row.movement_refs ?? [],
    carriedReceived: 0,
    carriedPaid: 0,
    moneyBaseline: 'recorded',
    claimedStatus: null,
    // Every unit the table counts as received was raised by receive_purchase(), which
    // writes the ledger entry and the line balance together, so the trail exists.
    audited: true,
    recordedBy: row.recorded_by ?? '',
    placedBy: row.placed_by ?? '',
    receivedAt: row.received_at ?? null,
    receivedLabel: landedAt ? dayLabel(landedAt) : '',
    cancelledAt: row.cancelled_at ?? null,
    cancelReason: row.cancel_reason ?? '',
    unreconciled: roundMoney(total - money.total),
  })
}

async function loadFromDb(businessId) {
  // One request, not two: purchase_items has no business_id of its own by design, so
  // its policy decides who may read a line by asking which order it belongs to.
  // Embedding keeps that answer the database's rather than a filter assembled here.
  const { data, error } = await supabase
    .from('purchases')
    .select('*, purchase_items(*)')
    .eq('business_id', businessId)
    .order('ordered_at', { ascending: false })
  if (error) return { message: error.message }

  const loaded = (data ?? []).map((row) => fromDbPurchase(row, row.purchase_items))
  return {
    rows: loaded.sort(newestFirst),
    warning:
      loaded.length === PAGE_CEILING
        ? `The purchase register hit the ${PAGE_CEILING}-order read ceiling, so what the page shows is partial.`
        : null,
  }
}

/**
 * Points the module at this workspace's orders, once per business — memoised on the
 * business id and on an in-flight promise, the same shape as ensureCatalog(), because
 * the suppliers, reports, dashboard and purchase pages all read the same register.
 *
 * A workspace with no orders is shown as empty rather than falling back to the seed.
 * An over-restrictive policy returns zero rows with no error, which is the same shape
 * as a business that has not bought anything yet, and the two are worth telling apart.
 */
export function ensurePurchases() {
  if (!isSupabaseConfigured || !supabase) return Promise.resolve(false)
  const id = getBusinessId()
  if (!id) return Promise.resolve(false)
  if (registerLoadedFor === id) return Promise.resolve(true)
  if (registerLoading) return registerLoading

  registerLoading = loadFromDb(id)
    .then((result) => {
      if (!result) {
        registerSyncFailure = 'The purchase register could not be read.'
        return false
      }
      if (result.message) {
        registerSyncFailure = result.message
        return false
      }
      rows = result.rows
      // The counters have to clear the highest id the table handed out, or the next
      // local row is created with an id something already has. Receipt and payment
      // ids are per order in the jsonb, so this only keeps the demo counters out of
      // their way rather than predicting them.
      purchaseSequence = Math.max(0, ...rows.map((row) => row.id ?? 0)) + 1
      receiptSequence = Math.max(
        receiptSequence,
        0,
        ...rows.flatMap((row) => row.receipts ?? []).map((event) => Number(event.id) || 0),
      )
      paymentSequence = Math.max(
        paymentSequence,
        0,
        ...rows.flatMap((row) => row.payments ?? []).map((entry) => Number(entry.id) || 0),
      )
      registerOrigin = 'supabase'
      registerLoadedFor = id
      registerSyncFailure = result.warning ?? null
      return true
    })
    .finally(() => {
      registerLoading = null
    })

  return registerLoading
}

/** Drops the guess and reads the register off the table again. */
export function resyncPurchases() {
  registerLoadedFor = null
  registerLoading = null
  return ensurePurchases()
}

// ---- Writes: PostgreSQL --------------------------------------------------
//
// Six doors, all of them the workspace's own, and no UPDATE on purchases or DELETE on
// purchase_items anywhere below. Each function takes the row lock, recomputes the money
// from the lines and returns the order it wrote — and a plpgsql function cannot answer an
// embedded select, so the lines are read back afterwards. That order is the honest one:
// by then the table has decided what the lines are, and this module is reporting it.

/** The lines of one order, in the shape the register reads them. */
async function loadPurchaseItems(purchaseId) {
  const { data, error } = await supabase
    .from('purchase_items')
    .select('*')
    .eq('purchase_id', purchaseId)
    .order('position')
  if (error) throw dbProblem(error, 'The lines of the order just written')
  return data ?? []
}

/**
 * Files an order the workspace just wrote back into the register.
 *
 * The table owns the identities now, so the local counters only have to stay clear of the
 * ids it handed out rather than predict them. Receipt and payment ids are per-order
 * ordinals inside the jsonb, so bumping those two is about not colliding with a demo row
 * in a browser that switches register mid-session, not about matching the table.
 */
async function fileLivePurchase(row) {
  const stored = fromDbPurchase(row, await loadPurchaseItems(row.id))
  rows = rows.some((item) => item.id === stored.id)
    ? rows.map((item) => (item.id === stored.id ? stored : item))
    : [stored, ...rows]
  rows.sort(newestFirst)
  purchaseSequence = Math.max(purchaseSequence, stored.id + 1)
  receiptSequence = Math.max(
    receiptSequence,
    0,
    ...(stored.receipts ?? []).map((event) => Number(event.id) || 0),
  )
  paymentSequence = Math.max(
    paymentSequence,
    0,
    ...(stored.payments ?? []).map((entry) => Number(entry.id) || 0),
  )
  return stored
}

/** One line of the form, as the doors take it. */
const toDbPurchaseLine = (line) => ({
  item_id: line.itemId ?? null,
  product_id: line.productId ?? null,
  sku: String(line.sku ?? '').trim() || null,
  qty: Math.trunc(number(line.qty)),
  unit_cost: roundMoney(line.cost),
})

/**
 * A promised day, handed to the table at noon UTC.
 *
 * The column is a timestamptz and the form records a day. Local midnight is what the
 * buyer means and what this browser would send, and it is also what a session west of
 * UTC reads back as the day before — which would move a delivery date and could trip the
 * rule that an order cannot promise a day earlier than the one it was raised on. Noon is
 * twelve hours clear of either edge, which covers every civil offset in use.
 */
function toDbInstant(date) {
  if (!date) return null
  return new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0),
  ).toISOString()
}

/**
 * A door's refusal, in the shape the dialogs already read.
 *
 * The functions raise in words a buyer can act on — "PO-12 is already placed, only a
 * draft can be placed." — and PostgREST hands that text back. It is filed against the
 * order rather than against an input, because what was refused is the order, and the page
 * then quotes the door instead of inventing a sentence here. A raw constraint violation
 * reads worse and is still passed through unchanged: paraphrasing it would be guessing at
 * what the table meant.
 */
function liveRefusal(error, fallback) {
  const message = String(error?.message ?? '').trim() || fallback
  return new PurchaseValidationError({ po: message }, message)
}

/** The order form's money fields, as the doors take them. */
const toDbTerms = (values) => ({
  p_discount: number(values.discount),
  p_freight: number(values.freight),
  p_tax_rate: number(values.taxRate),
  p_reference: String(values.reference ?? '').trim().toUpperCase() || null,
  p_note: String(values.note ?? '').trim() || null,
  p_expected_at: toDbInstant(parseDate(values.expected)),
})

/**
 * One door, called.
 *
 * A door that refuses answers with a message, and a door that is denied to us answers
 * with nothing at all — PostgREST can hand back a null payload with no error, and a
 * missing `returning` clause would look the same from here. Both are a refusal, and
 * `fileLivePurchase()` reading `row.id` off nothing would surface as a TypeError, which
 * the page would report as a crash rather than as the door saying no. So the payload is
 * checked in the one place all six calls pass through.
 */
async function callDoor(name, params, fallback) {
  const { data, error } = await supabase.rpc(name, params)
  if (error || !data) throw liveRefusal(error, fallback)
  return data
}

async function raisePurchaseOnDb(input, lines, placing) {
  const data = await callDoor(
    'raise_purchase',
    {
      p_supplier: String(input.supplier).trim(),
      p_lines: lines.map(toDbPurchaseLine),
      ...toDbTerms(input),
      p_place: placing,
      p_deposit: hasValue(input.amountPaid) ? roundMoney(input.amountPaid) : 0,
      p_method: input.method ?? 'bank',
    },
    'The workspace refused this order.',
  )

  const created = snapshot(await fileLivePurchase(data))
  announcePurchase({ purchase: created, stage: placing ? 'placed' : 'raised' })
  return {
    purchase: created,
    movements: [],
    units: 0,
    // next_po() belongs to the workspace, so the form is told the number is drawn there
    // rather than being promised one this browser guessed at.
    nextPo: null,
  }
}

async function placePurchaseOnDb(row) {
  const data = await callDoor(
    'place_purchase',
    { p_purchase_id: row.id },
    `${row.po} could not be placed.`,
  )

  const placed = snapshot(await fileLivePurchase(data))
  announcePurchase({ purchase: placed, stage: 'placed' })
  return placed
}

async function editPurchaseOnDb(row, input, lines) {
  const data = await callDoor(
    'update_purchase',
    {
      p_purchase_id: row.id,
      p_supplier: String(input.supplier).trim(),
      // Write-through, the way the form works: every field the dialog holds is sent, not
      // only the ones that changed. A placed order has to resend its own lines to prove it
      // has not re-cut them, which is why the dialog keeps them on screen read-only.
      p_lines: lines.map(toDbPurchaseLine),
      ...toDbTerms(input),
    },
    `${row.po} could not be edited.`,
  )
  return snapshot(await fileLivePurchase(data))
}

async function receivePurchaseOnDb(row, plan, input) {
  const data = await callDoor(
    'receive_purchase',
    {
      p_purchase_id: row.id,
      p_lines: plan.map((entry) => ({
        item_id: entry.itemId ?? null,
        product_id: entry.productId ?? null,
        sku: entry.sku ?? null,
        qty: entry.units,
      })),
      p_note: String(input.note ?? '').trim() || null,
      // Left blank on purpose when the buyer did not bring a note number: the door mints
      // GRN-<po>-<n> from the receipts already filed, which is the one sequence two clerks
      // cannot both be handed.
      p_grn: String(input.grn ?? '').trim(),
    },
    'The delivery was not booked.',
  )

  // The shelf moved inside the table, so the local copy of it is thrown away and read
  // again rather than patched by hand. Editing the figures here is exactly how a browser
  // ends up showing stock the ledger does not have.
  await resyncCatalog()

  const stored = await fileLivePurchase(data)
  const received = snapshot(stored)
  const event = received.receipts?.at(-1) ?? null
  announcePurchase({
    purchase: received,
    stage: 'received',
    grn: event?.grn ?? '',
    units: event?.units ?? 0,
  })

  const moved = new Set(plan.map((entry) => entry.productId).filter((id) => id != null))
  return {
    purchase: received,
    grn: event?.grn ?? String(input.grn ?? '').trim(),
    units: event?.units ?? plan.reduce((sum, entry) => sum + entry.units, 0),
    // The receipt event carries the movement references the door posted, which is what the
    // page counts when it says how many movements a delivery filed.
    movements: (event?.refs ?? []).map((ref) => ({ ref })),
    products: getCatalog()
      .filter((product) => moved.has(product.id))
      .map(projectPurchaseProduct),
    outstanding: stored.outstandingUnits,
    complete: stored.outstandingUnits <= 0,
    status: stored.status,
    statusLabel: stored.statusLabel,
  }
}

async function payPurchaseOnDb(row, { amount, method, note, reference } = {}) {
  const data = await callDoor(
    'record_purchase_payment',
    {
      p_purchase_id: row.id,
      p_amount: roundMoney(number(amount)),
      p_method: method,
      p_note: String(note ?? '').trim() || null,
      p_reference: String(reference ?? '').trim().toUpperCase() || null,
    },
    'The payment was not recorded.',
  )
  return snapshot(await fileLivePurchase(data))
}

async function cancelPurchaseOnDb(row, reason) {
  const data = await callDoor(
    'cancel_purchase',
    { p_purchase_id: row.id, p_reason: reason },
    `${row.po} was not cancelled.`,
  )

  const stored = await fileLivePurchase(data)
  return {
    purchase: snapshot(stored),
    landed: stored.receivedUnits,
    owed: stored.balance,
    expected: stored.outstandingUnits,
  }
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
export async function createPurchase(input = {}) {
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
  const placing = input.place !== 'draft'

  // From here the order is the workspace's to settle: the PO is drawn from next_po(), the
  // money is recomputed from the lines inside the transaction, and a deposit is filed as a
  // payment event rather than written onto the document.
  if (isLive()) return raisePurchaseOnDb(input, lines, placing)

  return write(() => {
    const money = poTotals({
      lines,
      freight: input.freight,
      discount: input.discount,
      taxRate: input.taxRate,
    })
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
export async function placePurchase(id) {
  requireBusiness()
  const row = requirePurchase(id)
  if (row.status !== 'draft')
    throw new PurchaseValidationError(
      { status: `${row.po} is already ${row.statusLabel.toLowerCase()}, only a draft can be placed` },
      'Nothing changed',
    )
  if ((row.lines ?? []).length === 0)
    throw new PurchaseValidationError({ lines: 'Add at least one product before placing the order' })

  // The door re-dates the order to the day it actually goes out and lifts a promise that
  // has already been overtaken, which is the one place a date the buyer did not type is
  // written — and it can only be reached by an order whose own date is moving.
  if (isLive()) return placePurchaseOnDb(row)

  return write(() => {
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
 * Corrects an order before anything lands. A draft is re-lined freely; a placed order may
 * only have its logistics fixed, because its lines are the deal the supplier was given.
 * Money already paid is kept either way: the deposit was a real event, so the edit refuses
 * rather than quietly reinterpreting it against a new total.
 */
export async function updatePurchase(id, input = {}) {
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

  // Write-through: the whole form is resent, because a placed order has to show the door
  // that its supplier, its terms and its lines are the ones it already has. The dialog
  // keeps those fields on screen for exactly that reason.
  if (isLive()) return editPurchaseOnDb(row, input, lines)

  return write(() => {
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
export async function receivePurchase(id, input = {}) {
  requireBusiness()
  const row = requirePurchase(id)
  const errors = validateReceipt(row, input)
  if (Object.keys(errors).length > 0)
    throw new PurchaseValidationError(errors, 'Nothing was booked into stock')

  const { plan, total } = receiptPlan(row, input)

  // Against the table the delivery is one call: the door holds the row lock, posts each
  // movement, moves the line balances and appends the receipt event in the same
  // transaction, so two clerks reading the same remainder cannot both be told it landed.
  // It is also today's delivery — post_stock_movement() takes no timestamp, so the ledger
  // entry is dated when it is written and the dialog says so instead of offering a date.
  if (isLive()) return receivePurchaseOnDb(row, plan, input)

  const grn = String(input.grn ?? '').trim() || nextGrn(row)
  const when = parseDate(input.receivedAt) ?? new Date()
  const me = String(input.user ?? '').trim() || getCurrentUser()?.name || 'Unknown user'

  return write(() => {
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
export async function recordPayment(id, { amount, method, note, reference } = {}) {
  requireBusiness()
  const row = requirePurchase(id)
  const errors = validatePayment({ amount, method, reference }, row)
  if (Object.keys(errors).length > 0)
    throw new PurchaseValidationError(errors, 'The payment was not recorded')

  // The door re-checks the balance under the row lock, so two payments typed against the
  // same remaining figure cannot both land — the second is refused by what the first wrote.
  if (isLive()) return payPurchaseOnDb(row, { amount, method, note, reference })

  return write(() => {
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
export async function cancelPurchase(id, { reason } = {}) {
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

  // The door writes two columns and nothing else: what landed stays on the shelf and in
  // the ledger, and the debt for it stands until it is paid.
  if (isLive()) return cancelPurchaseOnDb(row, note)

  return write(() => {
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
  // The picker names suppliers the order lines are validated against, and an order
  // row read off the table can only cite a name the workspace's directory holds.
  await primeSuppliers()
  await ensurePurchases()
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
    // A preview of the number the register would hand out, so the form can show one
    // before saving. Against the table there is no honest guess to make: next_po() draws
    // from a sequence the workspace owns, and a rolled-back order burns a number, so the
    // highest PO on screen is not necessarily the next one out. The form says so.
    nextPo: isLive() ? null : nextPo(),
    // The convention the Products, Categories and Supplier pages keep: the screen says
    // which register it is measuring, and says so out loud when the read failed.
    source: registerOrigin,
    persistedIn: isSupabaseConfigured ? 'PostgreSQL' : 'this browser',
    syncFailure: registerSyncFailure,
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
