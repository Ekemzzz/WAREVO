// ---------------------------------------------------------------------------
// Products data access.
//
// This module owns the live catalog. Pages and components read and write
// through these calls instead of importing records, so the Supabase step
// replaces the bodies with `.from('products')` queries and nothing under
// src/components changes. Writes run the same checks the table constraints will
// enforce later, so the form and the "server" can never disagree.
//
// Nothing here formats for display — the page turns numbers into currency.
// ---------------------------------------------------------------------------

import {
  LOW_STOCK_THRESHOLD,
  categories as seedCategories,
  movements,
  products,
  sales,
  warehouses,
} from '@/data/mockData'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { getBusinessId, getCurrentUser, requireBusiness } from '@/services/sessionService'
import { createEmitter } from '@/utils/emitter'
import { parseDate, startOfDay } from '@/utils/date'
import {
  MOVEMENT_TYPES,
  locationOf,
  movementDelta,
  splitLocationPair,
} from '@/utils/movements'

const DAY_MS = 24 * 60 * 60 * 1000

/** Round trips are simulated so loading and error states are real code paths. */
const READ_LATENCY_MS = 500
const WRITE_LATENCY_MS = 650

/** Reorder cut-off for SKUs that never set their own threshold. */
export const stockThreshold = LOW_STOCK_THRESHOLD

/** Shape the create/edit form starts from. */
export const emptyProduct = {
  name: '',
  sku: '',
  category: '',
  variant: '',
  description: '',
  warehouse: '',
  costPrice: '',
  sellingPrice: '',
  quantity: '',
  reorderPoint: '',
  image: '',
}

/** A rejected write carries field errors so the form can show them inline. */
export class ProductValidationError extends Error {
  constructor(fields) {
    super('Some fields need attention')
    this.name = 'ProductValidationError'
    this.fields = fields
  }
}

// ---- Live table ----------------------------------------------------------

function stockStatusOf(quantity, reorderPoint = stockThreshold) {
  if (quantity <= 0) return 'out'
  if (quantity <= (reorderPoint || 10)) return 'low'
  return 'in'
}

const round = (value, digits = 2) => Number((value ?? 0).toFixed(digits))
const timeLabel = (date) =>
  new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(date)
const dayLabel = (date) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit', year: 'numeric' }).format(date)

/** Backfills the columns the demo records predate, so every row has one shape. */
function normalize(row) {
  const reorderPoint = row.reorderPoint ?? stockThreshold
  return {
    ...row,
    reorderPoint,
    variant: row.variant ?? '',
    description: row.description ?? '',
    image: row.image ?? '',
    addedDate: row.addedDate ?? row.modifiedDate,
    status: stockStatusOf(row.quantity, reorderPoint),
  }
}

let catalog = products.map(normalize)
let sequence = Math.max(0, ...catalog.map((row) => row.id)) + 1

/**
 * The category master lives in categoriesService. Rather than importing it here
 * (categoriesService already reads the catalog for its counts, which would make
 * the dependency circular), that service registers a getter. Until it does, the
 * seed list stands in, so this module works on its own too.
 */
let categorySource = () => seedCategories.map((category) => category.name)

export function registerCategorySource(getter) {
  if (typeof getter === 'function') categorySource = getter
}

//  A second seam, for the same reason in the other direction: the category master
//  is now a table read, and a page that validates a SKU's category has to be
//  reading this business's names rather than the ones mockData shipped with.
//  categoriesService registers its loader here at module load, so this module never
//  imports the module that imports it.

let categoryPrimer = null

export function registerCategoryPrimer(loader) {
  if (typeof loader === 'function') categoryPrimer = loader
}

/** Loads the category master, when a module has said how. */
export function primeCategories() {
  return categoryPrimer ? categoryPrimer() : Promise.resolve(false)
}

/** Names the current business can file products under (active + still in use). */
export function getCategoryNames() {
  return [...new Set(categorySource())]
}

/**
 * Sale rows are owned by salesService, which reads this module for the stock side
 * of every order. Importing it back here would close the cycle, so — exactly as
 * with the category master — that service registers a getter for its live rows.
 * Until it does, the seed list stands in, so sell-through is correct either way
 * and only becomes *live* once the sales module is in the room.
 */
let saleSource = () => sales

export function registerSaleSource(getter) {
  if (typeof getter === 'function') saleSource = getter
}

/** The orders worth counting: a refund is stock returned, not a sale made. */
export function getSaleRecords() {
  return saleSource()
}

const snapshot = (row) => ({ ...row })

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

// ---- Validation ----------------------------------------------------------

const SKU_PATTERN = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*$/
const hasValue = (value) => String(value ?? '').trim() !== ''

/**
 * Field rules for the product form. Returns `{}` when the record is storable;
 * keys match the form field names, so the dialog can map them straight to
 * inputs. `excludingId` lets an edit keep its own SKU.
 */
export function validateProduct(input, { excludingId = null, rows = catalog } = {}) {
  const errors = {}

  const name = String(input.name ?? '').trim()
  if (!name) errors.name = 'Product name is required'
  else if (name.length > 80) errors.name = 'Keep the name under 80 characters'

  const sku = String(input.sku ?? '').trim().toUpperCase()
  if (!sku) errors.sku = 'SKU is required'
  else if (!SKU_PATTERN.test(sku)) errors.sku = 'Letters, digits and dashes, start with a letter'
  else if (rows.some((row) => row.id !== excludingId && row.sku.toUpperCase() === sku))
    errors.sku = `${sku} is already in the catalog`

  if (!input.category) errors.category = 'Pick a category'
  else if (!getCategoryNames().includes(input.category))
    errors.category = 'That category is not available to this business'
  if (!input.warehouse) errors.warehouse = 'Pick a location'

  const cost = Number(input.costPrice)
  if (!hasValue(input.costPrice) || !Number.isFinite(cost) || cost < 0)
    errors.costPrice = 'Enter a cost price of 0 or more'

  const price = Number(input.sellingPrice)
  if (!hasValue(input.sellingPrice) || !Number.isFinite(price) || price <= 0)
    errors.sellingPrice = 'Enter a selling price above 0'

  const quantity = Number(input.quantity)
  if (!hasValue(input.quantity) || !Number.isInteger(quantity) || quantity < 0)
    errors.quantity = 'Enter a whole number of units'

  const threshold = Number(input.reorderPoint)
  if (!hasValue(input.reorderPoint) || !Number.isInteger(threshold) || threshold < 0)
    errors.reorderPoint = 'Enter a threshold of 0 or more'

  // A root-relative asset (/products/mateamoda-sneakers.jpg) is as storable as a
  // link — it is the shape a Supabase Storage path will take — so it passes
  // alongside the two forms the picker produces.
  const image = String(input.image ?? '').trim()
  if (image && !/^(https?:\/\/|data:image\/|\/)/i.test(image))
    errors.image = 'Upload a file or paste a direct image link'

  return errors
}

function toRecord(input) {
  return {
    name: input.name.trim(),
    sku: input.sku.trim().toUpperCase(),
    category: input.category,
    variant: String(input.variant ?? '').trim(),
    description: String(input.description ?? '').trim(),
    warehouse: input.warehouse,
    costPrice: round(Number(input.costPrice)),
    sellingPrice: round(Number(input.sellingPrice)),
    quantity: Number(input.quantity),
    reorderPoint: Number(input.reorderPoint),
    image: String(input.image ?? '').trim(),
  }
}

/**
 * Synchronous view of the live table. Other derivations (the dashboard) read
 * through it so a product added here shows up everywhere at once.
 */
export function getCatalog() {
  return catalog.map(snapshot)
}

/**
 * A quantity that refuses to move: the SKU is gone, the balance would go below
 * zero, or a transfer starts somewhere the stock is not. Carries `fields` like a
 * validation error so the movement form can show it inline.
 */
export class StockChangeError extends Error {
  constructor(fields, message = 'The movement could not be posted') {
    super(message)
    this.name = 'StockChangeError'
    this.fields = fields
  }
}

// ---- The stock ledger ----------------------------------------------------
//
// The catalog and the record of its quantity changes share a module on purpose.
// postStockMovement() below is the only function that moves an on-hand figure,
// and it writes the audit row in the same call, so "no stock change without a
// movement record" is a property of the data layer rather than a rule each page
// has to remember. movementsService is the page-facing API over these rows.
//
// The Supabase step turns `ledger` into an insert-only stock_movements table
// (RLS drops UPDATE and DELETE) and this block into a query plus a RPC that
// applies the balance and the row in one transaction.

/** Canonical row the whole app reads. Nothing is stored that can be recomputed. */
function ledgerRow(input) {
  const when = input.at ? new Date(input.at) : new Date()
  const quantity = Math.abs(Math.trunc(Number(input.quantity) || 0))
  const delta = input.delta ?? movementDelta(input.type, quantity, input.direction)
  return {
    id: input.id ?? movementSequence++,
    ref: input.ref,
    businessId: input.businessId ?? getBusinessId(),
    type: input.type,
    productId: input.productId,
    sku: input.sku,
    // Name snapshot: a renamed or deleted SKU still reads correctly in history.
    product: input.product,
    direction: input.direction ?? (delta < 0 ? 'down' : delta > 0 ? 'up' : 'neutral'),
    quantity,
    delta,
    previousQuantity: input.previousQuantity ?? null,
    newQuantity: input.newQuantity ?? null,
    reason: input.reason ?? '',
    user: input.user ?? getCurrentUser()?.name ?? 'Unknown user',
    recordedBy: input.recordedBy ?? getCurrentUser()?.name ?? 'Unknown user',
    location: input.location ?? '',
    fromLocation: input.fromLocation ?? null,
    toLocation: input.toLocation ?? null,
    at: when.toISOString(),
    // The ledger wrote this one itself (opening balance, write-off, reversal).
    system: Boolean(input.system),
    reverses: input.reverses ?? null,
  }
}

const seedTime = (label, now) => {
  const base = parseDate(label, now)
  if (!base) return now.toISOString()
  const clock = String(label).match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i)
  if (!clock) return base.toISOString()
  const dated = new Date(base)
  dated.setHours((Number(clock[1]) % 12) + (/pm/i.test(clock[3]) ? 12 : 0), Number(clock[2]), 0, 0)
  return dated.toISOString()
}

/**
 * The demo list quotes `balance` as the on-hand figure after the entry, so the
 * before-figure is recovered from the delta. Where the seed contradicts itself
 * (a receipt of 45 quoted against 9 on hand) the previous figure is left unknown
 * rather than invented — the detail view says so.
 */
function fromSeed(entry, now) {
  const quantity = Math.abs(Math.trunc(Number(entry.quantity) || 0))
  const delta =
    entry.type === 'adjust'
      ? Math.trunc(Number(entry.quantity) || 0)
      : movementDelta(entry.type, quantity, entry.direction)
  const newQuantity = Number.isFinite(entry.next)
    ? Math.trunc(entry.next)
    : Number.isFinite(entry.balance)
      ? Math.trunc(entry.balance)
      : null
  const previousQuantity =
    Number.isFinite(entry.previous) ? Math.trunc(entry.previous)
      : newQuantity == null ? null
      : newQuantity - delta >= 0 ? newQuantity - delta
      : null
  const pair = splitLocationPair(entry.warehouse)
  return ledgerRow({
    id: entry.id,
    ref: entry.ref,
    type: entry.type,
    productId: null,
    sku: entry.sku,
    product: entry.product,
    quantity,
    delta,
    previousQuantity,
    newQuantity,
    reason: entry.note ?? '',
    user: entry.user,
    recordedBy: entry.user,
    location: pair.from,
    fromLocation: entry.type === 'transfer' ? pair.from : null,
    toLocation: entry.type === 'transfer' ? pair.to : null,
    at: seedTime(entry.when, now),
    businessId: getBusinessId(),
  })
}

// Seed rows carry explicit ids, so this only has to clear the highest one.
let movementSequence = Math.max(0, ...movements.map((row) => row.id ?? 0)) + 1

let ledger = movements
  .map((entry) => fromSeed(entry, new Date()))
  .sort((a, b) => new Date(b.at) - new Date(a.at))

const refCounters = {}

const takenRefs = () => new Set(ledger.map((row) => String(row.ref).toUpperCase()))

/** RC-0007 style reference, skipping numbers the demo rows already used. */
function nextMovementRef(type) {
  const prefix = MOVEMENT_TYPES[type]?.prefix ?? 'MOV'
  const taken = takenRefs()
  let n = refCounters[prefix] ?? 1
  let ref = `${prefix}-${String(n).padStart(4, '0')}`
  while (taken.has(ref)) {
    n += 1
    ref = `${prefix}-${String(n).padStart(4, '0')}`
  }
  refCounters[prefix] = n + 1
  return ref
}

function stampRef(input) {
  const given = String(input.reference ?? '').trim()
  if (!given) return nextMovementRef(input.type)
  if (takenRefs().has(given.toUpperCase())) {
    throw new StockChangeError({ reference: `${given} is already used by another movement` })
  }
  return given.toUpperCase()
}

/** Appends a row without touching the catalog — for events the catalog caused. */
function appendMovement(fields) {
  const row = ledgerRow(fields)
  ledger = [row, ...ledger]
  return row
}

/**
 * Who the shelf tells.
 *
 * Every posted movement is announced here, after the balance has landed, to
 * whatever is listening — today that is notificationsService, which subscribes on
 * load and decides what is worth interrupting somebody for. This module does not
 * import it back: a register cannot know who alerts on it, and the seam would
 * close into a cycle. A subscriber that throws is logged and skipped, so an alert
 * can never undo a movement.
 */
const stockEvents = createEmitter({ label: 'stock movement' })

/** Subscribe to every posted movement. Returns the unsubscribe. */
export const onStockMovement = stockEvents.subscribe

/** Tells the listeners about one movement, once the catalog has caught up. */
function announceStockMovement(movement, product) {
  stockEvents.emit({ movement, product })
}

/**
 * The two movements the catalog writes about itself: an opening balance and the
 * write-off of stock that leaves with a deleted SKU. They record a change that
 * has already been applied, so they never run through postStockMovement.
 */
function recordCatalogEvent(type, row, reason, { previousQuantity, newQuantity }) {
  const delta = Math.trunc(newQuantity) - Math.trunc(previousQuantity)
  if (delta === 0) return null
  const entry = appendMovement({
    ref: nextMovementRef(type),
    type,
    productId: row.id,
    sku: row.sku,
    product: row.name,
    quantity: Math.abs(delta),
    delta,
    previousQuantity: Math.trunc(previousQuantity),
    newQuantity: Math.trunc(newQuantity),
    reason,
    location: row.warehouse,
    system: true,
  })
  // The row is written either way: an opening balance has just landed the SKU below
  // its own reorder point, and a write-off may have emptied a SKU still on file.
  announceStockMovement({ ...entry }, catalog.find((item) => item.id === row.id) ?? null)
  return entry
}

/**
 * Writes a write-off entry for each stocked row and totals what left the book.
 * Returns the figures so a caller can say them out loud instead of guessing.
 */
function writeOffStock(removed, reason) {
  let units = 0
  let entries = 0
  removed.forEach((row) => {
    const entry = recordCatalogEvent('out', row, reason, {
      previousQuantity: row.quantity,
      newQuantity: 0,
    })
    if (entry) {
      entries += 1
      units += Math.abs(entry.delta)
    }
  })
  return { writtenOff: units, entries }
}

/** Newest first. Read-only by design: the ledger has no update or delete path. */
export function getLedger() {
  return ledger.map((row) => ({ ...row }))
}

export function findMovement(id) {
  return ledger.find((row) => row.id === Number(id)) ?? null
}

/** Reference uniqueness is a table constraint, so the form checks it up front. */
export function hasMovementRef(ref, exceptId = null) {
  const needle = String(ref ?? '').trim().toUpperCase()
  if (!needle) return false
  return ledger.some((row) => row.id !== exceptId && String(row.ref).toUpperCase() === needle)
}

/**
 * What a movement would do, worked out without touching anything. Every rule the
 * write enforces lives here, so a batch can be checked in full before its first
 * line lands.
 *
 * `state` carries the balances (and homes) that earlier lines of the same batch
 * have already consumed, so two lines of one SKU are charged together instead of
 * each seeing the untouched figure. `claimed` does the same for hand-written
 * references: uniqueness is checked while nothing has landed yet, rather than at
 * the moment a row is stamped. `key` travels with the line so the caller can point
 * an error at it, and is stripped before anything is written.
 */
function planStockMovement(input, state = new Map(), claimed = new Set()) {
  const { key, ...movement } = input ?? {}

  const spec = MOVEMENT_TYPES[movement.type]
  if (!spec) throw new StockChangeError({ type: 'Pick a movement type' })

  const product = catalog.find((row) => row.id === Number(movement.productId))
  if (!product) throw new StockChangeError({ productId: 'That product is no longer in the catalog' })

  const quantity = Math.abs(Math.trunc(Number(movement.quantity)))
  if (!Number.isInteger(quantity) || quantity <= 0 || !hasValue(movement.quantity))
    throw new StockChangeError({ quantity: 'Enter a whole number of units above zero' })

  const reason = String(movement.reason ?? '').trim()
  if (!reason) throw new StockChangeError({ reason: 'A reason is required for the audit trail' })

  // Checked here, not at stamping time, so a clash cannot abort a half-written batch.
  const given = String(movement.reference ?? '').trim()
  if (given && (claimed.has(given.toUpperCase()) || takenRefs().has(given.toUpperCase())))
    throw new StockChangeError({ reference: `${given} is already used by another movement` })
  if (given) claimed.add(given.toUpperCase())

  // An earlier line of this batch may already have moved the figure or the home.
  const held = state.get(product.id)
  const previousQuantity = held ? held.quantity : product.quantity
  const home = locationOf(held ? held.warehouse : product.warehouse)

  const delta = movementDelta(movement.type, quantity, movement.direction)
  const newQuantity = previousQuantity + delta
  if (newQuantity < 0) {
    throw new StockChangeError({
      quantity: `Only ${previousQuantity} on hand, ${Math.abs(
        delta,
      )} units would take ${product.sku} below zero`,
    })
  }

  let toLocation = null
  if (spec.moves) {
    const from = String(movement.fromLocation ?? '').trim()
    toLocation = String(movement.toLocation ?? '').trim()
    if (!from) throw new StockChangeError({ fromLocation: 'Pick where the stock is leaving from' })
    if (!toLocation) throw new StockChangeError({ toLocation: 'Pick where the stock is going to' })
    if (from === toLocation)
      throw new StockChangeError({ toLocation: 'Choose a destination other than the source' })
    if (from !== home)
      throw new StockChangeError({
        fromLocation: `${product.sku} sits at ${home}, not ${from}`,
      })
  }

  return {
    key,
    movement,
    spec,
    product,
    quantity,
    reason,
    delta,
    previousQuantity,
    newQuantity,
    toLocation,
    fromLocation: spec.moves ? locationOf(movement.fromLocation) : null,
    location: spec.moves
      ? `${locationOf(movement.fromLocation)} → ${toLocation}`
      : product.warehouse,
    user: String(movement.user ?? '').trim() || getCurrentUser()?.name || 'Unknown user',
  }
}

/** Appends the audit row and applies the new balance for one planned movement. */
function applyStockMovement(plan) {
  const { movement, spec, product } = plan
  const row = appendMovement({
    ...movement,
    quantity: plan.quantity,
    reason: plan.reason,
    delta: plan.delta,
    ref: stampRef(movement),
    productId: product.id,
    sku: product.sku,
    product: product.name,
    previousQuantity: plan.previousQuantity,
    newQuantity: plan.newQuantity,
    location: plan.location,
    fromLocation: plan.fromLocation,
    toLocation: plan.toLocation,
    user: plan.user,
  })

  const now = new Date()
  catalog = catalog.map((item) =>
    item.id === product.id
      ? normalize({
          ...item,
          quantity: plan.newQuantity,
          warehouse: spec.moves ? plan.toLocation : item.warehouse,
          modifiedTime: timeLabel(now),
          modifiedDate: dayLabel(now),
        })
      : item,
  )

  const result = {
    movement: { ...row },
    product: snapshot(catalog.find((item) => item.id === product.id)),
  }
  // Announced last: the balance and the audit row are both on file before anybody
  // is told about them.
  announceStockMovement(result.movement, result.product)
  return result
}

/**
 * The only way an on-hand quantity moves. Validates mechanically (the same rules
 * the future table constraints will hold), posts the audit row and applies the
 * new balance in one step, then returns both. `toRecord`/`validateProduct` never
 * reach in here — an edit to a product's other fields cannot change stock.
 */
export async function postStockMovement(input) {
  // An audit row has to be filed under a business or it is nobody's record.
  requireBusiness()
  // Planned here even for the database path: the rules are identical, and a
  // refusal the form can point at a field is worth more than one that arrives
  // as a server error. The balance itself is always the database's to settle.
  const plan = planStockMovement(input)
  if (isLive()) return postStockMovementOnDb(plan)
  return write(() => applyStockMovement(plan))
}

/**
 * A batch of movements that either all land or none do — the shape a multi-line
 * sale needs, because a half-dispatched order is worse than a refused one. Every
 * line is planned against the balances the earlier lines left, so stock cannot be
 * promised twice, and no catalog row is touched until the whole order plans.
 *
 * NOT yet pointed at the table, deliberately. The batch has no single RPC behind
 * it, so posting it as N separate calls would land half an order when line three
 * is refused — the exact failure this function exists to prevent. It moves to
 * record_sale() / receive_purchase(), which do settle a whole order in one
 * transaction, when sales and purchases are wired. Until then a dispatched order
 * writes demo movements and nothing else, rather than a part-real ledger.
 *
 * Errors come back keyed `line-key.field` so the form can underline the exact
 * row of the order that the ledger refused.
 */
export function postStockMovements(inputs = []) {
  requireBusiness()
  const list = Array.isArray(inputs) ? inputs : [inputs]
  if (list.length === 0) return []

  const state = new Map()
  const claimed = new Set()
  const plans = []
  const errors = {}

  list.forEach((input, index) => {
    try {
      const plan = planStockMovement(input, state, claimed)
      plans.push(plan)
      state.set(plan.product.id, {
        quantity: plan.newQuantity,
        warehouse: plan.spec.moves ? plan.toLocation : plan.product.warehouse,
      })
    } catch (failure) {
      const key = input?.key ?? `line-${index}`
      if (failure?.fields) {
        Object.entries(failure.fields).forEach(([field, message]) => {
          errors[`${key}.${field}`] = message
        })
      } else {
        errors[key] = failure?.message ?? 'This line could not be checked'
      }
    }
  })

  if (Object.keys(errors).length > 0)
    throw new StockChangeError(errors, 'The order could not be dispatched, nothing was written')

  return plans.map(applyStockMovement)
}

// ---- Persistence: PostgreSQL ---------------------------------------------
//
// The read half of the catalog. Writes still land in the module-level arrays, so
// a change made on the page survives a reload only once the write paths come
// over too — that is the next step, not a gap in this one.
//
// `catalogOrigin` exists because a fallback nobody can detect is
// indistinguishable from a success. Ask the service which register it is
// showing rather than guessing from a screen that looks right either way: the
// seed and mockData hold the same 28 SKUs, so identical numbers prove nothing
// on their own.

/** 'demo' while mockData is behind the screen, 'supabase' once the table is. */
let catalogOrigin = 'demo'
let syncFailure = null
let loadedFor = null
let loading = null

// PostgREST caps a response at the project's max-rows setting, 1000 by default.
// A catalog that outgrows it would be truncated silently, and a short list is
// exactly what a partial read looks like from the page.
const PAGE_CEILING = 1000

export function getCatalogOrigin() {
  return catalogOrigin
}

/** Why the catalog is demo data rather than the table, when it is. */
export function getSyncFailure() {
  return syncFailure
}

/** A products row as the table stores it, in the shape the pages read. */
function fromDbProduct(row) {
  const added = row.created_at ? new Date(row.created_at) : null
  const modified = row.updated_at ? new Date(row.updated_at) : added
  return normalize({
    // bigint ids arrive as strings over the REST interface; every lookup in the
    // app compares them with === against a number.
    id: Number(row.id),
    businessId: row.business_id,
    sku: row.sku,
    name: row.name,
    variant: row.variant ?? '',
    category: row.category,
    warehouse: row.warehouse ?? '',
    quantity: Number(row.quantity) || 0,
    // Left undefined on purpose: normalize() substitutes the threshold from
    // settings, and a column default would freeze today's preference into rows.
    reorderPoint: row.reorder_point ?? undefined,
    costPrice: Number(row.cost_price),
    sellingPrice: Number(row.selling_price),
    image: row.image ?? '',
    description: row.description ?? '',
    variants: Number(row.variants) || 0,
    addedDate: added ? dayLabel(added) : undefined,
    modifiedDate: modified ? dayLabel(modified) : undefined,
    modifiedTime: modified ? timeLabel(modified) : undefined,
  })
}

/**
 * A stock_movements row. Every figure here is authoritative — the balance was
 * computed inside post_stock_movement() with the row locked — so this does not
 * go back through ledgerRow(), which would re-derive a delta the database
 * already settled and overwrite the actor with whoever is reading.
 */
function fromDbMovement(row) {
  return {
    id: Number(row.id),
    ref: row.ref,
    businessId: row.business_id,
    type: row.type,
    productId: row.product_id == null ? null : Number(row.product_id),
    sku: row.sku,
    product: row.product_name,
    direction: row.direction,
    quantity: Number(row.quantity),
    delta: Number(row.delta),
    previousQuantity: row.previous_quantity ?? null,
    newQuantity: row.new_quantity ?? null,
    reason: row.reason ?? '',
    user: row.actor_name || 'Unknown user',
    recordedBy: row.recorded_by || row.actor_name || '',
    location: row.location ?? '',
    fromLocation: row.from_location ?? null,
    toLocation: row.to_location ?? null,
    at: row.occurred_at,
    system: Boolean(row.is_system),
    reverses: row.reverses ?? null,
  }
}

async function loadFromDb(businessId) {
  const [productResult, movementResult] = await Promise.all([
    supabase
      .from('products')
      .select('*')
      .eq('business_id', businessId)
      .order('sku', { ascending: true }),
    supabase
      .from('stock_movements')
      .select('*')
      .eq('business_id', businessId)
      .order('occurred_at', { ascending: false }),
  ])

  if (productResult.error) return { message: productResult.error.message }
  if (movementResult.error) return { message: movementResult.error.message }

  const warning =
    productResult.data.length === PAGE_CEILING || movementResult.data.length === PAGE_CEILING
      ? `The catalog or ledger hit the ${PAGE_CEILING}-row read ceiling, so what the page shows is partial.`
      : null

  return {
    products: (productResult.data ?? []).map(fromDbProduct),
    ledger: (movementResult.data ?? []).map(fromDbMovement),
    warning,
  }
}

/**
 * Points the module at this workspace's rows, once per business.
 *
 * Memoised on the business id and on an in-flight promise, so the services that
 * read the catalog synchronously (dashboard, categories, sales, purchases,
 * suppliers, reports, movements) can each await the same round trip instead of
 * issuing seven. Resolves true when the table is behind the screen.
 *
 * A signed-in workspace with no rows is shown as empty. Falling back to the demo
 * catalog there would be the comfortable wrong answer: it is the same shape as
 * an RLS policy that quietly filters everything out, and the difference between
 * "this shop has no products yet" and "nothing you are allowed to see came back"
 * is the difference between an onboarding screen and a bug.
 */
export function ensureCatalog() {
  if (!isSupabaseConfigured || !supabase) return Promise.resolve(false)
  const id = getBusinessId()
  if (!id) return Promise.resolve(false)
  if (loadedFor === id) return Promise.resolve(true)
  if (loading) return loading

  loading = loadFromDb(id)
    .then((result) => {
      if (!result) {
        syncFailure = 'The catalog could not be read.'
        return false
      }
      if (result.message) {
        syncFailure = result.message
        return false
      }
      catalog = result.products
      ledger = result.ledger
      // Both counters have to clear the highest id the table handed out, or the
      // next local row is created with an id something already has.
      sequence = Math.max(0, ...catalog.map((row) => row.id)) + 1
      movementSequence = Math.max(0, ...ledger.map((row) => row.id)) + 1
      catalogOrigin = 'supabase'
      loadedFor = id
      syncFailure = result.warning ?? null
      return true
    })
    .finally(() => {
      loading = null
    })

  return loading
}

/**
 * Drops the guess and reads the catalog off the table again.
 *
 * Needed when the database completes a write on its own: renaming a category is
 * filed by `products_category_per_business`, which is ON UPDATE CASCADE, so the
 * SKUs follow the new name in the table without an UPDATE ever leaving this
 * browser. The in-memory catalog is a copy either way, so after such a write the
 * copy is thrown away rather than patched by hand — one round trip and the page
 * is holding what the table holds.
 */
export function resyncCatalog() {
  loadedFor = null
  loading = null
  return ensureCatalog()
}

// ---- Writes: PostgreSQL --------------------------------------------------
//
// These run through the two doors the database already has: an insert that never
// carries a quantity, and post_stock_movement() for every figure that lands on
// the shelf. No products.quantity is written with an UPDATE anywhere below, so
// "an on-hand number has a dated, attributed reason behind it" stays a property
// of the table rather than only of the demo register.

/** True when the table — not mockData — is behind the screen. */
function isLive() {
  return catalogOrigin === 'supabase' && Boolean(supabase)
}

function dbProblem(error, subject) {
  return new Error(`${subject} was refused by the workspace: ${error.message}`)
}

/**
 * Editable product columns. `quantity` is absent on purpose and not optional
 * either way: the column defaults to zero on insert, and guard_product_write()
 * refuses an update that moves it from anything lacking stock.record. Letting a
 * caller push a figure through here would put stock on the shelf with no ledger
 * entry, which is the one thing this schema was built to make impossible.
 */
function toDbProduct(record) {
  return {
    sku: record.sku,
    name: record.name,
    variant: record.variant,
    description: record.description,
    category: record.category,
    warehouse: record.warehouse,
    reorder_point: record.reorderPoint ?? null,
    cost_price: record.costPrice,
    selling_price: record.sellingPrice,
    image: record.image,
  }
}

/**
 * Calls post_stock_movement() and returns the movement as the app reads it.
 *
 * The function is security INVOKER, so it executes under row level security as
 * the signed-in member: it can only reach this tenant's products, and it refuses
 * anybody without the stock.record capability. Routing writes through it rather
 * than issuing an UPDATE from here is what makes the policies apply to writes
 * and not merely to reads.
 */
async function postMovementRpc(params, subject) {
  const { data, error } = await supabase.rpc('post_stock_movement', params)
  if (error) throw new Error(`${subject}: ${error.message}`)
  return fromDbMovement(data)
}

async function createProductOnDb(input) {
  const record = toRecord(input)
  const { data, error } = await supabase
    .from('products')
    .insert({ business_id: getBusinessId(), ...toDbProduct(record) })
    .select('*')
    .single()
  if (error) throw dbProblem(error, record.sku)

  let row = fromDbProduct(data)
  let entry = null

  // Two statements, deliberately in this order. If the movement is refused the
  // SKU is left at zero, which is a consistent shelf rather than a phantom one:
  // the table says nothing the ledger does not, and the reason can be posted
  // again from the movements page. The reverse order would have put units on the
  // shelf with no row to explain them and no product to attach them to.
  if (record.quantity > 0) {
    entry = await postMovementRpc(
      {
        p_product_id: row.id,
        p_type: 'in',
        p_quantity: record.quantity,
        p_reason: 'Opening balance, SKU added to the catalog',
        p_location: record.warehouse,
        p_is_system: true,
      },
      `${row.sku} was created at zero stock, but its opening balance of ${record.quantity} was refused`,
    )
    row = normalize({ ...row, quantity: entry.newQuantity })
    movementSequence = Math.max(movementSequence, entry.id + 1)
  }

  catalog = [row, ...catalog]
  // The identity comes from the database, so the local counter only has to stay
  // clear of it rather than predict it.
  sequence = Math.max(sequence, row.id + 1)

  if (entry) announceStockMovement({ ...entry }, row)
  return snapshot(row)
}

async function updateProductOnDb(existing, input) {
  const businessId = existing.businessId ?? getBusinessId()
  const payload = toDbProduct(toRecord(input))
  // Stamped here rather than left to a trigger so the row's own updated_at and
  // the figure the page shows cannot disagree about a write that half landed.
  payload.updated_at = new Date().toISOString()

  const { data, error } = await supabase
    .from('products')
    .update(payload)
    .eq('id', existing.id)
    .eq('business_id', businessId)
    .select('*')
    .single()
  if (error) throw dbProblem(error, existing.sku)

  const row = fromDbProduct(data)
  catalog = catalog.map((item) => (item.id === row.id ? row : item))
  return snapshot(row)
}

/**
 * Writes stock off, then removes the row, one SKU at a time.
 *
 * The order is forced: post_stock_movement() locks the product, so once the row
 * is gone the units would leave the valuation with nothing recording them. The
 * movement outlives the product because stock_movements.product_id is
 * on delete set null while sku and product_name are snapshots on the row — the
 * ledger is history, and history does not get rewritten by a deletion.
 *
 * A SKU that fails either step is left in place and named in the report, rather
 * than the batch being assumed to have gone through.
 */
async function deleteProductsOnDb(removed, reason) {
  const gone = []
  const posted = []
  const failures = []

  for (const row of removed) {
    let entry = null
    if (row.quantity > 0) {
      try {
        entry = await postMovementRpc(
          {
            p_product_id: row.id,
            p_type: 'out',
            p_quantity: row.quantity,
            p_reason: reason,
            p_location: row.warehouse,
            p_is_system: true,
          },
          `${row.sku} could not be written off, so it was left in the catalog`,
        )
      } catch (error) {
        failures.push(error.message)
        continue
      }
    }

    const { error } = await supabase
      .from('products')
      .delete()
      .eq('id', row.id)
      .eq('business_id', row.businessId ?? getBusinessId())
    if (error) {
      failures.push(`${row.sku} is still in the catalog: ${error.message}`)
      continue
    }

    gone.push(row)
    if (entry) posted.push(entry)
  }

  // Nothing landed but something was refused: that is a failure, not a report
  // saying zero products were deleted as if that had been the plan.
  if (gone.length === 0 && failures.length > 0) throw new Error(failures.join(' '))

  const ids = new Set(gone.map((row) => row.id))
  catalog = catalog.filter((row) => !ids.has(row.id))
  ledger = ledger.map((row) => (ids.has(row.productId) ? { ...row, productId: null } : row))

  let units = 0
  posted.forEach((entry) => {
    ledger = [entry, ...ledger]
    movementSequence = Math.max(movementSequence, entry.id + 1)
    units += Math.abs(entry.delta)
    // The product argument is null because the row is gone, which is what the
    // demo path does too: the alert fires off the movement, not off a catalog row.
    announceStockMovement({ ...entry }, null)
  })

  return {
    deleted: gone.length,
    skus: gone.map((row) => row.sku),
    writtenOff: units,
    entries: posted.length,
    failures,
  }
}

async function moveProductsOnDb(from, target) {
  const { data, error } = await supabase
    .from('products')
    .update({ category: target, updated_at: new Date().toISOString() })
    .eq('category', from)
    .eq('business_id', getBusinessId())
    .select('*')
  if (error) throw dbProblem(error, `Moving products to ${target}`)

  const moved = (data ?? []).map(fromDbProduct)
  const byId = new Map(moved.map((row) => [row.id, row]))
  catalog = catalog.map((row) => byId.get(row.id) ?? row)
  return { moved: moved.length, skus: moved.map((row) => row.sku) }
}

/**
 * Posts one movement through post_stock_movement().
 *
 * What comes back is the truth rather than what the plan predicted: the function
 * locks the product, re-reads the balance under that lock and works out the delta
 * itself, so two pages posting the same SKU at once are settled by the database
 * instead of by whichever browser guessed first. The local register is rebuilt
 * from the returned row, and the reference is generated server-side unless the
 * counter wrote one by hand.
 */
async function postStockMovementOnDb(plan) {
  const { movement, spec, product } = plan
  const { data, error } = await supabase.rpc('post_stock_movement', {
    p_product_id: product.id,
    p_type: movement.type,
    p_quantity: plan.quantity,
    p_direction: movement.direction ?? null,
    p_reason: plan.reason,
    p_location: plan.location,
    p_from_location: plan.fromLocation,
    p_to_location: plan.toLocation,
    p_reference: String(movement.reference ?? '').trim() || null,
    p_reverses: movement.reverses ?? null,
    p_is_system: Boolean(movement.system),
  })
  if (error)
    throw new StockChangeError(
      { quantity: error.message },
      `The ledger refused the movement: ${error.message}`,
    )

  const entry = fromDbMovement(data)
  ledger = [entry, ...ledger]
  movementSequence = Math.max(movementSequence, entry.id + 1)

  const now = new Date()
  catalog = catalog.map((item) =>
    item.id === product.id
      ? normalize({
          ...item,
          quantity: entry.newQuantity,
          warehouse: spec.moves ? plan.toLocation : item.warehouse,
          modifiedTime: timeLabel(now),
          modifiedDate: dayLabel(now),
        })
      : item,
  )

  const result = {
    movement: { ...entry },
    product: snapshot(catalog.find((item) => item.id === product.id)),
  }
  // Last, as always: the balance and the audit row are both on file before the
  // alert subscribers hear about it, so a low-stock notice cannot quote a figure
  // the shelf has not reached yet.
  announceStockMovement(result.movement, result.product)
  return result
}

// ---- Reads ---------------------------------------------------------------

/**
 * The catalog plus everything the page derives around it: filter facets,
 * sell-through per SKU and each SKU's last ledger entries.
 */
export async function fetchProducts({ days = 30 } = {}) {
  await ensureCatalog()
  // Facets and validation both ask the category master, which is the table's now.
  await primeCategories()
  const now = new Date()
  const names = getCategoryNames()
  const inUse = [...new Set(catalog.map((row) => row.category))]
  return read({
    rows: catalog.map(snapshot),
    facets: {
      // The category master wins over "categories in use" so a new SKU can be
      // filed under a category that has not sold anything yet.
      categories: [...new Set([...names, ...inUse])],
      warehouses: [...new Set([...catalog.map((row) => row.warehouse), ...warehouses.map((w) => w.name)])].sort(),
    },
    insights: deriveInsights(days, now),
    ledger: deriveLedger(4),
    // The same convention the Team and Settings pages already keep: the screen
    // states which register it is reading instead of leaving the reader to infer
    // it from figures that look right either way, since the seed was generated
    // from mockData and agrees with it to the cent.
    persistedIn: isSupabaseConfigured ? 'PostgreSQL' : 'this browser',
    source: catalogOrigin,
    syncFailure,
  })
}

/**
 * Sell-through inside a window, with the equally long window before it as the
 * comparison. Both counts come back so a caller can quote a change without
 * inventing one.
 */
export function deriveInsights(days = 30, now = new Date()) {
  const currentStart = startOfDay(now).getTime() - (days - 1) * DAY_MS
  const priorStart = currentStart - days * DAY_MS
  const end = startOfDay(now).getTime() + DAY_MS
  const tally = new Map()

  getSaleRecords()
    .filter((order) => order.status !== 'refunded')
    .forEach((order) => {
      const time = parseDate(order.date, now)?.getTime()
      if (!time) return
      const inCurrent = time >= currentStart && time < end
      const inPrior = time >= priorStart && time < currentStart
      if (!inCurrent && !inPrior) return

      ;(order.lines ?? []).forEach((line) => {
        const entry =
          tally.get(line.sku) ??
          { sold: 0, priorSold: 0, revenue: 0, orders: 0, lastSold: null, at: 0 }
        if (inCurrent) {
          entry.sold += line.qty
          entry.revenue = round(entry.revenue + line.qty * (line.price ?? 0))
          entry.orders += 1
        }
        if (inPrior) entry.priorSold += line.qty
        if (time > entry.at) {
          entry.at = time
          entry.lastSold = order.date
        }
        tally.set(line.sku, entry)
      })
    })

  return Object.fromEntries(tally)
}

/** Recent stock ledger rows per SKU, newest first. */
export function deriveLedger(limit = 4, now = new Date()) {
  const grouped = new Map()
  ledger.forEach((entry) => {
    const list = grouped.get(entry.sku) ?? []
    // Copies: a page may decorate a row for display, and the ledger stays theirs.
    list.push({ ...entry })
    grouped.set(entry.sku, list)
  })

  const result = {}
  grouped.forEach((list, sku) => {
    result[sku] = list
      .slice()
      .sort((a, b) => (parseDate(b.at, now) ?? 0) - (parseDate(a.at, now) ?? 0))
      .slice(0, limit)
  })
  return result
}

// ---- Writes --------------------------------------------------------------

export async function createProduct(input) {
  const errors = validateProduct(input)
  if (Object.keys(errors).length > 0) throw new ProductValidationError(errors)
  if (isLive()) return createProductOnDb(input)

  return write(() => {
    const now = new Date()
    const record = toRecord(input)
    const row = normalize({
      ...record,
      id: sequence++,
      variants: 0,
      status: stockStatusOf(record.quantity, record.reorderPoint),
      modifiedTime: timeLabel(now),
      modifiedDate: dayLabel(now),
      addedDate: dayLabel(now),
    })

    catalog = [row, ...catalog]

    // An opening balance is a stock change, so it is a movement record too —
    // stamped by the system rather than typed by the counter.
    recordCatalogEvent('in', row, 'Opening balance, SKU added to the catalog', {
      previousQuantity: 0,
      newQuantity: record.quantity,
    })

    return snapshot(row)
  })
}

export async function updateProduct(id, input) {
  const existing = catalog.find((row) => row.id === id)
  if (!existing) throw new Error('That product is no longer in the catalog')

  const errors = validateProduct(input, { excludingId: id })
  // Quantity is not an editable product field: it only moves through the
  // ledger, so every change keeps a reason, a user and a timestamp. Refusing it
  // here gives the form a field error; guard_product_write() gives the same
  // refusal a second time on the way into the table.
  const requested = Number(input.quantity)
  if (
    !errors.quantity &&
    hasValue(input.quantity) &&
    Number.isFinite(requested) &&
    requested !== existing.quantity
  ) {
    errors.quantity = `On hand is ${existing.quantity}. Stock changes only through a recorded movement.`
  }
  if (Object.keys(errors).length > 0) throw new ProductValidationError(errors)

  if (isLive()) return updateProductOnDb(existing, input)

  return write(() => {
    const record = toRecord(input)
    const row = normalize({
      ...existing,
      ...record,
      quantity: existing.quantity,
      status: stockStatusOf(existing.quantity, record.reorderPoint),
      modifiedTime: timeLabel(new Date()),
      modifiedDate: dayLabel(new Date()),
    })

    catalog = catalog.map((item) => (item.id === id ? row : item))
    return snapshot(row)
  })
}

export async function deleteProducts(ids) {
  const targets = new Set(ids)
  if (isLive())
    return deleteProductsOnDb(
      catalog.filter((row) => targets.has(row.id)),
      'Written off, SKU deleted from the catalog',
    )

  return write(() => {
    const removed = catalog.filter((row) => targets.has(row.id))
    if (removed.length === 0) throw new Error('Those products have already been deleted')
    catalog = catalog.filter((row) => !targets.has(row.id))

    // Deleting a stocked SKU removes stock, so the units are written off in the
    // ledger instead of quietly vanishing from the valuation.
    const writeOff = writeOffStock(
      removed,
      'Written off, SKU deleted from the catalog',
    )

    return {
      deleted: removed.length,
      skus: removed.map((row) => row.sku),
      ...writeOff,
    }
  })
}

// ---- Category-facing writes ----------------------------------------------

/** Live rows filed under a category name. */
export function listProductsByCategory(name) {
  return catalog.filter((row) => row.category === name).map(snapshot)
}

export function countProductsByCategory(name) {
  return catalog.filter((row) => row.category === name).length
}

/**
 * Re-files every product in `from` under `to`. Used by a category rename and by
 * the "move products" deletion strategy, so a category can never leave products
 * pointing at a name that no longer exists.
 */
export async function moveProductsByCategory({ from, to }) {
  const target = String(to ?? '').trim()
  if (!target) throw new Error('Choose the category to move products into')
  if (target === from) throw new Error('Choose a different category')
  if (isLive()) return moveProductsOnDb(from, target)

  return write(() => {
    const moved = catalog.filter((row) => row.category === from)
    const now = new Date()
    catalog = catalog.map((row) =>
      row.category === from
        ? normalize({
            ...row,
            category: target,
            modifiedTime: timeLabel(now),
            modifiedDate: dayLabel(now),
          })
        : row,
    )
    return { moved: moved.length, skus: moved.map((row) => row.sku) }
  })
}

/** Removes every product filed under `name` — the explicit deletion strategy. */
export async function deleteProductsByCategory(name) {
  if (isLive())
    return deleteProductsOnDb(
      catalog.filter((row) => row.category === name),
      `Written off, category ${name} deleted with its products`,
    )

  return write(() => {
    const removed = catalog.filter((row) => row.category === name)
    catalog = catalog.filter((row) => row.category !== name)
    const writeOff = writeOffStock(
      removed,
      `Written off, category ${name} deleted with its products`,
    )
    return {
      deleted: removed.length,
      skus: removed.map((row) => row.sku),
      ...writeOff,
    }
  })
}

// ---- Catalog maths -------------------------------------------------------

/**
 * Totals for the products page header. Every figure is summed from the rows the
 * caller can see, so the cards and the table can never disagree.
 */
export function summarizeProducts(rows = catalog, { days = 30, now = new Date() } = {}) {
  const units = rows.reduce((sum, row) => sum + row.quantity, 0)
  const costValue = round(rows.reduce((sum, row) => sum + row.quantity * row.costPrice, 0))
  const retailValue = round(rows.reduce((sum, row) => sum + row.quantity * row.sellingPrice, 0))
  const low = rows.filter((row) => row.status === 'low')
  const out = rows.filter((row) => row.status === 'out')
  const windowStart = startOfDay(now).getTime() - (days - 1) * DAY_MS

  // Units needed to bring every SKU back to its own threshold.
  const gap = rows.reduce(
    (sum, row) => sum + Math.max(0, (row.reorderPoint || 0) - row.quantity),
    0,
  )
  const gapValue = round(
    rows.reduce(
      (sum, row) => sum + Math.max(0, (row.reorderPoint || 0) - row.quantity) * row.costPrice,
      0,
    ),
  )
  const addedRecent = rows.filter((row) => {
    const time = parseDate(row.addedDate ?? row.modifiedDate, now)?.getTime()
    return time && time >= windowStart
  }).length

  return {
    skus: rows.length,
    categories: new Set(rows.map((row) => row.category)).size,
    units,
    costValue,
    retailValue,
    margin: retailValue > 0 ? round(((retailValue - costValue) / retailValue) * 100, 1) : 0,
    low: low.length,
    lowValue: round(low.reduce((sum, row) => sum + row.quantity * row.costPrice, 0)),
    out: out.length,
    gap,
    gapValue,
    addedRecent,
    threshold: stockThreshold,
  }
}
