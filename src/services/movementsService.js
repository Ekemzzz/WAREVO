// ---------------------------------------------------------------------------
// Stock movement data access.
//
// The ledger is append-only. This module is the page-facing API over it: it
// turns what a counter asks for into a validated movement row, hands the numbers
// to productsService (which owns the rows and applies the balance in the same
// call), and answers the questions the movements page asks — filter facets,
// per-type totals, one entry's detail, and the reversal of an entry that was
// wrong.
//
// There is deliberately no updateMovement() or deleteMovement(). A quantity may
// only change through a movement, and a movement that was recorded wrongly is
// corrected by reverseMovement(): a new row that says which entry it cancels.
//
// The dependency runs one way — movementsService reads productsService, never the
// other way round.
// ---------------------------------------------------------------------------

import { teamMembers, warehouses } from '@/data/mockData'
import {
  ensureCatalog,
  findMovement,
  getCatalog,
  getLedger,
  hasMovementRef,
  postStockMovement,
} from '@/services/productsService'
import { getCurrentBusiness, getCurrentUser, requireBusiness } from '@/services/sessionService'
import { DATE_RANGES, parseDate, rangeWindow, withinWindow } from '@/utils/date'
import {
  DIRECTION_DOWN,
  DIRECTION_UP,
  MOVEMENT_TYPES,
  MOVEMENT_TYPE_LIST,
  isTransfer,
  locationOf,
  projectStockChange,
  reversalOf,
} from '@/utils/movements'

const READ_LATENCY_MS = 500
const WRITE_LATENCY_MS = 650

export { MOVEMENT_TYPES, MOVEMENT_TYPE_LIST, DIRECTION_DOWN, DIRECTION_UP }

/** A rejected movement carries field errors so the form can show them inline. */
export class MovementValidationError extends Error {
  constructor(fields) {
    super('Some fields need attention')
    this.name = 'MovementValidationError'
    this.fields = fields
  }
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

// ---- Options the form needs ---------------------------------------------

/**
 * Products with their live on-hand figure, newest SKU first. The movement form
 * reads from here so the "38 → 45" preview it shows is the same number the
 * service will post against.
 */
export function projectMovementProduct(row) {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    category: row.category,
    quantity: row.quantity,
    location: locationOf(row.warehouse),
    warehouse: row.warehouse,
    status: row.status,
    // So a movement can quote the money it moved, not just the units.
    costPrice: row.costPrice,
    image: row.image ?? '',
  }
}

export function getMovementProducts() {
  return getCatalog()
    .map(projectMovementProduct)
    .sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * The warehouse list this build ships with — demo constants, not a register anybody
 * manages on screen (Settings has no locations yet). Stock transfers are recorded
 * against these; the catalog still keeps one home location per SKU until the Supabase
 * step gives every SKU a balance per location.
 */
export function getLocationOptions() {
  return warehouses.map((warehouse) => ({
    id: warehouse.id,
    name: warehouse.name,
    code: warehouse.code,
    address: warehouse.location,
    status: warehouse.status,
    active: warehouse.status === 'active',
  }))
}

/** Who may be named as responsible. The session user is always first. */
export function getUserOptions() {
  const me = getCurrentUser()?.name
  const names = [me, ...teamMembers.map((member) => member.name)].filter(Boolean)
  return [...new Set(names)]
}

// ---- Validation ----------------------------------------------------------

/**
 * Field rules for the movement form. Returns `{}` when the entry can be posted.
 * `rows` defaults to the live catalog so the balance check runs against the
 * number the ledger is about to change.
 */
export function validateMovement(input, { rows = getCatalog() } = {}) {
  const errors = {}
  const type = input.type
  const spec = MOVEMENT_TYPES[type]

  if (!type) errors.type = 'Pick a movement type'
  else if (!spec) errors.type = 'That movement type is not one of ours'

  const product = rows.find((row) => row.id === Number(input.productId))
  if (!input.productId) errors.productId = 'Pick the product this movement is for'
  else if (!product) errors.productId = 'That product is not in the catalog'

  const quantity = Number(input.quantity)
  if (!String(input.quantity ?? '').trim() || !Number.isInteger(quantity) || quantity <= 0)
    errors.quantity = 'Enter a whole number of units above zero'

  if (!String(input.reason ?? '').trim())
    errors.reason = 'A reason is required, this is the audit trail'

  if (spec?.signed && input.direction !== DIRECTION_UP && input.direction !== DIRECTION_DOWN)
    errors.direction = 'Say whether the count found more or fewer units'

  if (spec?.moves) {
    const from = String(input.fromLocation ?? '').trim()
    const to = String(input.toLocation ?? '').trim()
    if (!from) errors.fromLocation = 'Pick where the stock is leaving from'
    if (!to) errors.toLocation = 'Pick where the stock is going to'
    else if (to === from) errors.toLocation = 'Choose a destination other than the source'
    else if (!getLocationOptions().some((option) => option.name === to))
      errors.toLocation = 'That location is not in the warehouse list'
    if (from && product && locationOf(product.warehouse) !== from)
      errors.fromLocation = `${product.sku} sits at ${locationOf(product.warehouse)}, not ${from}`
  }

  const reference = String(input.reference ?? '').trim()
  if (reference && hasMovementRef(reference))
    errors.reference = `${reference} is already used by another movement`

  // The floor check needs a real quantity and a known balance.
  if (!errors.quantity && !errors.productId && spec) {
    const projection = projectStockChange({
      type,
      quantity,
      direction: input.direction,
      current: product?.quantity ?? 0,
    })
    if (projection.breachesFloor) {
      errors.quantity = `Only ${product.quantity} on hand, ${Math.abs(
        projection.delta,
      )} units would take ${product.sku} below zero`
    }
  }

  return errors
}

// ---- Writes --------------------------------------------------------------

/**
 * Posts one movement: validates, lets productsService apply the balance and
 * write the row, and resolves with both so the page can report the new figure.
 * Rejects with `fields` when the entry is refused, exactly like a form error.
 */
export function recordMovement(input) {
  return write(() => {
    requireBusiness()
    const errors = validateMovement(input)
    if (Object.keys(errors).length > 0) throw new MovementValidationError(errors)

    const product = getCatalog().find((row) => row.id === Number(input.productId))
    const { movement, product: updated } = postStockMovement({
      ...input,
      productId: product.id,
      reference: input.reference,
      user: input.user,
    })
    return {
      movement: { ...snapshot(movement), locations: locationLabels(movement) },
      product: projectMovementProduct(updated),
    }
  })
}

/**
 * Corrects a posted entry by adding the opposite one. `reason` defaults to a
 * sentence naming the entry being reversed, and the new row carries
 * `reverses` so the ledger shows the pair.
 *
 * System entries are excluded: they describe a catalog event (an opening
 * balance, a write-off), so the way to correct one is the catalog itself —
 * deleting the SKU writes its stock off, and re-adding it opens a fresh balance.
 */
export function reverseMovement(id, { reason } = {}) {
  return write(() => {
    requireBusiness()
    const row = findMovement(id)
    if (!row) throw new Error('That movement is no longer in the ledger')
    if (row.system)
      throw new Error(
        `${row.ref} was stamped by the catalog, so it is not reversed by hand. ${row.sku} is corrected in the Products page.`,
      )

    const plan = reversalOf(row)
    if (!plan) throw new Error(`${row.type} movements cannot be reversed`)

    const transfer = plan.swapLocations
    // A seeded entry names its SKU but carries no productId, so an id lookup on its
    // own cannot find the row the correction has to be posted against.
    const product =
      getCatalog().find((item) => item.id === row.productId) ??
      getCatalog().find((item) => item.sku === row.sku)
    if (!product)
      throw new Error(
        `${row.sku} is no longer in the catalog, so ${row.ref} cannot be reversed`,
      )

    const { movement } = postStockMovement({
      type: plan.type,
      productId: product.id,
      quantity: row.quantity,
      direction: plan.direction === 'neutral' ? null : plan.direction,
      reason:
        String(reason ?? '').trim() ||
        `Reversal of ${row.ref}, the original entry stands in the ledger`,
      fromLocation: transfer ? row.toLocation : null,
      toLocation: transfer ? row.fromLocation : null,
      reverses: row.ref,
      user: getCurrentUser()?.name,
    })
    return snapshot(movement)
  })
}

// ---- Reads ---------------------------------------------------------------

/**
 * Attaches the product photo and category to a ledger row.
 *
 * The ledger names its product in text (`product`, `sku`) and does not carry the
 * picture, so the table would fall back to initials. Joined on `sku` rather than
 * `productId`: every seeded row has `productId: null`, so an id join silently
 * resolves nothing. A SKU that has since left the catalog keeps its initials tile.
 */
function withProductVisuals(rows, products) {
  const bySku = new Map(products.map((product) => [product.sku, product]))
  return rows.map((row) => {
    const product = bySku.get(row.sku)
    return {
      ...row,
      category: product?.category ?? row.category ?? '',
      image: product?.image ?? '',
    }
  })
}

/** The whole ledger, newest first, plus the facets the toolbar offers. */
export async function fetchMovements() {
  // The ledger and the catalog are one register in productsService, so this call
  // is what pulls both from the table for the movements page.
  await ensureCatalog()
  const products = getMovementProducts()
  const rows = withProductVisuals(getLedger(), products)
  return read({
    rows,
    products,
    facets: {
      products: products.map((row) => ({ value: String(row.id), label: `${row.sku}, ${row.name}` })),
      users: [...new Set(rows.map((row) => row.user))].sort(),
      locations: [...new Set(rows.flatMap(locationLabels))].sort(),
      types: MOVEMENT_TYPE_LIST.map((spec) => ({ value: spec.value, label: spec.label })),
    },
    // The figure the form previews against, so it cannot drift from the catalog.
    productById: Object.fromEntries(products.map((row) => [row.id, row])),
    // The session signs every entry, so the page quotes it instead of inventing one.
    me: getCurrentUser()?.name ?? '',
    myRole: getCurrentUser()?.role ?? '',
    business: getCurrentBusiness()?.name ?? null,
    users: getUserOptions(),
    locations: getLocationOptions(),
  })
}

export function getMovement(id) {
  const row = findMovement(id)
  return row ? snapshot(row) : null
}

/** Every movement posted against one SKU, newest first. */
export function getMovementsForProduct(sku) {
  return getLedger().filter((row) => row.sku === sku)
}

/** Both ends of a transfer, or the single location a movement happened at. */
export function locationLabels(row) {
  if (isTransfer(row.type))
    return [row.fromLocation, row.toLocation].filter(Boolean)
  return [row.fromLocation || locationOf(row.location)].filter(Boolean)
}

/**
 * Date filter. The presets and the window maths live in src/utils/date.js so a
 * chip means the same length of time on every list page; `withinRange` is the
 * row-shaped call the ledger makes.
 */
export { DATE_RANGES, rangeWindow }

export const withinRange = (row, window) => withinWindow(row?.at, window)

// ---- Ledger maths --------------------------------------------------------

/**
 * Totals for the page header. Every figure is summed from the rows handed in, so
 * the cards and the table can never disagree, and no comparison is invented.
 */
export function summarizeMovements(rows = getLedger(), now = new Date()) {
  const unitsIn = rows
    .filter((row) => row.delta > 0)
    .reduce((sum, row) => sum + row.delta, 0)
  const unitsOut = rows
    .filter((row) => row.delta < 0)
    .reduce((sum, row) => sum - row.delta, 0)
  const byType = MOVEMENT_TYPE_LIST.reduce((acc, spec) => {
    const mine = rows.filter((row) => row.type === spec.value)
    acc[spec.value] = {
      count: mine.length,
      units: mine.reduce((sum, row) => sum + row.quantity, 0),
    }
    return acc
  }, {})

  const timestamps = rows
    .map((row) => parseDate(row.at, now)?.getTime())
    .filter(Boolean)
  const transfers = rows.filter((row) => isTransfer(row.type))

  return {
    entries: rows.length,
    skus: new Set(rows.map((row) => row.sku)).size,
    unitsIn,
    unitsOut,
    net: unitsIn - unitsOut,
    byType,
    locations: new Set(transfers.flatMap(locationLabels)).size,
    systemRows: rows.filter((row) => row.system).length,
    lastAt: timestamps.length ? Math.max(...timestamps) : null,
    oldestAt: timestamps.length ? Math.min(...timestamps) : null,
  }
}

/** Per-type unit totals for one SKU, to answer "where did 40 units go?". */
export function summarizeProductLedger(sku, now = new Date()) {
  const rows = getMovementsForProduct(sku)
  return {
    entries: rows.length,
    ...summarizeMovements(rows, now),
  }
}