// ---------------------------------------------------------------------------
// Dashboard data access.
//
// This module is the seam the Supabase step fills in: the page asks for a
// snapshot for one date range and gets plain numbers back. Today they are
// derived from the demo records in src/data/mockData.js; later the same shapes
// come from COUNT/SUM aggregates with GROUP BY, so no component changes.
//
// Nothing here formats for display — the page turns numbers into currency,
// percentages and delta pills, and no component owns a figure of its own.
// ---------------------------------------------------------------------------

import { LOW_STOCK_THRESHOLD, categoryColors, recentActivities } from '@/data/mockData'
import { ensureCatalog, getCatalog, getLedger, getSaleRecords } from '@/services/productsService'
import { ensurePurchases, getPurchases, supplierBySku } from '@/services/purchasesService'
import { ensureSales } from '@/services/salesService'
import { parseDate, startOfDay } from '@/utils/date'

const DAY_MS = 24 * 60 * 60 * 1000

/** Ranges offered by the dashboard filter. */
export const dateRanges = [
  { value: '7', label: '7 days', days: 7 },
  { value: '30', label: '30 days', days: 30 },
  { value: '90', label: '90 days', days: 90 },
  { value: '365', label: '12 months', days: 365 },
]

/**
 * Resolve a range value. The dashboard uses the presets above; other pages
 * (Reports) may pass any day count, so an unknown value becomes a range.
 */
export function resolveDateRange(rangeValue = '30') {
  const preset = dateRanges.find((item) => item.value === String(rangeValue))
  if (preset) return preset
  const days = Number(rangeValue)
  if (!Number.isFinite(days) || days <= 0) return dateRanges[1]
  return { value: String(days), label: days >= 365 ? '12 months' : `${days} days`, days }
}

/** Simulated round-trip so loading, empty and error states are real. */
const LATENCY_MS = 650

const sum = (rows, value) => rows.reduce((total, row) => total + value(row), 0)
const round = (value, digits = 2) => Number((value ?? 0).toFixed(digits))
const pctDelta = (current, previous) =>
  previous > 0 ? round(((current - previous) / previous) * 100, 1) : null
const toDate = (value) => parseDate(value)

const shortDay = (date) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date)
const monthShort = (date) => new Intl.DateTimeFormat('en-US', { month: 'short' }).format(date)
const fullDate = (date) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date)

const revenueOf = (rows) => round(sum(rows, (order) => order.total))
// An invoice filed here carries `units`; the demo history carries `items`. Either
// way the figure is the line quantities, so a count never depends on which one the
// row happens to have.
const unitsOf = (rows) => sum(rows, (order) => order.units ?? order.items ?? lineQty(order))
const lineQty = (row) => sum(row.lines ?? [], (line) => line.qty)
const receivedOf = (rows) =>
  sum(rows, (order) => Math.trunc(order.receivedUnits ?? order.receivedQty ?? 0))

// ---- Windowing -----------------------------------------------------------

/** Rows whose timestamp `key` falls in [since, until). Falls back to added/modified dates. */
function between(rows, key, since, until) {
  return rows.filter((row) => {
    const date = toDate(row[key] ?? row.addedDate ?? row.modifiedDate)
    return date && date.getTime() >= since && date.getTime() < until
  })
}

const windowStart = (days, now) => startOfDay(now).getTime() - (days - 1) * DAY_MS

/**
 * Chart axis: daily buckets for short ranges, calendar-month buckets for
 * longer ones. Both are clamped to the KPI window, so summing the axis always
 * reproduces the headline figures instead of drifting away from them.
 * Empty buckets are kept so the axis never collapses.
 */
function makeBuckets(days, now) {
  const since = windowStart(days, now)
  const until = startOfDay(now).getTime() + DAY_MS

  if (days <= 45) {
    return Array.from({ length: days }, (_, index) => {
      const start = since + index * DAY_MS
      return { label: shortDay(new Date(start)), since: start, until: Math.min(start + DAY_MS, until) }
    })
  }

  const lastYear = new Date(until - DAY_MS).getFullYear()
  const cursor = new Date(since)
  cursor.setDate(1)
  cursor.setHours(0, 0, 0, 0)

  const buckets = []
  while (cursor.getTime() < until && buckets.length < 14) {
    const nextMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
    buckets.push({
      // Show the year only where the axis crosses into an earlier one,
      // so a 12-month view reads Dec ’25, Jan, Feb … Dec.
      label:
        cursor.getFullYear() === lastYear
          ? monthShort(cursor)
          : `${monthShort(cursor)} ’${String(cursor.getFullYear()).slice(2)}`,
      since: Math.max(cursor.getTime(), since),
      until: Math.min(nextMonth.getTime(), until),
    })
    cursor.setMonth(cursor.getMonth() + 1)
  }

  return buckets
}

/** Group rows onto pre-built buckets and reduce each group into chart fields. */
function bucketize(rows, key, buckets, reducer) {
  const dated = rows
    .map((row) => ({ row, time: toDate(row[key] ?? row.addedDate ?? row.modifiedDate)?.getTime() }))
    .filter((entry) => entry.time)

  return buckets.map((bucket) => ({
    label: bucket.label,
    ...reducer(
      dated.filter((entry) => entry.time >= bucket.since && entry.time < bucket.until).map((entry) => entry.row),
    ),
  }))
}

// ---- Derivations ---------------------------------------------------------

/**
 * Invoices worth counting: a refund is stock that came back and money that went
 * back, so it never appears as revenue.
 *
 * These read the *register*, not the demo file — productsService hands over whatever
 * salesService is currently holding. A sale recorded on the Sales page therefore
 * moves the dashboard, the sell-through figure on Products and the movement ledger at
 * once, with no refresh anywhere.
 */
function saleRecords() {
  return getSaleRecords().filter((order) => order.status !== 'refunded')
}

/**
 * Orders worth counting, straight off the purchases register: a cancelled PO stops
 * contributing future deliveries, but what it already received stays on the shelf and in
 * the figures. An order raised on the Purchases page therefore moves this dashboard, the
 * supplier read-back on the low-stock card and the movement ledger at once.
 *
 * `landedAt` is added for the movement series: the day the goods came in is what belongs
 * on a stock-in line, and where the history never recorded one, the order date stands in.
 */
function purchaseRecords() {
  return getPurchases()
    .filter((order) => order.status !== 'cancelled')
    .map((order) => ({ ...order, landedAt: order.receivedAt ?? order.orderedAt }))
}

function deriveKpis(days, now) {
  // Read the live catalog, so a product added on the Products page is counted
  // here without a reload of the demo dataset.
  const products = getCatalog()
  const since = windowStart(days, now)
  const until = startOfDay(now).getTime() + DAY_MS
  const priorSince = since - days * DAY_MS

  const paidSales = saleRecords()
  const livePurchases = purchaseRecords()

  const currentSales = between(paidSales, 'date', since, until)
  const priorSales = between(paidSales, 'date', priorSince, since)
  const currentPurchases = between(livePurchases, 'orderedAt', since, until)
  const priorPurchases = between(livePurchases, 'orderedAt', priorSince, since)

  const lowStock = products.filter((product) => product.quantity > 0 && product.quantity <= LOW_STOCK_THRESHOLD)
  const outOfStock = products.filter((product) => product.quantity === 0)

  return {
    totalProducts: products.length,
    productsAdded: between(products, 'addedDate', since, until).length,
    categories: new Set(products.map((product) => product.category)).size,
    unitsOnHand: sum(products, (product) => product.quantity),
    inventoryValue: round(sum(products, (product) => product.quantity * product.costPrice)),
    retailValue: round(sum(products, (product) => product.quantity * product.sellingPrice)),
    lowStock: lowStock.length,
    lowStockValue: round(sum(lowStock, (product) => product.quantity * product.costPrice)),
    outOfStock: outOfStock.length,
    reorderPoint: LOW_STOCK_THRESHOLD,
    sales: {
      total: revenueOf(currentSales),
      orders: currentSales.length,
      units: unitsOf(currentSales),
      outstanding: round(sum(between(getSaleRecords(), 'date', since, until), (order) => order.balance ?? 0)),
      prior: revenueOf(priorSales),
      delta: pctDelta(revenueOf(currentSales), revenueOf(priorSales)),
    },
    purchases: {
      total: revenueOf(currentPurchases),
      orders: currentPurchases.length,
      units: unitsOf(currentPurchases),
      landed: receivedOf(currentPurchases),
      // Same population as `units` and `landed`, so the three unit figures tie: what was
      // ordered on the orders raised in this window is either in the building or still due.
      expected: sum(currentPurchases, (order) => order.outstandingUnits ?? 0),
      prior: revenueOf(priorPurchases),
      delta: pctDelta(revenueOf(currentPurchases), revenueOf(priorPurchases)),
    },
    // Read from the live ledger, not the seed list: a movement recorded on the
    // Stock Movements page counts here the moment it is posted.
    movements: between(getLedger(), 'at', since, until).length,
  }
}

/** Current stock health split into the four tiers the Stock Level card shows. */
function deriveStockTiers() {
  const products = getCatalog()
  const tiers = [
    { key: 'high', label: 'High Stock Product', color: '#10b981', match: (p) => p.quantity > 100 },
    { key: 'near', label: 'Near-Low Stock Product', color: '#a3e635', match: (p) => p.quantity > LOW_STOCK_THRESHOLD && p.quantity <= 100 },
    { key: 'low', label: 'Low Stock Product', color: '#facc15', match: (p) => p.quantity > 0 && p.quantity <= LOW_STOCK_THRESHOLD },
    { key: 'out', label: 'Out of Stock Product', color: '#f43f5e', match: (p) => p.quantity === 0 },
  ]
  const counted = tiers.map((tier) => ({ ...tier, count: products.filter(tier.match).length }))
  const max = Math.max(1, ...counted.map((tier) => tier.count))
  return counted.map((tier) => ({
    ...tier,
    barPct: tier.count === 0 ? 0 : Math.max(4, Math.round((tier.count / max) * 100)),
  }))
}

/** Share of the catalog per category, in the teal-led analytics palette. */
function deriveCategoryShares() {
  const products = getCatalog()
  const counts = new Map()
  products.forEach((product) =>
    counts.set(product.category, (counts.get(product.category) ?? 0) + 1),
  )
  const total = products.length || 1

  return [...counts.entries()]
    .map(([name, count]) => ({
      name,
      count,
      value: round((count / total) * 100, 1),
      color: categoryColors[name] ?? '#2dd4bf',
    }))
    .sort((a, b) => b.count - a.count)
}

/** Everything at or under the reorder point, tightest first. Stock state, not range-bound. */
function deriveLowStock(limit) {
  const products = getCatalog()
  // Asked for each snapshot rather than held in a module constant: the register changes when
  // an order is raised, and a card that names last month's supplier is worse than one that
  // admits it does not know. Purchases are newest-first, so the hit is the current one.
  const known = supplierBySku()
  return products
    .filter((product) => product.quantity <= LOW_STOCK_THRESHOLD)
    .sort((a, b) => a.quantity - b.quantity || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((product) => ({
      ...product,
      value: round(product.quantity * product.costPrice),
      gap: Math.max(0, LOW_STOCK_THRESHOLD - product.quantity),
      supplier: known.get(String(product.sku).toUpperCase()) ?? 'Assign a supplier',
    }))
}

/** Catalog additions inside the selected range, newest first. */
function deriveRecentlyAdded(limit, days, now) {
  const today = startOfDay(now).getTime()
  return between(getCatalog(), 'addedDate', windowStart(days, now), today + DAY_MS)
    .map((product) => ({ product, date: toDate(product.addedDate ?? product.modifiedDate) }))
    .sort((a, b) => b.date - a.date)
    .slice(0, limit)
    .map(({ product, date }) => ({
      ...product,
      added: fullDate(date),
      ageDays: Math.max(0, Math.round((today - date.getTime()) / DAY_MS)),
      value: round(product.quantity * product.costPrice),
    }))
}

/** Top movers inside the selected range, tallied from the order lines themselves. */
function deriveBestSellers(limit, days, now) {
  const products = getCatalog()
  const tally = new Map()
  const since = windowStart(days, now)
  const until = startOfDay(now).getTime() + DAY_MS

  saleRecords()
    .forEach((order) => {
      const time = toDate(order.date)?.getTime()
      if (!time || time < since || time >= until) return
      ;(order.lines ?? []).forEach((line) => {
        const entry = tally.get(line.sku) ?? { sku: line.sku, name: line.name, sold: 0, revenue: 0 }
        entry.sold += line.qty
        entry.revenue = round(entry.revenue + line.qty * line.price)
        tally.set(line.sku, entry)
      })
    })

  return [...tally.values()]
    .sort((a, b) => b.sold - a.sold)
    .slice(0, limit)
    .map((entry) => {
      const product = products.find((item) => item.sku === entry.sku)
      return {
        ...entry,
        category: product?.category ?? 'Uncategorised',
        variants: product?.variants ?? 0,
        stock: product?.quantity ?? 0,
      }
    })
}

function deriveActivity(days, now) {
  const since = windowStart(days, now)
  const until = startOfDay(now).getTime() + DAY_MS
  return recentActivities.filter((activity) => {
    const time = toDate(activity.time)?.getTime()
    return time && time >= since && time < until
  })
}

// ---- Public API ----------------------------------------------------------

/**
 * Everything the dashboard renders, for one date range.
 * @param {string} rangeValue one of `dateRanges[].value`
 * @param {Date} [now] injectable clock so the maths stays testable
 */
export function getDashboardSnapshot(rangeValue = '30', now = new Date()) {
  const range = resolveDateRange(rangeValue)
  const buckets = makeBuckets(range.days, now)
  const products = getCatalog()

  const issued = bucketize(saleRecords(), 'date', buckets, (rows) => ({
    issued: sum(rows, lineQty),
    revenue: revenueOf(rows),
    orders: rows.length,
  }))
  // Cancelled POs never arrive, so they stay out of the movement series too. The received
  // line lands on the day the goods came in; the history that has no delivery date uses the
  // day the order was raised, which is the closest stamp it actually states.
  const received = bucketize(purchaseRecords(), 'landedAt', buckets, (rows) => ({
    received: receivedOf(rows),
  }))

  return {
    range,
    granularity: range.days <= 45 ? 'daily' : 'monthly',
    generatedAt: now,
    kpis: deriveKpis(range.days, now),
    // Full catalog for the inventory table — one snapshot, one round trip.
    catalog: products,
    salesSeries: issued,
    movementSeries: buckets.map((bucket, index) => ({
      label: bucket.label,
      received: received[index]?.received ?? 0,
      issued: issued[index]?.issued ?? 0,
    })),
    stockTiers: deriveStockTiers(),
    categories: deriveCategoryShares(),
    lowStock: deriveLowStock(6),
    recentlyAdded: deriveRecentlyAdded(5, range.days, now),
    bestSellers: deriveBestSellers(5, range.days, now),
    activity: deriveActivity(range.days, now),
  }
}

/**
 * Async face of the same call — the page consumes this so its skeleton, empty
 * and error paths already match the shape a real Supabase query will have.
 */
export async function fetchDashboardSnapshot(rangeValue = '30') {
  // The KPI tiles, the stock tiers and the category shares are all cut from the
  // catalog, so the snapshot waits for the table rather than describing demo rows.
  await ensureCatalog()
  // The bought tile, the awaiting-delivery list and the "who supplies this SKU" hint on
  // the low-stock card all read the register, which is a table read as well.
  await ensurePurchases()
  // Today's revenue, the sales trend and the best-seller card read the invoices through
  // productsService, which holds whichever register this module last pointed it at.
  await ensureSales()
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(getDashboardSnapshot(rangeValue))
      } catch (error) {
        reject(error)
      }
    }, LATENCY_MS)
  })
}
