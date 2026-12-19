// ---------------------------------------------------------------------------
// Sales data access — the counter's side of the catalog.
//
// A sale is two facts that have to land together: the money the customer agreed
// to, and the stock that left the shelf. The second half is not this module's
// business to invent — productsService owns the ledger, and its
// postStockMovements() batch is the only code path that moves a quantity. So a
// sale is planned, dispatched and only then filed: if any line of the order will
// not fit on the shelf, the ledger throws before an invoice row exists, and
// neither the money nor the stock changes.
//
// This module owns the invoice rows, their lines, the payment recorded against
// them and the receipt that comes out of it. There is no payment processing here:
// a method and an amount are written down so the books balance, and no gateway is
// ever called (every receipt says so).
//
// Both halves are live. The register comes off `sales` and `sale_items`, with the money and the
// payment state still derived here rather than read from a column, because the table has none:
// `payments` is an array of what the counter recorded and `total` is what it was against.
//
// A live workspace writes through three doors and never touches a table itself.
// record_sale(...) draws the number, takes the stock out through post_stock_movement() line by
// line and files the invoice inside a single transaction, with a lock per product so two tills
// cannot sell the same last unit; record_sale_payment(...) and refund_sale(...) do the two things
// that happen after a sale. The demo path below keeps the same order of operations — plan, move
// the stock, file the row — through productsService's batch, so the two registers differ in
// where the write lands and not in what a sale is made of.
// ---------------------------------------------------------------------------

import { sales as seedSales } from '@/data/mockData'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import {
  ensureCatalog,
  getCatalog,
  postStockMovements,
  registerSaleSource,
  resyncCatalog,
} from '@/services/productsService'
import {
  getBusinessProfile,
  getCurrentBusiness,
  getBusinessId,
  getCurrentUser,
  requireBusiness,
} from '@/services/sessionService'
import { createEmitter } from '@/utils/emitter'
import { DATE_RANGES, parseDate, withinWindow } from '@/utils/date'
import {
  PAYMENT_METHOD_LIST,
  PAYMENT_NOTE,
  PAYMENT_STATUS_LIST,
  SALE_CHANNELS,
  WALK_IN_CUSTOMER,
  balanceOf,
  breakdown,
  changeDue,
  demandBySku,
  describeLines,
  isKnownMethod,
  lineTotal,
  paymentLabel,
  retained,
  roundMoney,
  statusLabel,
  statusOf,
  unitsSold,
} from '@/utils/sales'

const READ_LATENCY_MS = 500
const WRITE_LATENCY_MS = 650

/**
 * Who the register tells about a filed invoice.
 *
 * The stock half of a sale is announced by productsService when it posts the
 * movements; this seam announces the *document*, which is what a "New sale" alert
 * is about. Subscribers are told after the row is filed and a throwing listener is
 * skipped, so a notification can never cost an invoice its record.
 * notificationsService subscribes on load; this module never imports it back.
 */
const saleEvents = createEmitter({ label: 'sale' })

/** Subscribe to invoices as they are filed. Returns the unsubscribe. */
export const onSaleEvent = saleEvents.subscribe

function announceSale(sale) {
  saleEvents.emit({ sale })
}

/** A sale the counter must fix before it can be filed. `fields` keys form inputs. */
export class SaleValidationError extends Error {
  constructor(fields, message = 'Some fields need attention') {
    super(message)
    this.name = 'SaleValidationError'
    this.fields = fields
  }
}

const snapshot = (row) => ({ ...row, lines: (row.lines ?? []).map((line) => ({ ...line })) })

/**
 * The only product fields the counter looks at: what it is, what it costs, and how
 * much is on the shelf. A caller that patches state after a write returns the same
 * shape the picker was loaded with, so the two can never drift apart.
 */
function projectSaleProduct(product) {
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

/**
 * The ledger calls the field on a line `quantity`; the order form calls it `qty`. One
 * vocabulary reaches the screen, so a refusal from either side underlines the same box.
 */
function asLineFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([field, message]) => [
    field.endsWith('.quantity') ? `${field.slice(0, -'.quantity'.length)}.qty` : field,
    message,
  ]))
}

const dayLabel = (date) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit', year: 'numeric' }).format(date)

// ---- Rows ----------------------------------------------------------------

/**
 * One line of an order, priced by the counter. `productId` is what ties the money
 * to the shelf: without it no movement can be posted against the line.
 */
function saleLine(line, product) {
  const qty = Math.trunc(number(line.qty))
  const price = roundMoney(line.price)
  return {
    key: line.key,
    productId: product?.id ?? null,
    sku: product?.sku ?? line.sku,
    name: product?.name ?? line.name,
    category: product?.category ?? '',
    qty,
    price,
    costPrice: roundMoney(product?.costPrice ?? line.costPrice ?? 0),
    lineTotal: roundMoney(qty * price),
  }
}

/**
 * Payment state is recomputed from what has been recorded, never typed in.
 *
 * Four amounts are kept apart, because a till draws a line between them:
 * `tendered` is what the customer handed over, `amountPaid` is what the business
 * kept against the invoice, `change` is the cash that went straight back, and
 * `returned` is money later given back. Only the second counts as collected, so the
 * books can never show more money in than was sold.
 *
 * `carriedTendered`/`carriedRetained` are the baseline an invoice arrives with. The
 * seeded history predates this module, so it has a figure but no receipt to show for
 * it; treating that figure as the starting balance rather than as a payment keeps
 * collecting on an old invoice from pretending the earlier money never arrived. An
 * invoice filed here carries zeros, and everything is then receipts.
 */
function settle(row) {
  const entries = row.payments ?? []
  const carriedRetained = roundMoney(row.carriedRetained)
  const carriedTendered = roundMoney(row.carriedTendered ?? row.carriedRetained)
  const received = roundMoney(entries.reduce((sum, entry) => sum + number(entry.amount), 0))
  const handedOver = roundMoney(entries.reduce(
    (sum, entry) => sum + Math.max(number(entry.tendered ?? entry.amount), 0), 0,
  ))
  const tendered = roundMoney(carriedTendered + handedOver)
  const amountPaid = roundMoney(carriedRetained + received)
  const change = changeDue({ method: row.method, total: row.total, tendered })
  return {
    ...row,
    amountPaid,
    tendered,
    // Money that came in and did not stay: neither change nor the invoice.
    returned: roundMoney(Math.max(tendered - amountPaid - change, 0)),
    balance: row.refunded ? 0 : balanceOf({ total: row.total, amountPaid }),
    change,
    status: statusOf({ total: row.total, amountPaid, refunded: row.refunded }),
  }
}

/**
 * Demo records are shaped like the invoices this module writes, plus the gaps
 * they predate. Two things are backfilled rather than invented: `at` (the seed
 * stores a day, not a time, so it lands at the start of that day) and the
 * product ids, resolved through the catalog by SKU.
 *
 * `audited: false` marks a sale whose stock left before the movement ledger
 * existed — there is no ledger row to point at, and the receipt says so instead
 * of implying one. `unreconciled` holds the gap where a seeded invoice total does
 * not match the lines it carries; the figure on the invoice is kept, because
 * history is not ours to rewrite.
 */
function fromSeed(row) {
  const catalog = getCatalog()
  const bySku = new Map(catalog.map((product) => [String(product.sku).toUpperCase(), product]))
  const lines = (row.lines ?? []).map((line) =>
    saleLine({ ...line, key: `seed-${line.sku}` }, bySku.get(String(line.sku).toUpperCase())),
  )
  const money = breakdown({ lines })
  const at = parseDate(row.date) ?? new Date()
  const total = Number.isFinite(row.total) ? roundMoney(row.total) : money.total
  const wasRefunded = row.status === 'refunded'
  // The seed quotes what is still owed, so what was settled is the difference. A
  // refunded seed took the money and gave it back, which is the same shape a refund
  // recorded here takes: nothing retained, nothing owed.
  const settled = Number.isFinite(row.total) ? roundMoney(row.total - (row.balance ?? 0)) : money.total

  return settle({
    id: row.id,
    invoice: row.invoice,
    businessId: getBusinessId(),
    customer: row.customer || WALK_IN_CUSTOMER,
    contact: '',
    channel: SALE_CHANNELS.includes(row.channel) ? row.channel : 'Counter',
    lines,
    // Counted from the lines rather than taken from the seed's `items`, which mixes
    // two ideas: SO-2308 stores 3 (its line count) against 4 units. A unit count is
    // arithmetic over the lines, so it is derived, exactly as `units` is here.
    units: money.units,
    subtotal: money.subtotal,
    discount: 0,
    taxRate: 0,
    tax: 0,
    total,
    cost: money.cost,
    carriedRetained: wasRefunded ? 0 : settled,
    carriedTendered: settled,
    reference: '',
    note: '',
    at: at.toISOString(),
    date: dayLabel(at),
    // The seeds carry no seller and no payment method. Leaving both blank is the
    // honest answer; the receipt prints 'Not recorded' rather than a guess.
    soldBy: '',
    recordedBy: '',
    method: null,
    payments: [],
    movementRefs: [],
    audited: false,
    refunded: row.status === 'refunded',
    refundedAt: null,
    refundReason: '',
    unreconciled: roundMoney(total - money.total),
  })
}

const newestFirst = (a, b) =>
  new Date(b.at) - new Date(a.at) ||
  (Number(String(b.invoice).replace(/\D/g, '')) || 0) -
    (Number(String(a.invoice).replace(/\D/g, '')) || 0)

let rows = seedSales.map(fromSeed).sort(newestFirst)

let saleSequence = Math.max(0, ...rows.map((row) => row.id ?? 0)) + 1
let lineSequence = 0

/**
 * Sell-through and the dashboard read the orders through productsService, which
 * cannot import this module (this one reads its catalog for stock). Same getter
 * seam the category master uses, so a sale recorded here moves the numbers on the
 * Products page and the dashboard without a cycle.
 */
registerSaleSource(() => rows)

const nextInvoice = () => {
  const highest = rows.reduce(
    (max, row) => Math.max(max, Number(String(row.invoice).replace(/\D/g, '')) || 0),
    0,
  )
  return `SO-${highest + 1}`
}

// ---- Form state ----------------------------------------------------------

/** A draft line. The picker fills sku/name/price; the counter types qty. */
export function newSaleLine(product = null, quantity = '') {
  lineSequence += 1
  return {
    key: `line-${lineSequence}`,
    productId: product?.id ?? null,
    sku: product?.sku ?? '',
    name: product?.name ?? '',
    category: product?.category ?? '',
    qty: quantity,
    price: product?.sellingPrice != null ? String(product.sellingPrice) : '',
    costPrice: product?.costPrice ?? 0,
  }
}

/** What the New Sale dialog starts from: one empty line, cash at the counter. */
export function emptySaleForm() {
  return {
    customer: '',
    contact: '',
    channel: 'Counter',
    method: 'cash',
    tendered: '',
    discount: '',
    taxRate: '0',
    reference: '',
    note: '',
    lines: [newSaleLine()],
  }
}

/**
 * The running money picture, from the same helper the write uses. The dialog and
 * the ledger cannot disagree about a total because neither of them does the maths
 * on its own.
 */
export function previewSale(form) {
  const money = breakdown({
    lines: form?.lines ?? [],
    discount: form?.discount,
    taxRate: form?.taxRate,
  })
  // Nothing typed means the counter took the full amount — the common case.
  const tendered = hasValue(form?.tendered) ? roundMoney(form.tendered) : money.total
  const settled = retained({ total: money.total, tendered })
  const status = statusOf({ total: money.total, amountPaid: settled })
  return {
    ...money,
    tendered,
    amountPaid: settled,
    change: changeDue({ method: form?.method, total: money.total, tendered }),
    balance: balanceOf({ total: money.total, amountPaid: settled }),
    status,
    statusLabel: statusLabel(status),
  }
}

// ---- Validation ----------------------------------------------------------

/**
 * Field rules for the sale form. Returns `{}` when the order can be filed. Line
 * errors are keyed `line-<key>.<field>` so the dialog underlines the exact row the
 * shelf refused, which is also how productsService reports a rejected batch.
 */
export function validateSale(input, { rows: stock = getCatalog() } = {}) {
  const errors = {}
  const lines = (input.lines ?? []).filter((line) => hasValue(line.sku) || hasValue(line.name))
  const byId = new Map(stock.map((product) => [product.id, product]))
  const bySku = new Map(stock.map((product) => [String(product.sku).toUpperCase(), product]))
  const money = breakdown({ lines, discount: input.discount, taxRate: input.taxRate })

  if (lines.length === 0) errors.lines = 'Add at least one product to the sale'

  lines.forEach((line) => {
    const product = byId.get(Number(line.productId)) ?? bySku.get(String(line.sku).toUpperCase())
    if (!product) {
      errors[`${line.key}.sku`] = 'That product is no longer in the catalog'
      return
    }
    if (!hasValue(line.qty) || !whole(Number(line.qty))) {
      errors[`${line.key}.qty`] = 'Enter a whole number of units above zero'
    }
    if (!hasValue(line.price) || number(line.price) < 0) {
      errors[`${line.key}.price`] = 'Enter the price charged for it'
    }
  })

  // Two lines of one SKU are charged together — the shelf only has what it has.
  demandBySku(lines).forEach((demand, sku) => {
    const product = bySku.get(sku)
    if (!product || demand <= product.quantity) return
    lines
      .filter((line) => String(line.sku).toUpperCase() === sku)
      .forEach((line) => {
        errors[`${line.key}.qty`] = `${demand} units of ${product.sku} on this order, only ${product.quantity} on hand`
      })
  })

  if (!SALE_CHANNELS.includes(input.channel)) errors.channel = 'Pick the channel the order came through'
  if (!isKnownMethod(input.method)) errors.method = 'Pick how the money was taken'

  if (number(input.discount) < 0) errors.discount = 'A discount cannot be negative'
  else if (money.subtotal > 0 && number(input.discount) > money.subtotal)
    errors.discount = `That is more than the ${roundMoney(money.subtotal)} the lines add up to`

  const rate = number(input.taxRate)
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) errors.taxRate = 'Tax rate must be between 0 and 100'

  const tendered = hasValue(input.tendered) ? number(input.tendered) : money.total
  if (tendered < 0) errors.tendered = 'Amount handed over cannot be negative'
  else if (tendered > money.total && input.method !== 'cash')
    errors.tendered = `Only ${paymentLabel(input.method)} hands change back, record ${roundMoney(money.total)} or less`

  const reference = String(input.reference ?? '').trim().toUpperCase()
  if (reference && rows.some((row) => String(row.reference).toUpperCase() === reference))
    errors.reference = `${reference} is already on another invoice`

  if (String(input.note ?? '').length > 400) errors.note = 'Keep the note under 400 characters'

  return errors
}

// ---- Persistence ---------------------------------------------------------
//
// The register is read off `sales` and `sale_items` when the workspace answers. The shape a
// row arrives in is the shape the counter's dialog has always previewed, because the table
// stores the same figures the receipt prints: the money as charged, the lines as priced at
// the moment of sale, and the ledger entries the invoice caused.
//
// What the table buys over the demo register is that none of it re-rolls. mockData generates
// its 150 orders from the catalog at import time, so an invoice seen yesterday is not
// guaranteed to exist today, and a SKU renamed between loads silently changes the units on an
// invoice that has already been printed. A row read off the table is the same document with
// the same lines and the same total, because the line carries its own snapshot.
//
// Nothing derived has a column, and nothing with a column is derived again. `status`,
// `balance` and `amountPaid` are arithmetic over `payments` against `total`, so settle() does
// that arithmetic here exactly as it does for a demo row — one implementation, two stores.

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

/**
 * numeric(14,2) arrives as a string over the REST interface, and a register that sums money
 * cannot do it against text.
 */
const moneyNumber = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0)

/**
 * One sale_items row, as a line of an invoice.
 *
 * `unit_cost` is used rather than the catalog's current cost, which is the whole reason the
 * column exists: repricing a SKU must not rewrite the margin on an invoice the customer
 * already holds. `productId` falls back to the catalog when the column is null — a deleted
 * SKU that came back under the same code can be put back on the shelf by a refund, and the
 * ledger needs today's id to do that.
 */
function fromDbSaleLine(item, product) {
  const qty = Math.trunc(Number(item.quantity) || 0)
  const price = roundMoney(item.price)
  return {
    key: `db-${item.id}`,
    productId: item.product_id == null ? product?.id ?? null : Number(item.product_id),
    sku: item.sku,
    name: item.product_name,
    category: item.category ?? '',
    qty,
    price,
    costPrice: roundMoney(item.unit_cost),
    lineTotal: roundMoney(qty * price),
  }
}

/**
 * A sales row and its lines, in the shape the register reads.
 *
 * Three figures the demo history carries are measured here instead:
 *
 *   `writtenOff` — what an invoice still owed when its goods came back, which is the total
 *   less the money that actually arrived before the refund entry;
 *   `units` — counted from the lines, since the table stores no unit column;
 *   `unreconciled` — the gap between the stated total and what the lines add up to.
 *
 * `carriedRetained` and `carriedTendered` are both zero, because the table states its own
 * payments. The seeded history needs those baselines precisely because it has a figure and no
 * receipt to show for it; an invoice filed through record_sale() writes the receipt with the
 * row, so there is nothing to carry.
 */
function fromDbSale(row, items) {
  const catalog = getCatalog()
  const byId = new Map(catalog.map((product) => [product.id, product]))
  const bySku = new Map(catalog.map((product) => [String(product.sku).toUpperCase(), product]))
  const lines = (items ?? [])
    .slice()
    .sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0))
    .map((item) =>
      fromDbSaleLine(
        item,
        byId.get(Number(item.product_id)) ?? bySku.get(String(item.sku).toUpperCase()),
      ),
    )

  const payments = Array.isArray(row.payments) ? row.payments : []
  const soldAt = parseDate(row.sold_at)
  const total = moneyNumber(row.total)
  const money = breakdown({ lines, discount: row.discount, taxRate: row.tax_rate })
  const collected = roundMoney(
    payments
      .filter((entry) => number(entry.amount) > 0)
      .reduce((sum, entry) => sum + number(entry.amount), 0),
  )

  return settle({
    id: Number(row.id),
    invoice: row.invoice,
    businessId: row.business_id,
    customer: row.customer,
    contact: row.contact ?? '',
    // The column constrains the three names, but a row written before the check existed
    // would still print something the filters have no bucket for.
    channel: SALE_CHANNELS.includes(row.channel) ? row.channel : 'Counter',
    lines,
    units: money.units,
    subtotal: moneyNumber(row.subtotal),
    discount: moneyNumber(row.discount),
    taxRate: moneyNumber(row.tax_rate),
    tax: moneyNumber(row.tax),
    total,
    cost: moneyNumber(row.cost),
    carriedRetained: 0,
    carriedTendered: 0,
    reference: row.reference ?? '',
    note: row.note ?? '',
    at: soldAt ? soldAt.toISOString() : new Date().toISOString(),
    date: soldAt ? dayLabel(soldAt) : '—',
    soldBy: row.sold_by ?? '',
    recordedBy: row.recorded_by ?? '',
    // The tender at the counter is the first entry: it is the one change comes back against,
    // and money collected later on an on-account invoice does not rewrite it.
    method: payments[0]?.method ?? null,
    payments: payments.map((entry) => ({
      ...entry,
      amount: moneyNumber(entry.amount),
      tendered: entry.tendered == null ? moneyNumber(entry.amount) : moneyNumber(entry.tendered),
    })),
    movementRefs: row.movement_refs ?? [],
    // record_sale() takes the stock out and files the invoice in one transaction, so every
    // unit on a table row has a ledger entry behind it to name. A seeded invoice cannot say
    // that, which is why the receipt distinguishes the two.
    audited: true,
    refunded: row.refunded_at != null,
    refundedAt: row.refunded_at ?? null,
    refundReason: row.refund_reason ?? '',
    writtenOff: row.refunded_at ? roundMoney(Math.max(total - collected, 0)) : 0,
    unreconciled: roundMoney(total - money.total),
  })
}

async function loadFromDb(businessId) {
  // One request, not two: sale_items has no business_id of its own by design, so its policy
  // decides who may read a line by asking which invoice it belongs to. Embedding keeps that
  // answer the database's rather than a filter assembled here.
  const { data, error } = await supabase
    .from('sales')
    .select('*, sale_items(*)')
    .eq('business_id', businessId)
    .order('sold_at', { ascending: false })
  if (error) return { message: error.message }

  const loaded = (data ?? []).map((row) => fromDbSale(row, row.sale_items))
  return {
    rows: loaded.sort(newestFirst),
    warning:
      loaded.length === PAGE_CEILING
        ? `The sales register hit the ${PAGE_CEILING}-invoice read ceiling, so what the page shows is partial.`
        : null,
  }
}

/**
 * Points the module at this workspace's invoices, once per business — memoised on the
 * business id and on an in-flight promise, the same shape as ensurePurchases(), because the
 * sales, reports, dashboard and notification reads all want the same register.
 *
 * A workspace with no invoices is shown as empty rather than falling back to the seed. An
 * over-restrictive policy returns zero rows with no error, which is the same shape as a
 * business that has not sold anything yet, and the two are worth telling apart: the page
 * says which register it measured, and the count of orders is the tell.
 */
export function ensureSales() {
  if (!isSupabaseConfigured || !supabase) return Promise.resolve(false)
  const id = getBusinessId()
  if (!id) return Promise.resolve(false)
  if (registerLoadedFor === id) return Promise.resolve(true)
  if (registerLoading) return registerLoading

  registerLoading = loadFromDb(id)
    .then((result) => {
      if (!result) {
        registerSyncFailure = 'The sales register could not be read.'
        return false
      }
      if (result.message) {
        registerSyncFailure = result.message
        return false
      }
      rows = result.rows
      // The counter has to clear the highest id the table handed out, or the next local row
      // is created with an id something already has.
      saleSequence = Math.max(0, ...rows.map((row) => row.id ?? 0)) + 1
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
export function resyncSales() {
  registerLoadedFor = null
  registerLoading = null
  return ensureSales()
}

// ---- Writes: PostgreSQL --------------------------------------------------
//
// Three doors, and no INSERT or UPDATE on sales, sale_items or stock_movements anywhere in
// this browser. Each door takes the invoice lock, works the money out from the lines and the
// products table inside the transaction, and returns the row it wrote — so what lands in `rows`
// is the table's answer rather than this module's prediction of it. The price the customer was
// quoted travels from the counter, because that is the figure they were told; the cost side
// deliberately does not, so a margin is always measured against what the workspace was paying at
// the moment the goods actually left.
//
// A plpgsql function cannot answer an embedded select, so the lines are read back from
// sale_items. The ledger entries are not: the invoice row carries their references, which is
// all a receipt and a toast need, and querying the movements table for them would be asking a
// second question the row has already answered.

function dbProblem(error, subject) {
  return new Error(`${subject} was refused by the workspace: ${error.message}`)
}

/**
 * One line of the counter's form, as record_sale() takes it.
 *
 * No `unit_cost`, even though the door accepts one: it adds a supplied cost into the invoice's
 * cost total but stamps the *line* with the product's own cost_price, so a line that sent a cost
 * would leave the two halves of the row disagreeing about what the goods were worth. Sent empty,
 * both read the table, and the margin on a report is the workspace's figure rather than a
 * snapshot of whatever catalog this browser happened to have loaded when the dialog opened.
 */
const toDbSaleLine = (line) => ({
  product_id: line.productId ?? null,
  sku: String(line.sku ?? '').trim() || null,
  qty: Math.trunc(number(line.qty)),
  price: roundMoney(line.price),
})

/** The lines of one invoice, in the shape the register reads them. */
async function loadSaleItems(saleId) {
  const { data, error } = await supabase
    .from('sale_items')
    .select('*')
    .eq('sale_id', saleId)
    .order('position')
  if (error) throw dbProblem(error, 'The lines of the invoice just written')
  return data ?? []
}

/**
 * Files an invoice the workspace just wrote back into the register.
 *
 * The table owns the identities now, so the local counter only has to stay clear of the ids it
 * handed out rather than predict them. Payment ids need no such care: both doors number an entry
 * `jsonb_array_length + 1` inside that invoice's own array, which is what the demo path does too,
 * so there is no second sequence to keep in step.
 */
async function fileLiveSale(raw) {
  const stored = fromDbSale(raw, await loadSaleItems(raw.id))
  rows = rows.some((item) => item.id === stored.id)
    ? rows.map((item) => (item.id === stored.id ? stored : item))
    : [stored, ...rows]
  rows.sort(newestFirst)
  saleSequence = Math.max(saleSequence, stored.id + 1)
  return stored
}

/** The catalog rows an invoice touches, in the shape the product picker holds. */
function shelfFor(lines = []) {
  const skus = new Set(lines.map((line) => String(line.sku).toUpperCase()))
  return getCatalog()
    .filter((product) => skus.has(String(product.sku).toUpperCase()))
    .map(projectSaleProduct)
}

/**
 * A door's refusal, in the shape the dialogs already read.
 *
 * The doors raise in words a clerk can act on — "SO-3004 owes 620.00, not 700.00." — and
 * PostgREST hands that text back. It is filed against the field the clerk has to change: the
 * lines block for a sale, the amount for a collection, the reason for a refund, each of which
 * the dialog already renders. A raw constraint violation reads worse and is still passed through
 * unchanged: paraphrasing it would be guessing at what the table meant.
 */
function liveRefusal(error, field, fallback) {
  const message = String(error?.message ?? '').trim() || fallback
  return new SaleValidationError({ [field]: message }, message)
}

/**
 * One door, called.
 *
 * A door that refuses answers with a message, and a door that is denied to us answers with
 * nothing at all — PostgREST can hand back a null payload with no error, and a missing
 * `returning` clause looks the same from here. Both are a refusal, and `fileLiveSale()` reading
 * `row.id` off nothing would surface as a TypeError, which the page would report as a crash
 * rather than as the door saying no. So the payload is checked in the one place all three calls
 * pass through.
 */
async function callDoor(name, params, { field, fallback }) {
  const { data, error } = await supabase.rpc(name, params)
  if (error || !data) throw liveRefusal(error, field, fallback)
  return data
}

async function fileSaleOnDb(input, lines, tendered) {
  const data = await callDoor(
    'record_sale',
    {
      p_customer: String(input.customer ?? '').trim() || WALK_IN_CUSTOMER,
      p_lines: lines.map(toDbSaleLine),
      p_channel: input.channel,
      p_contact: String(input.contact ?? '').trim(),
      p_discount: roundMoney(number(input.discount)),
      p_tax_rate: number(input.taxRate),
      p_tendered: tendered,
      p_method: input.method,
      p_reference: String(input.reference ?? '').trim().toUpperCase(),
      p_note: String(input.note ?? '').trim(),
    },
    { field: 'lines', fallback: 'The workspace refused this sale.' },
  )

  // The shelf moved inside the table, so the local copy of it is thrown away and read again.
  // Patching the quantities by hand is exactly how a browser ends up selling stock the ledger
  // does not have.
  await resyncCatalog()

  const stored = await fileLiveSale(data)
  const created = snapshot(stored)
  announceSale(created)
  return {
    sale: created,
    movements: (stored.movementRefs ?? []).map((ref) => ({ ref })),
    products: shelfFor(stored.lines),
    // next_invoice() draws from a sequence the workspace owns and a refused sale can still burn
    // a number, so the form is told the next one is drawn there rather than being promised a
    // figure this browser guessed at.
    nextInvoice: null,
  }
}

async function bookPaymentOnDb(row, { amount, method, note } = {}) {
  const data = await callDoor(
    'record_sale_payment',
    {
      p_sale_id: row.id,
      p_amount: roundMoney(number(amount)),
      p_method: method,
      p_note: String(note ?? '').trim(),
    },
    { field: 'amount', fallback: `${row.invoice}: the payment was not recorded.` },
  )
  return snapshot(await fileLiveSale(data))
}

/**
 * What a refund put back on the shelf, counted by the door's own rule.
 *
 * refund_sale() posts one movement per line whose product still resolves — by the stored id, and
 * by the sku only when the row carries no id at all — and skips the rest. `fromDbSaleLine` already
 * encodes that rule in the line it hands back: its `productId` is the stored one when the row had
 * one, and today's catalog id only when the row had none and its sku is carried again. Testing
 * that field against the catalog therefore asks the same question the door asked, of the same two
 * inputs, and the number reported is what the ledger was told rather than a tally this module
 * invented for itself.
 */
function restockFrom(row, restock) {
  const lines = row.lines ?? []
  if (!restock) return { restocked: 0, skipped: lines.length }
  const byId = new Map(getCatalog().map((product) => [product.id, product]))
  const bySku = new Map(getCatalog().map((product) => [String(product.sku).toUpperCase(), product]))
  const restorable = lines.filter((line) =>
    line.productId != null
      ? byId.has(Number(line.productId))
      : bySku.has(String(line.sku).toUpperCase()),
  )
  return { restocked: unitsSold(restorable), skipped: lines.length - restorable.length }
}

async function refundSaleOnDb(row, reason, restock) {
  // The count the invoice carried before the reversal, so the toast can say how many entries
  // this refund posted rather than counting the sale's own movements a second time.
  const before = (row.movementRefs ?? []).length
  const data = await callDoor(
    'refund_sale',
    { p_sale_id: row.id, p_reason: reason, p_restock: restock },
    { field: 'reason', fallback: `${row.invoice} was not refunded.` },
  )

  // The units came back inside the table's transaction, so the shelf is read again.
  await resyncCatalog()

  const stored = await fileLiveSale(data)
  const { restocked, skipped } = restockFrom(stored, restock)
  return {
    sale: snapshot(stored),
    movements: (stored.movementRefs ?? []).slice(before).map((ref) => ({ ref })),
    products: shelfFor(stored.lines),
    restocked,
    skipped,
    // What went back to the customer is the refund entry's own size, which settle() measures
    // against the money that had arrived; what was owed and never collected cannot be refunded,
    // so fromDbSale writes it off against the positive entries only. Both figures come off the
    // row the door returned.
    returned: stored.returned,
    writtenOff: stored.writtenOff,
  }
}

// ---- Writes --------------------------------------------------------------

/**
 * Records a sale: the money, the stock leaving the shelf and the movement rows
 * that tie them, as one unit.
 *
 * The order of operations is the guarantee on both registers. A live workspace calls
 * record_sale(), which locks each product, refuses the invoice whole if a line will not fit on
 * the shelf, and files sales, sale_items and stock_movements in one transaction — so an oversell
 * costs nothing but a gap in the sequence. The demo path holds the same line with the two
 * half-steps a browser has: `postStockMovements` plans every line against the running balance
 * and throws before it writes a single quantity, so when it fails there is no invoice to unwind,
 * and the row is appended only after the stock has actually moved. Nothing between the two can
 * fail.
 *
 * The validation that runs ahead of both is the convenience rather than the check: it turns a
 * stale on-hand figure into a highlighted box instead of a round trip. The door's own count under
 * the row lock is the authoritative one.
 */
export async function createSale(input) {
  requireBusiness()
  const errors = validateSale(input)
  if (Object.keys(errors).length > 0) throw new SaleValidationError(errors)

  const stock = getCatalog()
  const byId = new Map(stock.map((product) => [product.id, product]))
  const bySku = new Map(stock.map((product) => [String(product.sku).toUpperCase(), product]))
  const lines = (input.lines ?? [])
    .filter((line) => hasValue(line.sku))
    .map((line) =>
      saleLine(line, byId.get(Number(line.productId)) ?? bySku.get(String(line.sku).toUpperCase())),
    )

  const money = breakdown({ lines, discount: input.discount, taxRate: input.taxRate })
  // What the customer handed over and what the till keeps are different figures: an
  // over-tender in cash comes back as change and never lands as collected money.
  const tendered = hasValue(input.tendered) ? roundMoney(input.tendered) : money.total

  // From here the invoice is the workspace's to settle: the number is drawn by next_invoice(),
  // the money is recomputed from the lines inside the transaction, and the shelf moves under a
  // lock so a second till cannot sell the same last unit.
  if (isLive()) return fileSaleOnDb(input, lines, tendered)

  return write(() => {
    const invoice = nextInvoice()
    const customer = String(input.customer ?? '').trim() || WALK_IN_CUSTOMER
    const me = getCurrentUser()?.name ?? 'Unknown user'
    const settled = retained({ total: money.total, tendered })

    // 1. Stock out, as one batch. If a line will not fit on the shelf, productsService
    //    throws before it touches a quantity, so there is no invoice to unwind and no
    //    half-dispatched order. The refusal is re-stated in this module's field names
    //    so the form sees one kind of error from one kind of mistake.
    let dispatched
    try {
      dispatched = postStockMovements(
        lines.map((line) => ({
          key: line.key,
          type: 'out',
          productId: line.productId,
          quantity: line.qty,
          reason: `Sold on ${invoice} · ${customer} (${money.units} units)`,
          user: String(input.user ?? '').trim() || me,
        })),
      )
    } catch (failure) {
      if (failure?.fields) throw new SaleValidationError(asLineFields(failure.fields), failure.message)
      throw failure
    }

    // 2. The invoice, carrying the references it consumed.
    const at = new Date()
    const method = input.method
    const row = settle({
      id: saleSequence++,
      invoice,
      businessId: getBusinessId(),
      customer,
      contact: String(input.contact ?? '').trim(),
      channel: input.channel,
      lines,
      units: money.units,
      subtotal: money.subtotal,
      discount: money.discount,
      taxRate: money.taxRate,
      tax: money.tax,
      total: money.total,
      cost: money.cost,
      carriedRetained: 0,
      // The receipt below is the record of the tender, except when nothing was kept
      // against the invoice — then the money still has to be accounted for as change.
      carriedTendered: settled > 0 ? 0 : tendered,
      reference: String(input.reference ?? '').trim().toUpperCase(),
      note: String(input.note ?? '').trim(),
      method,
      at: at.toISOString(),
      date: dayLabel(at),
      soldBy: String(input.user ?? '').trim() || me,
      recordedBy: me,
      payments:
        settled > 0
          ? [{ id: 1, amount: settled, tendered, method, at: at.toISOString(), user: me, note: 'At the counter' }]
          : [],
      movementRefs: dispatched.map((entry) => entry.movement.ref),
      stock: dispatched.map((entry) => ({
        sku: entry.movement.sku,
        ref: entry.movement.ref,
        previousQuantity: entry.movement.previousQuantity,
        newQuantity: entry.movement.newQuantity,
      })),
      audited: true,
      refunded: false,
      refundedAt: null,
      refundReason: '',
      unreconciled: 0,
    })

    rows = [row, ...rows]
    const result = {
      sale: snapshot(row),
      movements: dispatched.map((entry) => entry.movement),
      // The shelf figures the lines just moved, in the shape the picker holds.
      products: dispatched.map((entry) => projectSaleProduct(entry.product)),
      nextInvoice: nextInvoice(),
    }
    announceSale(result.sale)
    return result
  })
}

/** The row behind an id, or null. Read-only by design — see `refundSale`. */
export function findSale(id) {
  return rows.find((row) => row.id === Number(id)) ?? null
}

function requireSale(id) {
  const row = findSale(id)
  if (!row) throw new Error('That invoice is no longer in the register')
  return row
}

const replace = (row) => {
  rows = rows.map((item) => (item.id === row.id ? row : item))
  return row
}

/**
 * Books money against an invoice. No payment is taken and no stock moves — the
 * order already left the shelf when it was sold — so this only records what the
 * counter says arrived, and the status falls out of the arithmetic.
 */
export async function recordPayment(id, { amount, method, note } = {}) {
  requireBusiness()
  const row = requireSale(id)
  if (row.refunded)
    throw new SaleValidationError({
      amount: `${row.invoice} was refunded, so there is nothing left to collect on it.`,
    })
  const paid = roundMoney(number(amount))
  if (!hasValue(amount) || paid <= 0)
    throw new SaleValidationError({ amount: 'Enter the amount that arrived' })
  if (paid > row.balance + 0.005)
    throw new SaleValidationError({
      amount: `${row.invoice} owes ${row.balance}, not ${paid}`,
    })
  const how = method ?? row.method
  if (!isKnownMethod(how))
    throw new SaleValidationError({ method: 'Pick how the money arrived' })

  // Against the table the balance is the workspace's rather than this copy's, so the door counts
  // the recorded money again under the row lock and refuses with the figure *it* owes. That is
  // what makes two clerks collecting one remainder a single success instead of two beliefs.
  if (isLive()) return bookPaymentOnDb(row, { amount: paid, method: how, note })

  return write(() => {
    const next = settle({
      ...row,
      method: how,
      payments: [
        ...(row.payments ?? []),
        {
          id: (row.payments?.length ?? 0) + 1,
          amount: paid,
          tendered: paid,
          method: how,
          at: new Date().toISOString(),
          user: getCurrentUser()?.name ?? 'Unknown user',
          note: String(note ?? '').trim() || 'Payment recorded',
        },
      ],
    })
    return snapshot(replace(next))
  })
}

/**
 * Cancels an invoice the honest way: the money is marked returned and the units go
 * back on the shelf through the ledger, as new 'Returned Stock' entries. The sale
 * row and its original movements are left exactly as they were posted — an audit
 * trail that can be edited is not one.
 */
export async function refundSale(id, { reason, restock = true } = {}) {
  requireBusiness()
  const row = requireSale(id)
  if (row.refunded) throw new Error(`${row.invoice} has already been refunded`)
  const note = String(reason ?? '').trim()
  if (!note)
    throw new SaleValidationError({ reason: 'A refund needs a reason for the audit trail' })

  // The door decides what comes back. It re-reads the invoice under a lock, posts a return for
  // every line whose product the workspace still carries, and marks the money returned in the
  // same transaction — so a refund that could not restock one line left nothing restocked.
  if (isLive()) return refundSaleOnDb(row, note, restock)

  return write(() => {
    const stock = getCatalog()
    const byId = new Map(stock.map((product) => [product.id, product]))
    const bySku = new Map(stock.map((product) => [String(product.sku).toUpperCase(), product]))
    // Only lines whose product is still on the catalog can be put back; a deleted
    // SKU has nothing to return to, and that is said out loud rather than faked.
    const restorable = (row.lines ?? []).filter((line) =>
      byId.get(Number(line.productId)) ?? bySku.get(String(line.sku).toUpperCase()),
    )
    const skipped = (row.lines ?? []).length - restorable.length

    let dispatched = []
    if (restock && restorable.length > 0) {
      try {
        dispatched = postStockMovements(
          restorable.map((line) => ({
            key: line.key,
            type: 'return',
            productId:
              byId.get(Number(line.productId))?.id ??
              bySku.get(String(line.sku).toUpperCase())?.id,
            quantity: line.qty,
            reason: `Returned to stock on refund of ${row.invoice}: ${note}`,
          })),
        )
      } catch (failure) {
        // The refund is refused whole: no money is marked returned if a line cannot
        // be put back, so the invoice and the shelf still agree.
        if (failure?.fields) throw new SaleValidationError(asLineFields(failure.fields), failure.message)
        throw failure
      }
    }

    // What was collected goes back to the customer. What was owed but never arrived
    // cannot be refunded, so it is written off and the receipt says so — a partial
    // invoice is not quietly promoted to a paid one.
    const returnedNow = row.amountPaid
    const writtenOff = row.balance

    const next = settle({
      ...row,
      refunded: true,
      refundedAt: new Date().toISOString(),
      refundReason: note,
      writtenOff,
      payments: [
        ...(row.payments ?? []),
        ...(returnedNow > 0
          ? [
              {
                id: (row.payments?.length ?? 0) + 1,
                amount: -returnedNow,
                method: row.method,
                at: new Date().toISOString(),
                user: getCurrentUser()?.name ?? 'Unknown user',
                note: `Refund issued: ${note}`,
              },
            ]
          : []),
      ],
      movementRefs: [...(row.movementRefs ?? []), ...dispatched.map((entry) => entry.movement.ref)],
    })

    return {
      sale: snapshot(replace(next)),
      movements: dispatched.map((entry) => entry.movement),
      products: dispatched.map((entry) => projectSaleProduct(entry.product)),
      restocked: unitsSold(restorable),
      returned: returnedNow,
      writtenOff,
      skipped,
    }
  })
}

// ---- Reads ---------------------------------------------------------------

/** The live register, newest first. Everything else about sales reads through here. */
export function getSales() {
  return rows.map(snapshot)
}

export function getSale(id) {
  const row = findSale(id)
  return row ? snapshot(row) : null
}

/** Every invoice a SKU appears on — the "who buys this?" question. */
export function getSalesForProduct(sku) {
  const needle = String(sku).toUpperCase()
  return rows.filter((row) => (row.lines ?? []).some((line) => String(line.sku).toUpperCase() === needle))
}

/** Rows inside a window, so a page can scope its cards without re-deriving maths. */
export function salesWithin(window, now = new Date()) {
  return rows.filter((row) => withinWindow(row.at, { ...window, now }))
}

/**
 * The register plus everything the page derives around it: filter facets, the live catalog
 * the product picker sells from, and the session that signs the invoice.
 */
export async function fetchSales() {
  // Sales are priced against the shelf, so the catalog has to be the table's
  // before these rows are read or the page quotes demo stock figures.
  await ensureCatalog()
  // Then the invoices themselves. A workspace that answers gets its own register, empty or
  // not; one that refuses is reported by fetch below rather than left showing the seed.
  await ensureSales()
  const catalog = getCatalog()
  return read({
    rows: rows.map(snapshot),
    // The picker needs live figures: a sale can only sell what is on the shelf.
    products: catalog.map(projectSaleProduct).sort((a, b) => a.name.localeCompare(b.name)),
    facets: {
      customers: [...new Set(rows.map((row) => row.customer))].sort(),
      channels: SALE_CHANNELS,
      methods: PAYMENT_METHOD_LIST,
      statuses: PAYMENT_STATUS_LIST,
    },
    ranges: DATE_RANGES,
    me: getCurrentUser()?.name ?? '',
    business: getCurrentBusiness()?.name ?? null,
    // The next number the register would hand out, so the form can show it. Against the table
    // there is no honest guess: next_invoice() draws from a sequence the workspace owns, and a
    // rolled-back sale burns a number, so the highest invoice on screen is not necessarily the
    // next one out. The form says so.
    nextInvoice: isLive() ? null : nextInvoice(),
    // The convention the Products, Categories, Suppliers and Purchase pages keep: the screen
    // says which register it is measuring, and says so out loud when the read failed.
    source: registerOrigin,
    persistedIn: isSupabaseConfigured ? 'PostgreSQL' : 'this browser',
    syncFailure: registerSyncFailure,
  })
}

export { DATE_RANGES, PAYMENT_NOTE, paymentLabel, statusLabel, lineTotal }

// ---- Derived figures -----------------------------------------------------

/**
 * Totals for the page. Everything is summed from the rows handed in, so the cards
 * and the table cannot disagree, and nothing is compared against an invented
 * previous period — the caption quotes a count that exists in the rows.
 */
export function summarizeSales(list = rows, now = new Date()) {
  const live = list.filter((row) => !row.refunded)
  const revenue = roundMoney(live.reduce((sum, row) => sum + number(row.total), 0))
  const collected = roundMoney(live.reduce((sum, row) => sum + number(row.amountPaid), 0))
  const outstanding = roundMoney(live.reduce((sum, row) => sum + number(row.balance), 0))
  const cost = roundMoney(live.reduce((sum, row) => sum + number(row.cost), 0))

  const byStatus = PAYMENT_STATUS_LIST.reduce((acc, status) => {
    const mine = list.filter((row) => row.status === status.value)
    acc[status.value] = {
      count: mine.length,
      value: roundMoney(mine.reduce((sum, row) => sum + number(row.total), 0)),
    }
    return acc
  }, {})

  const byMethod = PAYMENT_METHOD_LIST.reduce((acc, method) => {
    const mine = list.filter((row) => row.method === method.value)
    acc[method.value] = {
      count: mine.length,
      value: roundMoney(mine.reduce((sum, row) => sum + number(row.amountPaid), 0)),
    }
    return acc
  }, {})

  const byChannel = SALE_CHANNELS.reduce((acc, channel) => {
    const mine = live.filter((row) => row.channel === channel)
    acc[channel] = { count: mine.length, value: roundMoney(mine.reduce((sum, row) => sum + number(row.total), 0)) }
    return acc
  }, {})

  const tally = new Map()
  live.forEach((row) =>
    (row.lines ?? []).forEach((line) => {
      const entry = tally.get(line.sku) ?? { sku: line.sku, name: line.name, units: 0, value: 0 }
      entry.units += Math.trunc(number(line.qty))
      entry.value = roundMoney(entry.value + lineTotal(line))
      tally.set(line.sku, entry)
    }),
  )

  const stamps = list.map((row) => parseDate(row.at, now)?.getTime()).filter(Boolean)

  return {
    orders: list.length,
    revenue,
    collected,
    outstanding,
    cost,
    margin: roundMoney(revenue - cost),
    units: live.reduce((sum, row) => sum + Math.trunc(number(row.units)), 0),
    skus: new Set(live.flatMap((row) => (row.lines ?? []).map((line) => line.sku))).size,
    customers: new Set(live.map((row) => row.customer)).size,
    average: live.length ? roundMoney(revenue / live.length) : 0,
    largest: live.length
      ? roundMoney(Math.max(...live.map((row) => number(row.total))))
      : 0,
    byStatus,
    byMethod,
    byChannel,
    topProducts: [...tally.values()].sort((a, b) => b.units - a.units).slice(0, 5),
    refunded: list.filter((row) => row.refunded).length,
    unaudited: list.filter((row) => !row.audited).length,
    unreconciled: list.filter((row) => Math.abs(number(row.unreconciled)) > 0.005).length,
    newestAt: stamps.length ? Math.max(...stamps) : null,
    oldestAt: stamps.length ? Math.min(...stamps) : null,
  }
}

/**
 * The printable document, assembled from the row plus who issued it and where. The
 * component renders this; it holds no formatting of its own, so a CSV export or a
 * emailed copy later builds from the same object. A seed invoice carries no seller,
 * and the receipt prints that gap instead of borrowing the current user. The business
 * logo comes off the workspace profile — the same seam that decides the currency — so a
 * logo set on the Settings page prints on the next receipt without this row changing.
 */
export function buildReceipt(row, { business = null } = {}) {
  if (!row) return null
  const money = breakdown({ lines: row.lines, discount: row.discount, taxRate: row.taxRate })
  return {
    invoice: row.invoice,
    issuedAt: row.at,
    date: row.date,
    business,
    logo: getBusinessProfile()?.logo ?? null,
    seller: row.soldBy || '',
    recordedBy: row.recordedBy || '',
    customer: row.customer,
    contact: row.contact,
    channel: row.channel,
    reference: row.reference,
    note: row.note,
    lines: row.lines ?? [],
    units: row.units ?? money.units,
    subtotal: money.subtotal,
    discount: money.discount,
    taxRate: money.taxRate,
    tax: money.tax,
    total: row.total,
    amountPaid: row.amountPaid,
    tendered: row.tendered,
    returned: row.returned ?? 0,
    writtenOff: row.writtenOff ?? 0,
    balance: row.balance,
    change: row.change,
    method: row.method,
    methodLabel: paymentLabel(row.method),
    status: row.status,
    statusLabel: statusLabel(row.status),
    payments: row.payments ?? [],
    movements: row.movementRefs ?? [],
    audited: row.audited,
    unreconciled: row.unreconciled,
    refundedAt: row.refundedAt,
    refundReason: row.refundReason,
    footer: PAYMENT_NOTE,
  }
}

/** What a toast or a summary line says about an order, without re-deriving it. */
export function describeSale(row) {
  if (!row) return 'an order'
  return `${row.invoice} · ${describeLines(row.lines)}`
}
