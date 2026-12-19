// ---------------------------------------------------------------------------
// Supplier master data access — who this business buys from.
//
// One rule shapes the module: a row stores what the buyer RECORDS and nothing the
// register PROVES. mockData's `openOrders`, `totalSpend`, `onTimeRate` and `rating`
// are dropped on load — the same way categoriesService drops the demo
// `products`/`stockValue` columns — because a hand-kept figure starts drifting the
// moment an order is raised elsewhere. Orders held, units awaiting, money owed,
// SKUs supplied and whether a delivery came when it was promised are summed from
// purchasesService's live register on every read, so a supplier card and the
// Purchases page can never disagree.
//
// Suppliers belong to the signed-in business: reads are filtered by businessId and
// a write against a row the session does not own throws. One seed row is filed
// under another business deliberately, so the scoping is demonstrated rather than
// asserted.
//
// The dependency runs one way. purchasesService owns the `registerSupplierSource` and
// `registerSupplierPrimer` seams and never imports this file: `publish()` hands it the
// live rows and `ensureSuppliers` hands it the loader, so an order can name a supplier
// without the register knowing who keeps the directory. The register is a table read now
// too, so this module awaits `ensurePurchases()` before it counts anyone's orders. A
// rename therefore has to travel back through `retitleSupplier`, and deleting one
// is refused while any order still names them.
// ---------------------------------------------------------------------------

import { suppliers as seedSuppliers } from '@/data/mockData'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { ensureCategories, getCategories } from '@/services/categoriesService'
import { ensureCatalog, getCatalog } from '@/services/productsService'
import {
  daysLate,
  ensurePurchases,
  getPurchases,
  getRegisterOrigin,
  isOverdue,
  registerSupplierPrimer,
  registerSupplierSource,
  retitleSupplier,
} from '@/services/purchasesService'
import {
  belongsToCurrentBusiness,
  getBusinessId,
  getCurrentBusiness,
  getCurrentUser,
  requireBusiness,
} from '@/services/sessionService'
import { parseDate, startOfDay } from '@/utils/date'
import { roundMoney } from '@/utils/sales'
import {
  COUNTRY_UNSTATED,
  SUPPLIER_STATUSES,
  SUPPLIER_STATUS_LIST,
  canOrderFrom,
  contactRoutes,
  countryOf,
  deliveryOutcome,
  hasEmail,
  hasPhone,
  missingFields,
  parseCategoryList,
} from '@/utils/suppliers'

const READ_LATENCY_MS = 450
const WRITE_LATENCY_MS = 600

/** Deleting a supplier who has orders is only possible by re-filing them first. */
export const STRATEGY_BLOCK = 'block'
export const STRATEGY_REASSIGN = 'reassign'

const LIMITS = { name: 60, businessName: 80, contact: 60, email: 120, phone: 30, address: 240, notes: 500 }
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The phone shape the column accepts: a leading `+` or an opening bracket, then up
 * to 20 dialling characters. hasPhone() in utils/suppliers.js judges a number by its
 * digits, which is the right test for "is there something to dial" and the wrong one
 * here — a row the form waved through that the table refuses comes back as a
 * database error instead of an underlined field, so the form applies the stricter
 * of the two rules.
 */
const TABLE_PHONE_PATTERN = /^[+()][0-9 () .+-]{5,20}$/

/** A rejected write carries field errors so the form can underline them. */
export class SupplierValidationError extends Error {
  constructor(fields, message = 'Some fields need attention') {
    super(message)
    this.name = 'SupplierValidationError'
    this.fields = fields
  }
}

/**
 * Thrown when a supplier is deleted while the register still names them and no
 * strategy was chosen. Carries the count so the dialog can explain the block.
 */
export class SupplierInUseError extends Error {
  constructor(supplier, orderCount) {
    super(`${supplier} is named by ${orderCount} purchase order${orderCount === 1 ? '' : 's'}`)
    this.name = 'SupplierInUseError'
    this.supplier = supplier
    this.orderCount = orderCount
  }
}

const snapshot = (row) => ({ ...row, categories: [...row.categories] })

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
const nameKey = (value) => String(value ?? '').trim().toLowerCase()
const whole = (value) => Number.isInteger(Number(value))

// ---- Live table ----------------------------------------------------------

/**
 * The stored shape. `location` from the demo file becomes a real `address`, the
 * four hand-kept figures are discarded, and the lifecycle falls back to `pending`
 * rather than to `active` — an unrecognised status means nobody verified this row,
 * which is exactly what pending says.
 */
function normalize(row) {
  const lead = row.leadTimeDays
  return {
    id: row.id,
    name: String(row.name ?? '').trim(),
    businessName: String(row.businessName ?? '').trim(),
    contact: String(row.contact ?? '').trim(),
    email: String(row.email ?? '').trim(),
    phone: String(row.phone ?? '').trim(),
    address: String(row.address ?? row.location ?? '').trim(),
    notes: String(row.notes ?? row.note ?? '').trim(),
    categories: [...(row.categories ?? [])],
    leadTimeDays:
      lead == null || lead === '' || !Number.isFinite(Number(lead))
        ? null
        : Math.max(0, Math.trunc(Number(lead))),
    status: SUPPLIER_STATUSES[row.status]?.value ?? 'pending',
    businessId: row.businessId ?? null,
    createdAt: row.createdAt ?? null,
    updatedAt: row.updatedAt ?? null,
    updatedBy: row.updatedBy ?? '',
  }
}

/** Seed rows belong to the signed-in business, bar the deliberate foreign one. */
const FOREIGN_BUSINESS_ID = 'biz_northwind_demo'

let master = [
  ...seedSuppliers.map((row) => normalize({ ...row, businessId: getBusinessId() })),
  normalize({
    id: 900,
    name: 'Highland Toolware',
    businessName: 'Highland Toolware (Northwind) Ltd',
    contact: 'Ruaridh Duncan',
    email: 'trade@highlandtoolware.example',
    phone: '+44 141 555 0110',
    address: 'Unit 7, Clyde Trade Park, Glasgow, GB',
    categories: ['Industrial Safety'],
    leadTimeDays: 26,
    status: 'active',
    notes: 'Another workspace’s supplier, kept here to prove the tenant filter.',
    businessId: FOREIGN_BUSINESS_ID,
  }),
]

let sequence = Math.max(0, ...master.map((row) => row.id)) + 1

// ---- Scoped reads --------------------------------------------------------

/** Rows the current business owns. The only view any other function uses. */
function ownedRows() {
  return master.filter((row) => belongsToCurrentBusiness(row))
}

function findOwned(id) {
  const row = master.find((item) => item.id === id)
  if (!row) throw new Error('That supplier no longer exists')
  if (!belongsToCurrentBusiness(row)) {
    throw new Error('That supplier belongs to a different business')
  }
  return row
}

const ordersNaming = (name, orders) => {
  const key = nameKey(name)
  return orders.filter((row) => nameKey(row.supplier) === key)
}

// ---- Figures derived from the register -----------------------------------

const sumUnits = (list, pick) => list.reduce((sum, row) => sum + Math.trunc(number(pick(row))), 0)
const sumMoney = (list, pick) => roundMoney(list.reduce((sum, row) => sum + number(pick(row)), 0))
const stamp = (value) => (value ? parseDate(value)?.getTime() ?? null : null)
const newest = (list, field) => {
  const seen = list.map((row) => row[field]).filter(Boolean)
  return seen.length ? seen.sort().at(-1) : null
}

/**
 * Everything the directory quotes about a supplier, measured over their orders.
 *
 * Goods and money are counted over different populations, and both follow the
 * Purchases module's definitions rather than inventing new ones: awaiting units
 * exclude drafts (nothing has been promised) and cancelled orders, while `owed`
 * keeps a cancelled order that took delivery, because stopping the rest of an order
 * does not cancel the debt for the crates already in the building.
 *
 * Performance is deliberately sparse. `onTimeRate` is only a number when the
 * register holds both a promised date and a dated arrival; the demo history has the
 * first and not the second, so those orders raise `landedUndated` instead of being
 * scored. A supplier with no measured delivery reads "No delivery measured yet",
 * which is true, rather than a rating that was typed in.
 */
function measure(row, orders, now = new Date()) {
  const mine = ordersNaming(row.name, orders)
  const live = mine.filter((order) => order.status !== 'cancelled')
  const drafts = live.filter((order) => order.status === 'draft')
  const placed = live.filter((order) => order.status !== 'draft')
  const cancelled = mine.filter((order) => order.status === 'cancelled')
  const awaiting = placed.filter((order) => number(order.outstandingUnits) > 0)
  const landed = placed.filter((order) => number(order.outstandingUnits) <= 0)
  const late = mine.filter((order) => isOverdue(order, now))
  // Money follows the register: a draft is not a bill, and an order whose payments
  // were never recorded is unknown rather than unpaid.
  const billed = mine.filter(
    (order) => order.status !== 'draft' && order.paymentStatus !== 'unrecorded',
  )
  const owedCancelled = billed.filter((order) => order.status === 'cancelled')

  const orderedUnits = sumUnits(placed, (order) => order.units)
  const receivedUnits = sumUnits(placed, (order) => order.receivedUnits)
  const promised = mine.filter((order) => order.expectedAt && order.receivedAt)
  const onTime = promised.filter(
    (order) =>
      startOfDay(parseDate(order.receivedAt, now)).getTime() <=
      startOfDay(parseDate(order.expectedAt, now)).getTime(),
  )
  const arrivals = mine.filter((order) => order.orderedAt && order.receivedAt)
  const leadSpans = arrivals.map(
    (order) =>
      (startOfDay(parseDate(order.receivedAt, now)).getTime() -
        startOfDay(parseDate(order.orderedAt, now)).getTime()) /
      DAY_MS,
  )

  const skuKeys = new Set()
  const provenCategories = new Set()
  mine.forEach((order) =>
    (order.lines ?? []).forEach((line) => {
      const sku = String(line.sku ?? '').trim().toUpperCase()
      if (!sku) return
      skuKeys.add(sku)
      if (line.category) provenCategories.add(line.category)
    }),
  )

  const daysLateMax = late.length ? Math.max(...late.map((order) => daysLate(order, now))) : 0

  return {
    ...snapshot(row),
    // Volume on the register.
    orders: mine.length,
    liveOrders: live.length,
    placedOrders: placed.length,
    drafts: drafts.length,
    cancelledOrders: cancelled.length,
    openOrders: awaiting.length,
    completeOrders: landed.length,
    awaitingUnits: sumUnits(awaiting, (order) => order.outstandingUnits),
    awaitingValue: sumMoney(awaiting, (order) => order.total),
    overdueOrders: late.length,
    overdueUnits: sumUnits(late, (order) => order.outstandingUnits),
    overdueValue: sumMoney(late, (order) => order.total),
    daysLateMax,
    // Money, on the same population the purchase list uses.
    spend: sumMoney(placed, (order) => order.total),
    draftValue: sumMoney(drafts, (order) => order.total),
    cancelledValue: sumMoney(cancelled, (order) => order.total),
    paid: sumMoney(billed, (order) => order.amountPaid),
    owed: sumMoney(billed, (order) => order.balance),
    owedCancelled: sumMoney(owedCancelled, (order) => order.balance),
    moneyUnrecorded: live.filter((order) => order.paymentStatus === 'unrecorded').length,
    // What they supply, proven by an order rather than claimed by a label.
    skus: skuKeys.size,
    provenCategories: [...provenCategories].sort(),
    unstatedCategories: [...provenCategories].filter((name) => !row.categories.includes(name)),
    // Fulfilment and timing.
    orderedUnits,
    receivedUnits,
    fulfilment: orderedUnits > 0 ? Math.min(100, Math.round((receivedUnits / orderedUnits) * 100)) : null,
    onTimeMeasured: promised.length,
    onTimeRate: promised.length ? Math.round((onTime.length / promised.length) * 100) : null,
    leadMeasured: arrivals.length,
    leadDaysAvg: leadSpans.length
      ? Math.round((leadSpans.reduce((sum, span) => sum + span, 0) / leadSpans.length) * 10) / 10
      : null,
    landedUndated: mine.filter(
      (order) => number(order.receivedUnits) > 0 && !order.receivedAt,
    ).length,
    undated: mine.filter((order) => !order.orderedAt).length,
    // Contact and record state.
    routes: contactRoutes(row),
    reachable: contactRoutes(row).length > 0,
    gaps: missingFields(row),
    orderable: canOrderFrom(row),
    deletable: mine.length === 0,
    lastOrderedAt: newest(mine, 'orderedAt'),
    firstOrderedAt: mine.length
      ? mine.map((order) => order.orderedAt).filter(Boolean).sort()[0] ?? null
      : null,
    lastLandedAt: newest(mine, 'receivedAt'),
    topOrder: placed.reduce(
      (best, order) => (best === null || number(order.total) > number(best.total) ? order : best),
      null,
    ),
  }
}

function figuresFor(rows, { orders = getPurchases(), now = new Date() } = {}) {
  return rows.map((row) => measure(row, orders, now))
}

/**
 * Keeps the purchase order picker current: it sees this business's suppliers only,
 * live rather than as a snapshot, so a supplier added here is orderable on the same
 * screen and one deleted here can never be named by a new order.
 */
function publish() {
  registerSupplierSource(() => ownedRows().map(snapshot))
}

publish()
//  The purchase page reads the same master through a getter it is handed here, and it
//  needs it loaded before its order form validates a supplier name — otherwise a
//  supplier created in the table could not be ordered from until someone visited
//  Suppliers first. Same arrangement productsService keeps for the category primer.
registerSupplierPrimer(ensureSuppliers)

// ---- Validation ----------------------------------------------------------

/**
 * Field rules for the supplier form, checked against this business only.
 *
 * Two rules carry more weight than the rest. A record needs at least one working
 * contact route, because a supplier who cannot be reached cannot be sent an order;
 * and stated categories must exist in this business's category master (active or
 * archived — a supplier may well supply a category that is retired for new
 * products), because "who supplies Sports?" is only answerable if the label means
 * the same thing on both pages.
 */
export function validateSupplier(
  input,
  { excludingId = null, rows = ownedRows(), categoryNames = null } = {},
) {
  const errors = {}

  const name = String(input.name ?? '').trim()
  if (!name) errors.name = 'Supplier name is required'
  else if (name.length > LIMITS.name) errors.name = `Keep the name under ${LIMITS.name} characters`
  else if (rows.some((row) => row.id !== excludingId && nameKey(row.name) === nameKey(name)))
    errors.name = `${name} is already one of your suppliers`

  for (const field of ['businessName', 'contact', 'phone']) {
    const value = String(input[field] ?? '').trim()
    if (value.length > LIMITS[field])
      errors[field] = `Keep the ${field === 'businessName' ? 'business name' : field} under ${LIMITS[field]} characters`
  }

  const email = String(input.email ?? '').trim()
  if (email.length > LIMITS.email) errors.email = `Keep the email under ${LIMITS.email} characters`
  else if (hasValue(email) && !hasEmail(email))
    errors.email = 'That does not look like an email address'

  const phone = String(input.phone ?? '').trim()
  if (hasValue(phone) && !hasPhone(phone))
    errors.phone = 'Enter a diallable number, at least 7 digits'
  else if (hasValue(phone) && !TABLE_PHONE_PATTERN.test(phone))
    errors.phone = 'Start with + or a bracketed code, for example +44 141 555 0110'

  if (!hasValue(email) && !hasValue(phone))
    errors.email = 'Give an email or a phone, a supplier with neither cannot be sent an order'

  const address = String(input.address ?? '').trim()
  if (address.length > LIMITS.address)
    errors.address = `Keep the address under ${LIMITS.address} characters`

  const notes = String(input.notes ?? '').trim()
  if (notes.length > LIMITS.notes)
    errors.notes = `Keep the notes under ${LIMITS.notes} characters`

  const stated = parseCategoryList(
    Array.isArray(input.categories) ? input.categories.join(',') : input.categories,
  )
  if (stated.length > 12) errors.categories = 'Twelve categories is plenty'
  else if (Array.isArray(input.categories) && new Set(stated.map(nameKey)).size !== input.categories.filter(hasValue).length)
    errors.categories = 'Categories must be unique'
  else {
    const known = new Set(categoryNames ?? getCategories().map((row) => row.name))
    const unknown = stated.filter((value) => ![...known].some((row) => nameKey(row) === nameKey(value)))
    if (unknown.length)
      errors.categories = `${unknown.join(', ')} ${unknown.length === 1 ? 'is' : 'are'} not in your category master`
  }

  const lead = input.leadTimeDays
  if (hasValue(lead)) {
    const value = Number(lead)
    if (!Number.isFinite(value) || !whole(value) || value < 0)
      errors.leadTimeDays = 'Lead time is a whole number of days, or blank'
    else if (value > 365) errors.leadTimeDays = 'A year is the longest lead time this form takes'
  }

  if (!SUPPLIER_STATUSES[input.status]) errors.status = 'Pick a lifecycle status'

  return errors
}

function toRecord(input) {
  const lead = input.leadTimeDays
  return {
    name: String(input.name ?? '').trim(),
    businessName: String(input.businessName ?? '').trim(),
    contact: String(input.contact ?? '').trim(),
    email: String(input.email ?? '').trim(),
    phone: String(input.phone ?? '').trim(),
    address: String(input.address ?? '').trim(),
    notes: String(input.notes ?? '').trim(),
    categories: parseCategoryList(
      Array.isArray(input.categories) ? input.categories.join(',') : input.categories,
    ),
    leadTimeDays: hasValue(lead) ? Math.max(0, Math.trunc(Number(lead))) : null,
    status: SUPPLIER_STATUSES[input.status]?.value ?? 'pending',
  }
}

// ---- Reads ---------------------------------------------------------------

/** This business's suppliers, with the register's figures attached. */
export function getSuppliers() {
  return figuresFor(ownedRows())
}

export function getSupplier(id) {
  return figuresFor([findOwned(id)])[0]
}

/** One row by name, for pages that only hold the name a purchase order stored. */
export function getSupplierByName(name) {
  const row = ownedRows().find((item) => nameKey(item.name) === nameKey(name))
  return row ? figuresFor([row])[0] : null
}

/** Suppliers a new order may name — the guard the purchase form asks about. */
export function getOrderableSuppliers() {
  return ownedRows().filter((row) => canOrderFrom(row)).map((row) => ({ value: row.name, label: row.name }))
}

/**
 * What deleting a supplier would do, computed before anything is written. The
 * dialog renders this, so the user sees the orders at stake and the alternative
 * (deactivating) before choosing a strategy.
 */
export function planDeletion(id) {
  const row = findOwned(id)
  const figures = figuresFor([row])[0]
  const targets = figuresFor(ownedRows().filter((item) => item.id !== row.id))
    .filter((item) => canOrderFrom(item))
    .sort((a, b) => b.orders - a.orders || a.name.localeCompare(b.name))
    .map((item) => ({
      value: item.name,
      label: `${item.name}${item.orders ? `, ${item.orders} order${item.orders === 1 ? '' : 's'} already` : ', no orders yet'}`,
    }))

  return {
    supplier: snapshot(row),
    figures: {
      orders: figures.orders,
      openOrders: figures.openOrders,
      awaitingUnits: figures.awaitingUnits,
      owed: figures.owed,
      spend: figures.spend,
      skus: figures.skus,
    },
    needsStrategy: figures.orders > 0,
    canReassign: targets.length > 0,
    targets,
    // The safer answer when there is history: keep the row, stop new orders.
    deactivateHint: `${row.name} keeps every order, receipt and payment already filed against them; only new orders stop.`,
  }
}

/** The products a supplier has been ordered for, biggest order count first. */
export function suppliedProducts(id) {
  const row = findOwned(id)
  const catalog = new Map(
    getCatalog().map((product) => [String(product.sku).toUpperCase(), product]),
  )
  const bySku = new Map()

  ordersNaming(row.name, getPurchases()).forEach((order) => {
    (order.lines ?? []).forEach((line) => {
      const key = String(line.sku ?? '').trim().toUpperCase()
      if (!key) return
      const entry =
        bySku.get(key) ??
        {
          sku: line.sku,
          name: line.name,
          category: line.category ?? '',
          productId: line.productId ?? null,
          orders: 0,
          pos: [],
          unitsOrdered: 0,
          unitsReceived: 0,
          lastCost: null,
          lastOrderedAt: null,
          lastPo: '',
          spent: 0,
          cancelled: 0,
        }
      entry.orders += 1
      entry.pos.push({ id: order.id, po: order.po, status: order.status, orderedAt: order.orderedAt })
      entry.unitsOrdered += Math.trunc(number(line.qty))
      entry.unitsReceived += Math.trunc(number(line.received))
      entry.spent = roundMoney(entry.spent + number(line.lineValue))
      if (order.status === 'cancelled') entry.cancelled += 1
      // `getPurchases()` is newest first, so the first sighting is the most recent one.
      if (entry.lastCost == null) {
        entry.lastCost = roundMoney(line.cost)
        entry.lastOrderedAt = order.orderedAt ?? null
        entry.lastPo = order.po
      }
      bySku.set(key, entry)
    })
  })

  return [...bySku.values()]
    .map((entry) => {
      const product = catalog.get(String(entry.sku).toUpperCase()) ?? null
      return {
        ...entry,
        inCatalog: Boolean(product),
        onHand: product?.quantity ?? 0,
        stockStatus: product?.status ?? null,
        currentCost: product?.costPrice ?? null,
        costDrift:
          product && entry.lastCost != null
            ? roundMoney(entry.lastCost - number(product.costPrice))
            : null,
      }
    })
    .sort(
      (a, b) =>
        b.orders - a.orders || b.unitsOrdered - a.unitsOrdered || String(a.name).localeCompare(String(b.name)),
    )
}

/** The supplier's orders, newest first, each with what it says about delivery. */
export function purchaseHistory(id) {
  const row = findOwned(id)
  return ordersNaming(row.name, getPurchases()).map((order) => ({
    ...order,
    delivery: deliveryOutcome(order),
  }))
}

/**
 * The fetch the page runs: rows, the session, honest counters for what is hidden
 * and what no longer lines up, and the filter facets built from the data itself.
 */
export async function fetchSuppliers() {
  // Supplied-product counts and the categories a supplier stocks are read off the
  // catalog and the category master, both of which are now the table's. So is the
  // register now: every order count, spend figure and delivery score below is measured
  // from the same rows the Purchases page lists.
  await ensureCatalog()
  await ensureCategories()
  await ensureSuppliers()
  await ensurePurchases()
  const orders = getPurchases()
  const rows = figuresFor(ownedRows(), { orders })
  const categories = getCategories()
  const known = new Set(categories.map((row) => row.name))

  const registerNames = [...new Set(orders.map((row) => String(row.supplier).trim()))]
  const owned = new Set(rows.map((row) => row.name))
  const emails = rows.map((row) => nameKey(row.email)).filter((value) => value && hasEmail(value))

  return read({
    rows,
    business: getCurrentBusiness(),
    me: getCurrentUser()?.name ?? '',
    // Rows that exist but are not ours: the visibility note counts, not guesses.
    // Against the table this is zero by construction — a supplier belonging to
    // another business was never in the list to be filtered out.
    scopedOut: master.length - ownedRows().length,
    // The same convention the Products and Categories pages keep: the screen says
    // which directory it is reading. The counts beside each row are measured from the
    // purchase register, so the page is told which register that was too — a directory
    // read from the table next to demo order figures is worth naming out loud.
    source: suppliersOrigin,
    registerOrigin: getRegisterOrigin(),
    persistedIn: isSupabaseConfigured ? 'PostgreSQL' : 'this browser',
    syncFailure: suppliersSyncFailure,
    facets: {
      statuses: SUPPLIER_STATUS_LIST,
      categories: [...new Set(rows.flatMap((row) => row.categories))].sort(),
      countries: [
        ...new Set(rows.map((row) => countryOf(row.address) || COUNTRY_UNSTATED)),
      ].sort(),
    },
    categoryOptions: categories.map((row) => ({
      value: row.name,
      label: row.status === 'archived' ? `${row.name} (archived)` : row.name,
      archived: row.status === 'archived',
    })),
    integrity: {
      // Orders naming someone the directory no longer holds a row for.
      orphans: registerNames.filter((name) => !owned.has(name)),
      // Labels pointing at a category this business no longer keeps.
      staleCategories: rows.filter((row) => row.categories.some((name) => !known.has(name))).length,
      // Two rows on one inbox usually means one supplier entered twice.
      duplicateEmails: emails.length - new Set(emails).size,
      unreachable: rows.filter((row) => !row.reachable).length,
      gaps: rows.filter((row) => row.gaps.length > 0).length,
    },
  })
}

// ---- PostgreSQL ----------------------------------------------------------
//
// The directory is the table's, and so — from the Purchases step on — are the orders the
// figures below are measured from. What this section replaces is the name, the contact
// details and the lifecycle; the spend, the on-time rate and the order counts have no
// column here at all and are summed from the register on every read.

/** 'demo' while mockData is behind the screen, 'supabase' once the table is. */
let suppliersOrigin = 'demo'
let suppliersSyncFailure = null
let suppliersLoadedFor = null
let suppliersLoading = null

// PostgREST caps a response at the project's max-rows setting, 1000 by default.
const PAGE_CEILING = 1000

export function getSuppliersOrigin() {
  return suppliersOrigin
}

/** Why the directory is demo data rather than the table, when it is. */
export function getSuppliersSyncFailure() {
  return suppliersSyncFailure
}

/** True when the table — not mockData — is behind the screen. */
function isLive() {
  return suppliersOrigin === 'supabase' && Boolean(supabase)
}

function dbProblem(error, subject) {
  return new Error(`${subject} was refused by the workspace: ${error.message}`)
}

/**
 * A suppliers row as the table stores it, in the shape the page reads.
 *
 * `updatedBy` has no column: the table records that a row changed
 * (suppliers_touch_updated stamps updated_at) but not who did it, so the detail
 * sheet says "Last changed Dec 19, 2026" and stops there rather than naming
 * whoever happens to be reading. Purchase orders still name the supplier as text,
 * so a rename has to travel through retitleSupplier either way.
 */
function fromDbSupplier(row) {
  return normalize({
    // bigint ids arrive as strings over the REST interface; every lookup in the
    // app compares them with === against a number.
    id: Number(row.id),
    businessId: row.business_id,
    name: row.name,
    businessName: row.business_name ?? '',
    contact: row.contact ?? '',
    email: row.email ?? '',
    phone: row.phone ?? '',
    address: row.address ?? '',
    notes: row.notes ?? '',
    categories: row.categories ?? [],
    leadTimeDays: row.lead_time_days ?? null,
    status: row.status,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  })
}

function toDbSupplier(record) {
  return {
    name: record.name,
    business_name: record.businessName || null,
    contact: record.contact || null,
    email: record.email || null,
    phone: record.phone || null,
    address: record.address || null,
    notes: record.notes || null,
    categories: record.categories,
    lead_time_days: record.leadTimeDays,
    status: record.status,
  }
}

async function loadFromDb(businessId) {
  const { data, error } = await supabase
    .from('suppliers')
    .select('*')
    .eq('business_id', businessId)
    .order('name', { ascending: true })
  if (error) return { message: error.message }

  const rows = (data ?? []).map(fromDbSupplier)
  return {
    rows,
    warning:
      rows.length === PAGE_CEILING
        ? `The supplier directory hit the ${PAGE_CEILING}-row read ceiling, so what the page shows is partial.`
        : null,
  }
}

/**
 * Points the module at this workspace's suppliers, once per business. Memoised on
 * the business id and on an in-flight promise, the same shape as ensureCatalog().
 *
 * A workspace with no suppliers is shown as empty rather than falling back to the
 * seed: an over-restrictive policy returns zero rows with no error, which is the
 * same shape as a genuinely empty directory, and the difference is worth a page.
 */
export function ensureSuppliers() {
  if (!isSupabaseConfigured || !supabase) return Promise.resolve(false)
  const id = getBusinessId()
  if (!id) return Promise.resolve(false)
  if (suppliersLoadedFor === id) return Promise.resolve(true)
  if (suppliersLoading) return suppliersLoading

  suppliersLoading = loadFromDb(id)
    .then((result) => {
      if (!result) {
        suppliersSyncFailure = 'The supplier directory could not be read.'
        return false
      }
      if (result.message) {
        suppliersSyncFailure = result.message
        return false
      }
      master = result.rows
      // The counter has to clear the highest id the table handed out, or the next
      // local row is created with an id something already has.
      sequence = Math.max(0, ...master.map((row) => row.id)) + 1
      suppliersOrigin = 'supabase'
      suppliersLoadedFor = id
      suppliersSyncFailure = result.warning ?? null
      // The purchase form reads this module's rows through a registered getter, so
      // a directory that changed source has to be republished, not just replaced.
      publish()
      return true
    })
    .finally(() => {
      suppliersLoading = null
    })

  return suppliersLoading
}

async function insertSupplierOnDb(businessId, record) {
  const { data, error } = await supabase
    .from('suppliers')
    .insert({ business_id: businessId, ...toDbSupplier(record) })
    .select('*')
    .single()
  if (error) throw dbProblem(error, record.name)

  const row = fromDbSupplier(data)
  master = [...master, row]
  // The identity comes from the database, so the local counter only has to stay
  // clear of it rather than predict it.
  sequence = Math.max(sequence, row.id + 1)
  publish()
  return row
}

async function patchSupplierOnDb(row, payload) {
  const { data, error } = await supabase
    .from('suppliers')
    .update(payload)
    .eq('id', row.id)
    .eq('business_id', row.businessId ?? getBusinessId())
    .select('*')
    .single()
  if (error) throw dbProblem(error, row.name)

  const updated = fromDbSupplier(data)
  master = master.map((item) => (item.id === updated.id ? updated : item))
  publish()
  return updated
}

// ---- Writes --------------------------------------------------------------

export async function createSupplier(input) {
  const business = requireBusiness()
  const errors = validateSupplier(input)
  if (Object.keys(errors).length > 0) throw new SupplierValidationError(errors)

  if (isLive()) return figuresFor([await insertSupplierOnDb(business.id, toRecord(input))])[0]

  return write(() => {
    const now = new Date().toISOString()
    const row = normalize({
      ...toRecord(input),
      id: sequence++,
      businessId: business.id,
      createdAt: now,
      updatedAt: now,
      updatedBy: getCurrentUser()?.name ?? '',
    })
    master = [...master, row]
    publish()
    return figuresFor([row])[0]
  })
}

/**
 * Saves a supplier and keeps the register consistent. A rename is the sensitive
 * edit: purchase orders name the supplier as text, so every order filed under the
 * old name is re-titled through purchasesService and the page reports how many.
 * Stock movements are deliberately left alone — a movement reason is an audit
 * record of what was written at the time, not a pointer into this master.
 */
export async function updateSupplier(id, input) {
  const existing = findOwned(id)
  const errors = validateSupplier(input, { excludingId: id })
  if (Object.keys(errors).length > 0) throw new SupplierValidationError(errors)

  if (isLive()) {
    const row = await patchSupplierOnDb(existing, toDbSupplier(toRecord(input)))
    if (existing.name === row.name) return { ...figuresFor([row])[0], refiled: 0 }
    // The table cascades the name onto its own purchase rows; retitleSupplier issues the
    // matching change against the rows this module is holding, so the register the page
    // measures agrees with the table without waiting for the next read. Against a demo
    // register that in-memory pass is the whole edit. Both are one edit, not two.
    const refiled = await retitleSupplier({ from: existing.name, to: row.name, supplierId: row.id })
    return { ...figuresFor([row])[0], refiled, renamedTo: row.name, renamedFrom: existing.name }
  }

  const updated = await write(() => {
    const row = normalize({
      ...existing,
      ...toRecord(input),
      updatedAt: new Date().toISOString(),
      updatedBy: getCurrentUser()?.name ?? '',
    })
    master = master.map((item) => (item.id === id ? row : item))
    publish()
    return figuresFor([row])[0]
  })

  if (existing.name !== updated.name) {
    const refiled = await retitleSupplier({
      from: existing.name,
      to: updated.name,
      supplierId: updated.id,
    })
    return { ...figuresFor([updated])[0], refiled, renamedTo: updated.name, renamedFrom: existing.name }
  }
  return { ...updated, refiled: 0 }
}

/**
 * Moves a supplier along their lifecycle. Stopping a supplier is the safe
 * alternative to deleting them: history stays readable and countable, only new
 * orders stop naming them, which is why the delete dialog offers it.
 */
export async function setSupplierStatus(id, status) {
  const row = findOwned(id)
  const next = SUPPLIER_STATUSES[status]?.value ?? null
  if (!next) throw new SupplierValidationError({ status: 'Pick a lifecycle status' })

  if (isLive()) return figuresFor([await patchSupplierOnDb(row, { status: next })])[0]

  return write(() => {
    master = master.map((item) =>
      item.id === row.id
        ? normalize({
            ...item,
            status: next,
            updatedAt: new Date().toISOString(),
            updatedBy: getCurrentUser()?.name ?? '',
          })
        : item,
    )
    publish()
    return figuresFor([master.find((item) => item.id === row.id)])[0]
  })
}

/**
 * Deletes a supplier from the directory.
 *
 * With `strategy: 'block'` (the default) any order naming them throws
 * `SupplierInUseError` and nothing is written — a directory row cannot be removed
 * out from under orders that cite it, or the purchase list would be left pointing at
 * a name nobody can explain. `'reassign'` re-titles every one of their orders to
 * another of this business's orderable suppliers first, then drops the row. The
 * final count runs against the live register, so even a caller that skipped the
 * dialog cannot strand an order.
 *
 * Against the table the same guard exists twice over: `purchases_supplier_per_business`
 * is ON DELETE RESTRICT, so the workspace refuses the row while any order still
 * names it. The application check runs first because it can put the refusal into
 * words the dialog already knows how to render, and because the reassignment the user
 * picked has to be applied to the register before the row goes.
 */
export async function deleteSupplier(id, { strategy = STRATEGY_BLOCK, targetName = null } = {}) {
  const row = findOwned(id)
  const count = ordersNaming(row.name, getPurchases()).length
  const outcome = { name: row.name, strategy, orders: count, refiled: 0, target: null }

  if (count > 0) {
    if (strategy === STRATEGY_REASSIGN) {
      const target = ownedRows().find((item) => item.id !== row.id && nameKey(item.name) === nameKey(targetName))
      if (!target)
        throw new SupplierValidationError({
          targetName: 'Pick one of your suppliers to move the orders to',
        })
      if (!canOrderFrom(target))
        throw new SupplierValidationError({
          targetName: `${target.name} is ${target.status}, an inactive supplier cannot take over another's orders`,
        })
      outcome.refiled = await retitleSupplier({ from: row.name, to: target.name, supplierId: target.id })
      outcome.target = target.name
    } else {
      throw new SupplierInUseError(row.name, count)
    }
  }

  const still = ordersNaming(row.name, getPurchases()).length
  if (still > 0) throw new SupplierInUseError(row.name, still)

  if (isLive()) {
    const { error } = await supabase
      .from('suppliers')
      .delete()
      .eq('id', row.id)
      .eq('business_id', row.businessId ?? getBusinessId())
    if (error) throw dbProblem(error, row.name)

    master = master.filter((item) => item.id !== row.id)
    publish()
    return outcome
  }

  return write(() => {
    master = master.filter((item) => item.id !== row.id)
    publish()
    return outcome
  })
}

// ---- Figures for the header cards ----------------------------------------

/**
 * Totals for the page, summed over the rows handed in, so the cards cannot
 * disagree with the table. Nothing here is compared against an invented previous
 * period: `newestAt` is the last date the register actually holds.
 */
export function summarizeSuppliers(rows, { orders = getPurchases() } = {}) {
  const used = rows.filter((row) => row.orders > 0)
  const measured = rows.filter((row) => row.onTimeMeasured > 0)
  const money = (pick) => roundMoney(rows.reduce((sum, row) => sum + number(pick(row)), 0))
  const ranked = (pick) =>
    rows.reduce((best, row) => (best === null || pick(row) > pick(best) ? row : best), null)

  return {
    suppliers: rows.length,
    active: rows.filter((row) => row.status === 'active').length,
    pending: rows.filter((row) => row.status === 'pending').length,
    inactive: rows.filter((row) => row.status === 'inactive').length,
    orderable: rows.filter((row) => row.orderable).length,
    reachable: rows.filter((row) => row.reachable).length,
    unreachable: rows.filter((row) => !row.reachable).length,
    withEmail: rows.filter((row) => hasEmail(row.email)).length,
    withPhone: rows.filter((row) => hasPhone(row.phone)).length,
    incomplete: rows.filter((row) => row.gaps.length > 0).length,
    // Register activity.
    orders: orders.length,
    ordersHeld: rows.reduce((sum, row) => sum + row.orders, 0),
    openOrders: rows.reduce((sum, row) => sum + row.openOrders, 0),
    awaitingUnits: rows.reduce((sum, row) => sum + row.awaitingUnits, 0),
    overdueOrders: rows.reduce((sum, row) => sum + row.overdueOrders, 0),
    neverUsed: rows.filter((row) => row.orders === 0).length,
    deletable: rows.filter((row) => row.deletable).length,
    // Money.
    spend: money((row) => row.spend),
    owed: money((row) => row.owed),
    owedUnclaimed: money((row) => row.owedCancelled),
    // Performance, and how much of it is actually measurable.
    onTimeRate:
      measured.length === 0
        ? null
        : Math.round(
            (measured.reduce((sum, row) => sum + row.onTimeRate * row.onTimeMeasured, 0) /
              measured.reduce((sum, row) => sum + row.onTimeMeasured, 0)) *
              10,
          ) / 10,
    measuredDeliveries: rows.reduce((sum, row) => sum + row.onTimeMeasured, 0),
    unmeasuredLanding: rows.reduce((sum, row) => sum + row.landedUndated, 0),
    best: ranked((row) => row.onTimeRate ?? -1) && measured.length
      ? {
          name: ranked((row) => row.onTimeRate ?? -1).name,
          rate: ranked((row) => row.onTimeRate ?? -1).onTimeRate,
          measured: ranked((row) => row.onTimeRate ?? -1).onTimeMeasured,
        }
      : null,
    biggest: ranked((row) => row.spend)
      ? { name: ranked((row) => row.spend).name, spend: ranked((row) => row.spend).spend, orders: ranked((row) => row.spend).orders }
      : null,
    busiest: ranked((row) => row.orders)
      ? { name: ranked((row) => row.orders).name, orders: ranked((row) => row.orders).orders }
      : null,
    newestAt: rows.map((row) => stamp(row.lastOrderedAt)).filter(Boolean).sort().at(-1) ?? null,
  }
}

export { SUPPLIER_STATUSES, SUPPLIER_STATUS_LIST, canOrderFrom, countryOf, deliveryOutcome }
