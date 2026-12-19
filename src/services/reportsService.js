// ---------------------------------------------------------------------------
// Reports & Analytics data access.
//
// One call, one snapshot: the page asks for a period plus its filters and gets back
// every figure the report prints, already measured. Nothing in here formats for
// display and nothing in here invents a number.
//
// Where each figure comes from, and what the same query will look like once Supabase
// answers it directly:
//
//   Sales revenue      sales                     SUM(total) WHERE refunded IS FALSE
//                                              → salesService: summarizeSales(rows).revenue
//   Cost of goods sold sale_items                SUM(qty * cost_price) joined to the
//                                                product cost on file for the line
//                                              → the `cost` each invoice already carries
//   Purchase spend     purchases                  SUM(total) WHERE status <> 'cancelled'
//                                              → summarizePurchases(rows).totalValue
//   Inventory value    products                  SUM(quantity * cost_price) — a balance,
//                                                so it is deliberately not windowed
//                                              → summarizeProducts(catalog).costValue
//   Movement ledger    stock_movements            GROUP BY type, SUM(quantity)
//                                              → summarizeMovements(rows).byType
//
// Every aggregate below is scoped to the signed-in business before it is summed. The
// demo registers are filtered row by row; the Supabase step inherits the same isolation
// from row level security, and the guard here stays so a row that arrives without an
// owner is still accounted for rather than silently counted.
// ---------------------------------------------------------------------------

import { ensureCategories, getCategories } from '@/services/categoriesService'
import { ensureCatalog, getCatalog, getLedger, summarizeProducts, stockThreshold } from '@/services/productsService'
import { ensurePurchases, getPurchases, summarizePurchases } from '@/services/purchasesService'
import { ensureSales, getSales, summarizeSales } from '@/services/salesService'
import { ensureSuppliers, getSuppliers } from '@/services/suppliersService'
import { getBusinessId, getBusinessProfile } from '@/services/sessionService'
import { DAY_MS, daySpan, isoDay, parseDate, startOfDay } from '@/utils/date'
import {
  GRANULARITIES,
  buildBuckets,
  bucketize,
  comparisonWindow,
  mean,
  pctDelta,
  ratio,
  resolvePeriod,
  round,
  sumBy,
  toCsv,
  treemap,
} from '@/utils/reports'
import { MOVEMENT_TYPE_LIST, typeLabel } from '@/utils/movements'
import { statusLabel } from '@/utils/sales'

/** Simulated round trip, so loading and error states are real code paths. */
const READ_LATENCY_MS = 620

const money = (value) => round(Number(value) || 0)
const count = (value) => Math.trunc(Number(value) || 0)
// A ledger entry may honestly not know the balance it started from. Flattening that
// to 0 would print an invented opening figure, so the unknown travels as null and
// BalanceShift renders it as a bare "-> 9" with its own explanation.
const countOrNull = (value) => (value == null ? null : count(value))
const upper = (value) => String(value ?? '').trim().toUpperCase()
const lineValue = (line) => Number(line?.lineTotal ?? line?.lineValue ?? 0)

// ---- Selection -----------------------------------------------------------

/**
 * Business isolation, applied before anything is summed.
 *
 * The transactional registers carry `businessId`; the catalog predates that column and
 * has no owner to test, so a row with no stated owner is kept rather than dropped —
 * dropping it would report an empty warehouse. `scopedOut` states what was removed, so a
 * foreign row is visible in the report instead of quietly folded into the totals.
 */
function splitOwned(rows = []) {
  const id = getBusinessId()
  const mine = []
  let foreign = 0
  rows.forEach((row) => {
    if (row?.businessId && row.businessId !== id) foreign += 1
    else mine.push(row)
  })
  return { rows: mine, foreign }
}

/**
 * The row-level filters the report bar offers.
 *
 * A transaction counts when *any* of its lines carries the product or category asked for,
 * which is what a business means by "show me Electronics" on a mixed invoice. `supplier`
 * has no meaning on a sale, so it narrows the purchase reports only and the page says so
 * rather than letting a zero look like an answer.
 */
function lineMatcher({ sku, category }) {
  if (!sku && !category) return null
  return (line) =>
    (!sku || upper(line.sku) === upper(sku)) && (!category || line.category === category)
}

/** Does this transaction hold a line the filter asked for? */
function keeps(match) {
  if (!match) return () => true
  return (row) => (row.lines ?? []).some(match)
}

/** Catalog rows are filtered on the product itself rather than on an order line. */
function catalogMatcher({ sku, category }) {
  if (!sku && !category) return () => true
  return (row) =>
    (!sku || upper(row.sku) === upper(sku)) && (!category || row.category === category)
}

/** A ledger row names a SKU but not a category, so the category is looked up. */
function ledgerMatcher({ sku, category }, bySku) {
  if (!sku && !category) return () => true
  return (row) =>
    (!sku || upper(row.sku) === upper(sku)) &&
    (!category || (bySku.get(upper(row.sku))?.category ?? 'Uncategorised') === category)
}

/** Inclusive of the closing day, exclusive of the one after it. */
function inWindow(window, key = 'at') {
  const from = window.from ? new Date(`${window.from}T00:00:00`).getTime() : -Infinity
  const to = window.to ? new Date(`${window.to}T00:00:00`).getTime() + DAY_MS : Infinity
  return (row) => {
    const time = parseDate(row[key] ?? row.orderedAt ?? row.date)?.getTime()
    return Boolean(time) && time >= from && time < to
  }
}

/**
 * Money for a population of invoices.
 *
 * With no product or category filter, the invoice's own total is the figure, so the report
 * ties to the Sales page exactly. With one on, only the matching lines can be counted — and
 * a discount or a tax line cannot be pinned to one product, so the snapshot reports
 * `basis: 'lines'` and the page prints that rather than pretending it still reconciles.
 */
function salesMoney(rows, match) {
  const live = rows.filter((row) => !row.refunded)
  if (!match) {
    return {
      revenue: money(sumBy(live, (row) => row.total)),
      cost: money(sumBy(live, (row) => row.cost)),
      units: sumBy(live, (row) => row.units),
      basis: 'invoice',
    }
  }
  let revenue = 0
  let cost = 0
  let units = 0
  live.forEach((row) =>
    (row.lines ?? []).forEach((line) => {
      if (!match(line)) return
      revenue += lineValue(line)
      cost += count(line.qty) * (Number(line.costPrice) || 0)
      units += count(line.qty)
    }),
  )
  return { revenue: money(revenue), cost: money(cost), units, basis: 'lines' }
}

/** The same split for purchase orders: order total, or the lines the filter asked for. */
function purchaseMoney(rows, match) {
  const live = rows.filter((row) => row.status !== 'cancelled')
  if (!match) {
    return {
      spend: money(sumBy(live, (row) => row.total)),
      units: sumBy(live, (row) => row.units),
      landed: sumBy(live, (row) => row.receivedUnits),
      basis: 'order',
    }
  }
  let spend = 0
  let units = 0
  let landed = 0
  live.forEach((row) =>
    (row.lines ?? []).forEach((line) => {
      if (!match(line)) return
      spend += lineValue(line)
      units += count(line.qty)
      landed += count(line.received)
    }),
  )
  return { spend: money(spend), units, landed, basis: 'lines' }
}

// ---- Sales -------------------------------------------------------------

/**
 * Revenue, transactions and the trend behind them. Refunds are excluded from every money
 * figure — a refund is stock that came back — but they stay counted, because a report that
 * hides them makes the period look better than it was.
 *
 * The comparison is always the equally long window immediately before this one, measured
 * off the same register. A period with nothing before it reports `prior: null` and the card
 * prints no delta rather than borrowing one.
 */
function buildSales(rows, priorRows, buckets, now, match) {
  const summary = summarizeSales(rows, now)
  const live = rows.filter((row) => !row.refunded)
  const priorLive = priorRows.filter((row) => !row.refunded)
  const money_ = salesMoney(rows, match)
  const priorMoney = priorRows.length ? salesMoney(priorRows, match) : null
  const average = live.length ? money(money_.revenue / live.length) : null
  const priorAverage = priorLive.length
    ? money(priorMoney.revenue / priorLive.length)
    : null

  const series = bucketize(
    live,
    'at',
    buckets,
    (list) => {
      const bucket = salesMoney(list, match)
      return {
        revenue: bucket.revenue,
        cost: bucket.cost,
        orders: list.length,
        units: bucket.units,
      }
    },
    now,
  )

  return {
    rows: live,
    // Which authority the money figure was taken from: the invoice, or its matching lines.
    basis: money_.basis,
    revenue: money_.revenue,
    cost: money_.cost,
    units: money_.units,
    transactions: rows.length,
    counted: live.length,
    refunded: summary.refunded,
    average,
    largest: summary.largest,
    collected: summary.collected,
    outstanding: summary.outstanding,
    customers: summary.customers,
    integrity: { unaudited: summary.unaudited, unreconciled: summary.unreconciled },
    prior:
      priorRows.length === 0
        ? null
        : {
            revenue: priorMoney.revenue,
            cost: priorMoney.cost,
            units: priorMoney.units,
            transactions: priorRows.length,
            counted: priorLive.length,
            average: priorAverage,
          },
    delta: {
      revenue: pctDelta(money_.revenue, priorMoney?.revenue),
      transactions: pctDelta(rows.length, priorRows.length),
      average: pctDelta(average, priorAverage),
    },
    series,
    // Channel and status splits are counted over the same rows the cards quote, so a bar
    // and a headline can never disagree.
    byChannel: Object.entries(summary.byChannel ?? {})
      .map(([channel, entry]) => ({ name: channel, ...entry }))
      .filter((entry) => entry.count > 0)
      .sort((a, b) => b.value - a.value),
    byStatus: Object.entries(summary.byStatus ?? {}).map(([key, entry]) => ({
      key,
      label: statusLabel(key),
      ...entry,
    })),
    topProducts: summary.topProducts ?? [],
  }
}

// ---- Purchases ---------------------------------------------------------

/**
 * Purchase expenditure, kept entirely separate from cost of goods sold. Ordering stock
 * and selling stock are different events on different days; conflating them is the single
 * most common way an inventory report lies.
 */
function buildPurchases(rows, priorRows, buckets, now, match) {
  const summary = summarizePurchases(rows, now)
  const live = rows.filter((row) => row.status !== 'cancelled')
  const priorLive = priorRows.filter((row) => row.status !== 'cancelled')
  const money_ = purchaseMoney(rows, match)
  const priorMoney = priorRows.length ? purchaseMoney(priorRows, match) : null

  const series = bucketize(
    live,
    'orderedAt',
    buckets,
    (list) => {
      const bucket = purchaseMoney(list, match)
      return {
        spend: bucket.spend,
        orders: list.length,
        units: bucket.units,
        landed: bucket.landed,
      }
    },
    now,
  )

  // With a product or category filter on, an order's own total would credit it with the
  // lines nobody asked about, so the row reports the value of the matching lines instead.
  const linesOf = (row) => (match ? (row.lines ?? []).filter(match) : row.lines ?? [])

  const history = live
    .map((row) => ({
      id: row.id,
      po: row.po,
      supplier: row.supplier,
      orderedAt: row.orderedAt,
      orderedLabel: row.ordered,
      receivedLabel: row.receivedLabel ?? '',
      status: row.status,
      statusLabel: row.statusLabel,
      lines: linesOf(row).length,
      units: sumBy(linesOf(row), (line) => count(line.qty)),
      receivedUnits: sumBy(linesOf(row), (line) => count(line.received)),
      total: money(sumBy(linesOf(row), (line) => lineValue(line))),
      orderTotal: money(row.total),
      paid: money(row.amountPaid),
      balance: money(row.balance),
      paymentStatus: row.paymentStatus,
      paymentStatusLabel: row.paymentStatusLabel,
      unreconciled: money(row.unreconciled),
    }))
    .sort((a, b) => (parseDate(b.orderedAt) ?? 0) - (parseDate(a.orderedAt) ?? 0))

  return {
    rows: live,
    basis: money_.basis,
    spend: money_.spend,
    units: money_.units,
    landed: money_.landed,
    orders: rows.length,
    counted: live.length,
    // Everything below is an order-level rollup, so it is only quoted for the orders in
    // `rows` — the supplier filter has already narrowed them, and `summarizePurchases`
    // keeps drafts, cancellations and unrecorded money in separate buckets by design.
    summary,
    bySupplier: summary.bySupplier ?? [],
    topSuppliers: summary.topSuppliers ?? [],
    prior:
      priorRows.length === 0
        ? null
        : {
            spend: priorMoney.spend,
            orders: priorRows.length,
            counted: priorLive.length,
            units: priorMoney.units,
          },
    delta: {
      spend: pctDelta(money_.spend, priorMoney?.spend),
      orders: pctDelta(rows.length, priorRows.length),
    },
    series,
    history,
  }
}

// ---- Inventory ---------------------------------------------------------

/**
 * Stock as it stands right now. This is a balance, not a period figure: the register
 * stores no dated valuation history, so the inventory card carries no comparison and
 * the report says why rather than printing a delta nobody measured.
 */
function buildInventory(catalog, colors, now, days) {
  const totals = summarizeProducts(catalog, { days: days || 30, now })
  const tiers = [
    { key: 'high', label: 'Over 100 units', color: '#10b981', match: (p) => p.quantity > 100 },
    {
      key: 'near',
      label: `${stockThreshold + 1}–100 units`,
      color: '#a3e635',
      match: (p) => p.quantity > stockThreshold && p.quantity <= 100,
    },
    {
      key: 'low',
      label: `Low stock (≤ ${stockThreshold})`,
      color: '#facc15',
      match: (p) => p.quantity > 0 && p.quantity <= stockThreshold,
    },
    { key: 'out', label: 'Out of stock', color: '#f43f5e', match: (p) => p.quantity === 0 },
  ].map((tier) => {
    const mine = catalog.filter(tier.match)
    return {
      ...tier,
      count: mine.length,
      units: sumBy(mine, (p) => p.quantity),
      value: money(sumBy(mine, (p) => p.quantity * p.costPrice)),
      share: ratio(mine.length, catalog.length),
    }
  })

  const grouped = new Map()
  catalog.forEach((product) => {
    const name = product.category || 'Uncategorised'
    const entry =
      grouped.get(name) ??
      { name, color: colors.get(name) ?? '#2dd4bf', skus: 0, units: 0, value: 0, retail: 0, low: 0, out: 0 }
    entry.skus += 1
    entry.units += count(product.quantity)
    entry.value = money(entry.value + product.quantity * product.costPrice)
    entry.retail = money(entry.retail + product.quantity * product.sellingPrice)
    if (product.quantity === 0) entry.out += 1
    else if (product.quantity <= (product.reorderPoint || stockThreshold)) entry.low += 1
    grouped.set(name, entry)
  })

  const byCategory = [...grouped.values()]
    .map((entry) => ({ ...entry, share: ratio(entry.value, totals.costValue) }))
    .sort((a, b) => b.value - a.value)

  return {
    totals,
    tiers,
    byCategory,
    treemap: treemap(
      byCategory.map((entry) => ({ name: entry.name, value: entry.value, ...entry })),
    ),
  }
}

// ---- Product performance ----------------------------------------------

/**
 * Per-SKU movement over the selected window, with the equally long window before it as
 * the only comparison the register can support. `held` comes from the live catalog, so a
 * product sold out of existence still shows its sales but reports no stock to clear.
 */
function buildProducts(salesRows, priorSalesRows, catalog, days, register = [], now = new Date(), match = null) {
  const tally = (rows) => {
    const map = new Map()
    rows.forEach((order) =>
      (order.lines ?? []).forEach((line) => {
        if (match && !match(line)) return
        const key = upper(line.sku)
        if (!key) return
        const entry =
          map.get(key) ??
          { sku: line.sku, name: line.name, category: line.category ?? '', units: 0, revenue: 0, cost: 0, orders: 0 }
        entry.units += count(line.qty)
        entry.revenue = money(entry.revenue + lineValue(line))
        entry.cost = money(entry.cost + count(line.qty) * (Number(line.costPrice) || 0))
        entry.orders += 1
        map.set(key, entry)
      }),
    )
    return map
  }

  const current = tally(salesRows)
  const before = tally(priorSalesRows)
  const bySku = new Map(catalog.map((product) => [upper(product.sku), product]))
  const perDay = days && days > 0 ? days : null

  const lastSold = new Map()
  register
    .filter((row) => !row.refunded)
    .forEach((row) => {
      const time = parseDate(row.at, now)?.getTime()
      if (!time) return
      ;(row.lines ?? []).forEach((line) => {
        const key = upper(line.sku)
        if (key && (!lastSold.has(key) || lastSold.get(key) < time)) lastSold.set(key, time)
      })
    })
  const today = startOfDay(now).getTime()

  const project = (entry) => {
    const product = bySku.get(upper(entry.sku))
    const prior = before.get(upper(entry.sku))
    const sold = product?.quantity ?? 0
    const at = lastSold.get(upper(entry.sku)) ?? null
    const profit = money(entry.revenue - entry.cost)
    return {
      ...entry,
      category: entry.category || product?.category || 'Uncategorised',
      held: sold,
      heldValue: money(sold * (Number(product?.costPrice) || 0)),
      reorderPoint: product?.reorderPoint ?? stockThreshold,
      profit,
      margin: ratio(profit, entry.revenue),
      perDay: perDay ? round(entry.units / perDay, 2) : null,
      priorUnits: prior?.units ?? 0,
      trend: pctDelta(entry.units, prior?.units ?? 0),
      lastSold: at ? isoDay(new Date(at)) : null,
      daysSince: at ? Math.max(0, Math.round((today - at) / DAY_MS)) : null,
      inCatalog: Boolean(product),
    }
  }

  const sold = [...current.values()].map(project)
  const held = catalog.map((product) => ({
    sku: product.sku,
    name: product.name,
    category: product.category || 'Uncategorised',
    held: count(product.quantity),
    heldValue: money(product.quantity * product.costPrice),
    reorderPoint: product.reorderPoint || stockThreshold,
    units: current.get(upper(product.sku))?.units ?? 0,
    revenue: money(current.get(upper(product.sku))?.revenue ?? 0),
    priorUnits: before.get(upper(product.sku))?.units ?? 0,
    lastSold: lastSold.has(upper(product.sku))
      ? isoDay(new Date(lastSold.get(upper(product.sku))))
      : null,
    daysSince: lastSold.has(upper(product.sku))
      ? Math.max(0, Math.round((today - lastSold.get(upper(product.sku))) / DAY_MS))
      : null,
  }))

  return {
    bestSelling: [...sold].sort((a, b) => b.units - a.units || b.revenue - a.revenue).slice(0, 10),
    topRevenue: [...sold].sort((a, b) => b.revenue - a.revenue).slice(0, 10),
    fastMoving: [...sold]
      .sort((a, b) => (b.perDay ?? 0) - (a.perDay ?? 0) || b.units - a.units)
      .slice(0, 8),
    // Nothing sold in the period with stock still on the shelf, tightest first. The
    // definition is printed on the card because it depends entirely on the window.
    slowMoving: held
      .filter((row) => row.held > 0 && row.units === 0)
      .sort((a, b) => (b.daysSince ?? 9999) - (a.daysSince ?? 9999) || b.heldValue - a.heldValue)
      .slice(0, 10),
    lowStock: held
      .filter((row) => row.held <= row.reorderPoint)
      .sort((a, b) => a.held - b.held || b.heldValue - a.heldValue)
      .slice(0, 10),
    counted: sold.length,
  }
}

// ---- Stock movements ---------------------------------------------------

/**
 * The audit ledger for the window, grouped by the six movement types the ledger knows.
 * `delta` is signed stock effect, `quantity` is what was handled, so a transfer moves
 * units without changing the value here — the two figures are kept apart on purpose.
 */
function buildMovements(rows, buckets, now) {
  const byType = MOVEMENT_TYPE_LIST.reduce((acc, spec) => {
    const mine = rows.filter((row) => row.type === spec.value)
    acc[spec.value] = {
      value: spec.value,
      label: spec.label,
      count: mine.length,
      units: sumBy(mine, (row) => row.quantity),
      delta: sumBy(mine, (row) => row.delta),
    }
    return acc
  }, {})

  const series = bucketize(
    rows,
    'at',
    buckets,
    (list) => ({
      received: sumBy(list.filter((row) => row.delta > 0), (row) => row.delta),
      issued: sumBy(list.filter((row) => row.delta < 0), (row) => -row.delta),
      entries: list.length,
    }),
    now,
  )

  const entries = rows
    .map((row) => ({
      id: row.id,
      ref: row.ref,
      type: row.type,
      typeLabel: typeLabel(row.type),
      sku: row.sku,
      product: row.product,
      direction: row.direction,
      quantity: count(row.quantity),
      delta: count(row.delta),
      previousQuantity: countOrNull(row.previousQuantity),
      newQuantity: countOrNull(row.newQuantity),
      reason: row.reason,
      user: row.user || row.recordedBy,
      location: row.location,
      fromLocation: row.fromLocation,
      toLocation: row.toLocation,
      at: row.at,
      system: Boolean(row.system),
      reverses: row.reverses,
    }))
    .sort((a, b) => (parseDate(b.at, now) ?? 0) - (parseDate(a.at, now) ?? 0))

  return {
    entries,
    byType,
    series,
    unitsIn: sumBy(rows.filter((row) => row.delta > 0), (row) => row.delta),
    unitsOut: sumBy(rows.filter((row) => row.delta < 0), (row) => -row.delta),
    skus: new Set(rows.map((row) => row.sku)).size,
    systemRows: rows.filter((row) => row.system).length,
    users: [...new Set(rows.map((row) => row.user || row.recordedBy).filter(Boolean))].sort(),
  }
}

// ---- Profitability -----------------------------------------------------

/**
 * How much of the sold stock could actually be priced.
 *
 * A sale carries the cost of each line as it was filed. When that number is missing — the
 * product has since left the catalog, or the row was carried over without a cost — the
 * gross profit below is short by whatever the line sold for, and the report says so instead
 * of treating an unknown cost as a free one.
 */
function costBasis(rows, match) {
  let lines = 0
  let uncosted = 0
  let uncostedUnits = 0
  let uncostedRevenue = 0
  rows
    .filter((row) => !row.refunded)
    .forEach((row) =>
      (row.lines ?? []).forEach((line) => {
        if (match && !match(line)) return
        lines += 1
        if ((Number(line.costPrice) || 0) > 0) return
        uncosted += 1
        uncostedUnits += count(line.qty)
        uncostedRevenue += lineValue(line)
      }),
    )

  return {
    lines,
    uncosted,
    uncostedUnits,
    uncostedRevenue: money(uncostedRevenue),
    complete: uncosted === 0,
    unaudited: rows.filter((row) => !row.audited && !row.refunded).length,
  }
}

/**
 * Estimated gross profit: revenue minus the cost of the stock that actually left the
 * building.
 *
 * Never revenue minus what was ordered this month. A purchase that is still on the shelf is
 * an asset, and a sale drawn from last quarter's batch carries last quarter's cost, so the
 * two figures part company in most periods. The report prints all four numbers side by side —
 * revenue, cost of goods sold, purchase expenditure, inventory valuation — and labels each
 * one for what it is, because a single "profit" line built the wrong way is the fastest way
 * to lose a month of arguing with a spreadsheet.
 */
function buildProfitability({ sales, purchases, inventory, basis, priorBasis, days }) {
  const revenue = sales.revenue
  const cogs = sales.cost
  const profit = money(revenue - cogs)
  const priorProfit = sales.prior ? money(sales.prior.revenue - sales.prior.cost) : null

  return {
    revenue,
    cogs,
    purchases: purchases.spend,
    inventory: inventory.totals.costValue,
    grossProfit: profit,
    margin: ratio(profit, revenue),
    prior: sales.prior
      ? { revenue: sales.prior.revenue, cogs: sales.prior.cost, grossProfit: priorProfit }
      : null,
    delta: pctDelta(profit, priorProfit),
    // Cost of goods sold per day, the only basis a days-of-stock figure can honestly use.
    cogsPerDay: days ? round(cogs / days, 2) : null,
    basis,
    priorBasis,
    complete: basis.complete,
  }
}

/** Days of sold stock the shelf is currently holding, at this period's burn rate. */
function daysOnHand(inventoryValue, cogsPerDay) {
  if (!cogsPerDay || cogsPerDay <= 0) return null
  return round(inventoryValue / cogsPerDay, 1)
}

/**
 * Lead time the register can actually date: order raised to goods booked in.
 *
 * The purchase register records how many units landed but not the day they landed, so this
 * usually measures nothing. That is reported as nothing — the gauge reads "Not measured" and
 * the quoted figure from the supplier master is offered alongside it, clearly labelled as a
 * promise rather than a proven span. The Suppliers module draws the same line.
 */
function buildLeadTime(rows, supplierRows = []) {
  const spans = []
  let unmeasured = 0
  rows.forEach((row) => {
    const placed = parseDate(row.orderedAt)
    const landed = parseDate(row.receivedAt)
    if (!placed) return
    if (!landed) {
      unmeasured += 1
      return
    }
    const days = Math.round(
      (startOfDay(landed).getTime() - startOfDay(placed).getTime()) / DAY_MS,
    )
    if (Number.isFinite(days) && days >= 0) spans.push(days)
  })

  const names = new Set(rows.map((row) => row.supplier).filter(Boolean))
  const quoted = supplierRows
    .filter((row) => names.has(row.name) && Number.isFinite(Number(row.leadTimeDays)))
    .map((row) => Number(row.leadTimeDays))

  return {
    measured: spans.length,
    avg: mean(spans),
    unmeasured,
    quoted: mean(quoted),
    quotedOf: quoted.length,
  }
}

// ---- Gauges and tiles --------------------------------------------------

/**
 * The rate cards. Each one states the population behind it in `hint`, because a percentage
 * with no denominator is decoration — and where the denominator is zero the gauge reports
 * `measured: false` and the card prints "Not measured" rather than a needle at zero.
 */
function buildGauges({ sales, purchases, inventory, profitability, lead }) {
  const held = inventory.totals.units
  const sold = sales.units
  const sellThrough = ratio(sold, sold + held)
  const fill = purchases.summary.receiptRate
  const stockOut = ratio(inventory.totals.out, inventory.totals.skus)
  const dio = daysOnHand(inventory.totals.costValue, profitability.cogsPerDay)

  return [
    {
      id: 'margin',
      label: 'Gross Margin',
      unit: '%',
      value: profitability.margin,
      ratio: profitability.margin,
      tone: profitability.complete ? toneOf(profitability.margin) : 'warning',
      measured: profitability.margin != null,
      hint: profitability.complete
        ? `${formatCount(sold)} units sold, every line costed`
        : `${formatCount(profitability.basis.uncosted)} sold line${
            profitability.basis.uncosted === 1 ? '' : 's'
          } with no cost on file`,
    },
    {
      id: 'sellThrough',
      label: 'Sell-Through Rate',
      unit: '%',
      value: sellThrough,
      ratio: sellThrough,
      tone: toneOf(sellThrough),
      measured: sellThrough != null,
      hint: `${formatCount(sold)} sold against ${formatCount(held)} on hand`,
    },
    {
      id: 'fillRate',
      label: 'Order Fill Rate',
      unit: '%',
      value: fill,
      ratio: fill,
      tone: toneOf(fill),
      measured: purchases.summary.orderedUnits > 0,
      hint: `${formatCount(purchases.summary.landedUnits)} of ${formatCount(
        purchases.summary.orderedUnits,
      )} ordered units landed`,
    },
    {
      id: 'stockOut',
      label: 'Stock-Out Rate',
      unit: '%',
      value: stockOut,
      ratio: stockOut,
      invert: true,
      tone: stockOut == null ? 'neutral' : toneOf(100 - stockOut),
      measured: stockOut != null,
      hint: `${formatCount(inventory.totals.out)} of ${formatCount(inventory.totals.skus)} SKUs at zero`,
    },
    {
      id: 'dio',
      label: 'Days Inventory Outstanding',
      unit: 'days',
      value: dio,
      ratio: dio == null ? null : Math.min(100, (dio / 120) * 100),
      invert: true,
      tone: dio == null ? 'neutral' : dio <= 30 ? 'success' : dio <= 90 ? 'warning' : 'danger',
      measured: dio != null,
      hint:
        profitability.cogsPerDay > 0
          ? 'Stock at today\'s cost, divided by the period\'s daily cost of goods sold'
          : 'No cost of goods sold in this period to measure against',
    },
    {
      id: 'leadTime',
      label: 'Average Lead Time',
      unit: 'days',
      value: lead.avg,
      ratio: lead.avg == null ? null : Math.min(100, (lead.avg / 30) * 100),
      invert: true,
      tone: lead.avg == null ? 'neutral' : lead.avg <= 7 ? 'success' : lead.avg <= 14 ? 'warning' : 'danger',
      measured: lead.measured > 0,
      hint: lead.measured
        ? `Across ${formatCount(lead.measured)} dated deliver${lead.measured === 1 ? 'y' : 'ies'}`
        : lead.quoted != null
          ? `Not measured, ${formatCount(lead.quoted)} days is what ${formatCount(
              lead.quotedOf,
            )} of these suppliers quote, not what the register proves`
          : 'No goods receipt in the register carries an arrival date to measure',
    },
  ]
}

const formatCount = (value) => new Intl.NumberFormat('en-US').format(Math.trunc(Number(value) || 0))

/** Reference-dashboard bands: teal is good, amber is watch, red is act. */
function toneOf(value) {
  if (value == null) return 'neutral'
  if (value >= 80) return 'success'
  if (value >= 50) return 'warning'
  return 'danger'
}

function buildTiles({ sales, purchases, movements, inventory, suppliers, profitability }) {
  return [
    { id: 'transactions', kind: 'count', label: 'Sales Transactions', value: sales.transactions, sub: `${formatCount(sales.counted)} counted as revenue` },
    { id: 'units', kind: 'count', label: 'Units Sold', value: sales.units, sub: `${formatCount(inventory.totals.units)} still on hand` },
    { id: 'orders', kind: 'count', label: 'Purchase Orders', value: purchases.orders, sub: `${formatCount(purchases.summary.drafts)} still drafts` },
    { id: 'suppliers', kind: 'count', label: 'Suppliers Used', value: purchases.summary.suppliers, sub: `${formatCount(suppliers)} named across the whole register` },
    { id: 'skus', kind: 'count', label: 'Products Tracked', value: inventory.totals.skus, sub: `${formatCount(inventory.totals.categories)} categories` },
    { id: 'movements', kind: 'count', label: 'Ledger Entries', value: movements.entries.length, sub: `${formatCount(movements.skus)} SKUs touched` },
    { id: 'receivable', kind: 'money', label: 'Receivables Open', value: sales.outstanding, sub: `${formatCount(sales.counted)} invoices in the period` },
    { id: 'payable', kind: 'money', label: 'Payables Recorded', value: purchases.summary.owed, sub: `${formatCount(purchases.summary.moneyUnrecorded)} orders with no payment record` },
    { id: 'cogs', kind: 'money', label: 'Cost Of Goods Sold', value: profitability.cogs, sub: `${formatCount(profitability.basis.uncosted)} lines uncosted` },
    { id: 'retail', kind: 'money', label: 'Retail Value Held', value: inventory.totals.retailValue, sub: `${formatCount(inventory.totals.units)} units on the shelf` },
  ]
}

// ---- The snapshot ------------------------------------------------------

/**
 * Everything the Reports page renders, for one period and one set of filters.
 *
 * @param {object} query  `{ window: {from, to}, granularity, sku, category, supplier, type }`
 * @param {Date} [now]    injectable clock, so the maths stays checkable by hand
 */
export function getReports(query = {}, now = new Date()) {
  const profile = getBusinessProfile()
  const filters = {
    sku: String(query.sku ?? '').trim(),
    category: String(query.category ?? '').trim(),
    supplier: String(query.supplier ?? '').trim(),
    type: String(query.type ?? '').trim(),
  }
  const granularity = GRANULARITIES.some((item) => item.value === query.granularity)
    ? query.granularity
    : 'auto'

  // Read each register once, business-scoped, then slice it every way the report needs.
  const salesAll = splitOwned(getSales())
  const purchaseAll = splitOwned(getPurchases())
  const ledgerAll = splitOwned(getLedger())
  const catalogAll = getCatalog()

  const stamps = [
    ...salesAll.rows.map((row) => row.at),
    ...purchaseAll.rows.map((row) => row.orderedAt),
    ...ledgerAll.rows.map((row) => row.at),
  ]
    .map((value) => parseDate(value, now)?.getTime())
    .filter(Boolean)

  const period = resolvePeriod(query.window ?? {}, now)
  const coverage = {
    salesRows: salesAll.rows.length,
    purchaseRows: purchaseAll.rows.length,
    ledgerRows: ledgerAll.rows.length,
    catalogRows: catalogAll.length,
    scopedOut: salesAll.foreign + purchaseAll.foreign + ledgerAll.foreign,
    undatedSales: salesAll.rows.filter((row) => !parseDate(row.at, now)).length,
    undatedPurchases: purchaseAll.rows.filter((row) => !row.orderedAt).length,
  }
  // "All time" is not an invitation to guess: it is the span the register actually covers.
  const window = {
    from: period.window.from || (stamps.length ? isoDay(new Date(Math.min(...stamps))) : isoDay(now)),
    to: period.window.to || isoDay(now),
  }
  const days = daySpan(window, now)
  const prior = comparisonWindow(window, now)
  const { granularity: mode, buckets } = buildBuckets(window, granularity, now)

  const match = lineMatcher(filters)
  const keep = keeps(match)
  const bySku = new Map(catalogAll.map((product) => [upper(product.sku), product]))
  const supplierNeedle = filters.supplier ? filters.supplier.toLowerCase() : ''

  const catalog = catalogAll.filter(catalogMatcher(filters))
  const colors = new Map(getCategories().map((row) => [row.name, row.color]))

  const inCurrent = inWindow(window, 'at')
  const inPrior = prior ? inWindow(prior, 'at') : () => false
  const salesRows = salesAll.rows.filter(inCurrent).filter(keep)
  const salesPriorRows = prior ? salesAll.rows.filter(inPrior).filter(keep) : []

  const inCurrentPo = inWindow(window, 'orderedAt')
  const inPriorPo = prior ? inWindow(prior, 'orderedAt') : () => false
  const keepSupplier = (row) => !supplierNeedle || String(row.supplier).toLowerCase() === supplierNeedle
  const purchaseRows = purchaseAll.rows.filter(inCurrentPo).filter(keepSupplier).filter(keep)
  const purchasePriorRows = prior
    ? purchaseAll.rows.filter(inPriorPo).filter(keepSupplier).filter(keep)
    : []

  const keepType = (row) => !filters.type || row.type === filters.type
  const ledgerRows = ledgerAll.rows
    .filter(inCurrent)
    .filter(ledgerMatcher(filters, bySku))
    .filter(keepType)
  const ledgerPriorRows = prior
    ? ledgerAll.rows.filter(inPrior).filter(ledgerMatcher(filters, bySku)).filter(keepType)
    : []

  const sales = buildSales(salesRows, salesPriorRows, buckets, now, match)
  const purchases = buildPurchases(purchaseRows, purchasePriorRows, buckets, now, match)
  const inventory = buildInventory(catalog, colors, now, days)
  const products = buildProducts(
    salesRows.filter((row) => !row.refunded),
    salesPriorRows.filter((row) => !row.refunded),
    catalog,
    days,
    salesAll.rows,
    now,
    match,
  )
  const movements = buildMovements(ledgerRows, buckets, now)
  // Prior movement totals are counted directly: the previous window has no axis of its own
  // here, and building one over this period's buckets would report every bucket as empty.
  const movementsPrior = {
    entries: ledgerPriorRows.length,
    unitsIn: sumBy(ledgerPriorRows.filter((row) => row.delta > 0), (row) => row.delta),
    unitsOut: sumBy(ledgerPriorRows.filter((row) => row.delta < 0), (row) => -row.delta),
  }
  const supplierRows = getSuppliers()
  const lead = buildLeadTime(purchaseRows, supplierRows)

  const basis = costBasis(salesRows, match)
  const priorBasis = costBasis(salesPriorRows, match)
  const profitability = buildProfitability({
    sales,
    purchases,
    inventory,
    basis,
    priorBasis,
    days,
  })
  const gauges = buildGauges({ sales, purchases, inventory, profitability, lead })
  // Every supplier the business keeps, plus any name an order still carries after deletion,
  // so the filter list can never offer a blank for a supplier the register still cites.
  const suppliers = [
    ...new Set([
      ...supplierRows.map((row) => row.name).filter(Boolean),
      ...purchaseAll.rows.map((row) => row.supplier).filter(Boolean),
    ]),
  ].sort()

  const activeFilters = [
    filters.sku && `Product ${filters.sku}`,
    filters.category && `Category ${filters.category}`,
    filters.supplier && `Supplier ${filters.supplier}`,
    filters.type && `Movement type ${typeLabel(filters.type)}`,
  ].filter(Boolean)

  return {
    business: profile,
    generatedAt: now,
    period: { ...period, window, days },
    window,
    prior,
    granularity: mode,
    granularityRequested: granularity,
    buckets,
    filters: { ...filters, active: activeFilters, any: activeFilters.length > 0 },
    facets: {
      products: catalogAll
        .map((product) => ({ value: product.sku, label: `${product.sku}, ${product.name}` }))
        .sort((a, b) => a.label.localeCompare(b.label)),
      categories: [...new Set([...getCategories().map((row) => row.name), ...catalogAll.map((row) => row.category)])]
        .filter(Boolean)
        .sort()
        .map((name) => ({ value: name, label: name })),
      suppliers: suppliers.map((name) => ({ value: name, label: name })),
      types: MOVEMENT_TYPE_LIST.map((spec) => ({ value: spec.value, label: spec.label })),
    },
    coverage: {
      ...coverage,
      salesInWindow: salesRows.length,
      purchasesInWindow: purchaseRows.length,
      movementsInWindow: ledgerRows.length,
    },
    summary: {
      revenue: {
        value: sales.revenue,
        prior: sales.prior?.revenue ?? null,
        delta: sales.delta.revenue,
        empty: sales.counted === 0,
        comparable: sales.prior != null,
      },
      purchases: {
        value: purchases.spend,
        prior: purchases.prior?.spend ?? null,
        delta: purchases.delta.spend,
        empty: purchases.counted === 0,
        comparable: purchases.prior != null,
      },
      inventory: {
        value: inventory.totals.costValue,
        retail: inventory.totals.retailValue,
        prior: null,
        delta: null,
        empty: inventory.totals.skus === 0,
        comparable: false,
        reason:
          'A balance as of today, the register keeps no dated valuation history to compare against.',
      },
      grossProfit: {
        value: profitability.grossProfit,
        prior: profitability.prior?.grossProfit ?? null,
        delta: profitability.delta,
        margin: profitability.margin,
        empty: sales.counted === 0,
        comparable: profitability.prior != null,
        complete: profitability.complete,
      },
    },
    gauges,
    tiles: buildTiles({ sales, purchases, movements, inventory, suppliers: supplierRows.length, profitability }),
    sales,
    purchases,
    inventory,
    products,
    movements,
    movementsPrior,
    profitability,
    lead,
    empty: {
      sales: salesRows.length === 0,
      purchases: purchaseRows.length === 0,
      movements: ledgerRows.length === 0,
      inventory: catalog.length === 0,
      anything: salesRows.length === 0 && purchaseRows.length === 0 && ledgerRows.length === 0,
    },
    limits: buildLimits({
      profile,
      period,
      sales,
      salesAll: salesAll.rows.length,
      purchases,
      purchaseAll: purchaseAll.rows.length,
      movements,
      profitability,
      coverage,
      filters,
      lead,
    }),
  }
}

/**
 * What this report cannot honestly answer. Every line is a fact about the data, not a
 * disclaimer written to cover a shortcut: a report that reads as finished when it is not is
 * worse than one that admits a gap.
 */
function buildLimits({ profile, period, sales, salesAll, purchases, purchaseAll, movements, profitability, coverage, filters, lead }) {
  const limits = []

  if (profile.currencySource !== 'business') {
    limits.push(
      `Money is reported in ${profile.currency}, the system default, this business has no currency of its own on file yet.`,
    )
  }

  if (sales.basis === 'lines' || purchases.basis === 'lines') {
    limits.push(
      'A product or category filter is on, so money is added up from the matching order lines only. Invoice-level discount, tax and payment figures are not apportioned to a line and still describe the whole document.',
    )
  }

  if (filters.supplier) {
    limits.push(
      'The supplier filter narrows the purchase reports only. Sales, inventory and profitability are unaffected, because a sale has no supplier on it.',
    )
  }

  if (filters.type) {
    limits.push(
      'The transaction-type filter narrows the stock movement ledger only; it does not change sales or purchase totals.',
    )
  }

  if (movements.entries.length < sales.counted + purchases.counted) {
    limits.push(
      `The stock ledger holds ${formatCount(coverage.ledgerRows)} entries while ${formatCount(
        salesAll,
      )} sales and ${formatCount(purchaseAll)} purchase orders exist, so movement totals cover what was posted, not everything that happened.`,
    )
  }

  if (!profitability.complete) {
    limits.push(
      `Gross profit is incomplete: ${formatCount(profitability.basis.uncosted)} sold line${
        profitability.basis.uncosted === 1 ? '' : 's'
      } (${formatCount(profitability.basis.uncostedUnits)} units, ${profile.currency} ${formatCount(
        profitability.basis.uncostedRevenue,
      )} of revenue) carry no cost of goods on the record. Those lines are counted at zero cost, which overstates profit by at least that much.`,
    )
  }

  if (profitability.basis.unaudited > 0) {
    limits.push(
      `${formatCount(profitability.basis.unaudited)} invoice${
        profitability.basis.unaudited === 1 ? ' was' : 's were'
      } carried into the register without an audit stamp, so their cost is the catalog's current figure rather than one somebody confirmed.`,
    )
  }

  if (purchases.summary.moneyUnrecorded > 0) {
    limits.push(
      `${formatCount(purchases.summary.moneyUnrecorded)} purchase order${
        purchases.summary.moneyUnrecorded === 1 ? ' has' : 's have'
      } no payment record, so payables are reported as unrecorded rather than assumed owed.`,
    )
  }

  if (purchases.summary.unreconciled > 0) {
    limits.push(
      `${formatCount(purchases.summary.unreconciled)} order${
        purchases.summary.unreconciled === 1 ? '' : 's'
      } state a total that does not match the sum of their lines. The stated total is used and the difference is reported, never smoothed away.`,
    )
  }

  // Cancellations leave the spend but drafts stay in it, and the two are easy to confuse
  // from a single headline figure. Say which half of the register is being counted.
  if (purchases.summary.drafts > 0) {
    limits.push(
      `Purchase expenditure includes ${formatCount(purchases.summary.drafts)} draft order${
        purchases.summary.drafts === 1 ? '' : 's'
      } worth ${profile.currency} ${formatCount(
        purchases.summary.draftValue,
      )} that ${purchases.summary.drafts === 1 ? 'has' : 'have'} not been sent to a supplier yet. ${
        purchases.summary.drafts === 1 ? 'It is' : 'They are'
      } counted because the order exists on the register.`,
    )
  }

  if (coverage.undatedPurchases > 0) {
    limits.push(
      `${formatCount(coverage.undatedPurchases)} purchase order${
        coverage.undatedPurchases === 1 ? ' carries' : 's carry'
      } no order date and therefore ${coverage.undatedPurchases === 1 ? 'falls' : 'fall'} outside every dated period, including this one.`,
    )
  }

  if (lead?.measured === 0) {
    limits.push(
      'Average lead time cannot be measured: no goods receipt in the register carries an arrival date. Where a quoted figure is shown, it comes from the supplier record and is a promise, not a proven span.',
    )
  }

  if (period.key === 'all') {
    limits.push('The period covers everything the registers hold, from the earliest dated record to today.')
  }

  return limits
}

/** Async face of the same call — the page consumes this one. */
export async function fetchReports(query = {}) {
  await ensureCatalog()
  // The category donut and the per-category rows read this module's colors and
  // facet, so the master has to be the table's before the figures are built.
  await ensureCategories()
  // Purchase spend, the bought-value tile and the supplier rows are cut from the
  // register, which is a table read as well — without it the report would pair the
  // workspace's stock with somebody else's buying. The directory is named alongside it:
  // once the orders are the table's, an order citing a supplier the demo list never
  // held would report against a name the report cannot place.
  await ensurePurchases()
  await ensureSuppliers()
  // Revenue, margin, the best-seller table and the channel split are cut from the invoices, and
  // productsService hands the same rows to sell-through. Without this the report would pair the
  // workspace's stock and buying with somebody else's selling.
  await ensureSales()
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(getReports(query))
      } catch (error) {
        reject(error)
      }
    }, READ_LATENCY_MS)
  })
}

// ---- Export ------------------------------------------------------------

/**
 * The report as a spreadsheet: a heading block that says whose numbers these are and over
 * which period, then one section per table on the page, built from the same snapshot the
 * screen renders. Filters are printed with the figures, so an export cannot be argued about
 * later without knowing what it was filtered by.
 */
export function buildReportCsv(report) {
  if (!report) return ''
  const rows = []
  const blank = []
  const section = (title) => {
    rows.push(blank.slice(), [title])
  }
  const table = (header, body) => {
    rows.push(header)
    body.forEach((row) => rows.push(row))
  }
  const money_ = (value) => (value == null ? 'not measured' : value)

  rows.push(['WAREVO, Reports & Analytics'])
  rows.push(['Business', report.business.name ?? 'Not stated'])
  rows.push(['Report period', report.period.label])
  rows.push(['From', report.window.from, 'To', report.window.to, 'Days', report.period.days ?? ''])
  rows.push([
    'Comparison period',
    report.prior ? `${report.prior.from} to ${report.prior.to}` : 'None available',
  ])
  rows.push(['Chart granularity', report.granularity])
  rows.push(['Currency', report.business.currency, 'Source', report.business.currencySource])
  rows.push(['Filters', report.filters.active.length ? report.filters.active.join('; ') : 'None'])
  rows.push(['Generated', new Date(report.generatedAt).toLocaleString('en-US')])
  rows.push([
    'Records covered',
    `${report.coverage.salesInWindow} sales, ${report.coverage.purchasesInWindow} purchase orders, ${report.coverage.movementsInWindow} ledger entries`,
  ])

  section('SUMMARY')
  table(
    ['Metric', 'Value', 'Previous period', 'Change', 'Notes'],
    [
      ['Total sales revenue', money_(report.summary.revenue.value), money_(report.summary.revenue.prior), money_(report.summary.revenue.delta), 'Refunds excluded'],
      ['Total purchases', money_(report.summary.purchases.value), money_(report.summary.purchases.prior), money_(report.summary.purchases.delta), 'Order value, not cost of goods sold'],
      ['Inventory value', money_(report.summary.inventory.value), 'n/a', 'n/a', report.summary.inventory.reason],
      ['Estimated gross profit', money_(report.summary.grossProfit.value), money_(report.summary.grossProfit.prior), money_(report.summary.grossProfit.delta), report.summary.grossProfit.complete ? 'Cost fully on file' : 'Incomplete, some lines uncosted'],
    ],
  )

  section('SALES PERFORMANCE')
  table(
    ['Period', 'Revenue', 'Cost of goods sold', 'Transactions', 'Units'],
    report.sales.series.map((row) => [row.label, row.revenue, row.cost, row.orders, row.units]),
  )
  table(
    ['Channel', 'Transactions', 'Revenue'],
    report.sales.byChannel.map((row) => [row.name, row.count, row.value]),
  )

  section('PURCHASE ANALYTICS')
  table(
    ['Period', 'Spend', 'Orders', 'Units ordered', 'Units landed'],
    report.purchases.series.map((row) => [row.label, row.spend, row.orders, row.units, row.landed]),
  )
  table(
    ['Supplier', 'Orders', 'Value', 'Units awaiting', 'Units landed', 'Owed'],
    report.purchases.bySupplier.map((row) => [
      row.supplier,
      row.orders,
      row.value,
      row.awaitingUnits,
      row.landedUnits,
      row.owed,
    ]),
  )
  table(
    ['PO', 'Supplier', 'Ordered', 'Status', 'Units', 'Received', 'Total', 'Paid', 'Balance', 'Payment'],
    report.purchases.history.map((row) => [
      row.po,
      row.supplier,
      row.orderedLabel ?? '',
      row.statusLabel ?? row.status,
      row.units,
      row.receivedUnits,
      row.total,
      row.paid,
      row.balance,
      row.paymentStatusLabel ?? row.paymentStatus,
    ]),
  )

  section('INVENTORY ANALYTICS')
  table(
    ['Category', 'SKUs', 'Units', 'Cost value', 'Retail value', 'Low stock', 'Out of stock', 'Share of value %'],
    report.inventory.byCategory.map((row) => [
      row.name,
      row.skus,
      row.units,
      row.value,
      row.retail,
      row.low,
      row.out,
      row.share ?? '',
    ]),
  )
  table(
    ['Stock band', 'SKUs', 'Units', 'Value'],
    report.inventory.tiers.map((row) => [row.label, row.count, row.units, row.value]),
  )

  section('PRODUCT PERFORMANCE')
  table(
    ['Ranking', 'SKU', 'Product', 'Category', 'Units sold', 'Revenue', 'Gross profit', 'On hand', 'Last sold'],
    [
      ...report.products.bestSelling.map((row) => ['Best selling', row.sku, row.name, row.category, row.units, row.revenue, row.profit, row.held, row.lastSold ?? 'never']),
      ...report.products.slowMoving.map((row) => ['Slow moving', row.sku, row.name, row.category, row.units, row.revenue, '', row.held, row.lastSold ?? 'never']),
      ...report.products.lowStock.map((row) => ['Low stock', row.sku, row.name, row.category, row.units, row.revenue, '', row.held, row.lastSold ?? 'never']),
    ],
  )

  section('STOCK MOVEMENTS')
  table(
    ['Movement type', 'Entries', 'Units handled', 'Net stock effect'],
    Object.values(report.movements.byType).map((row) => [row.label, row.count, row.units, row.delta]),
  )
  table(
    ['Reference', 'Type', 'SKU', 'Product', 'Quantity', 'Stock effect', 'From', 'To', 'Reason', 'Posted by', 'Date'],
    report.movements.entries.map((row) => [
      row.ref,
      row.typeLabel,
      row.sku,
      row.product,
      row.quantity,
      row.delta,
      row.fromLocation ?? row.location ?? '',
      row.toLocation ?? '',
      row.reason ?? '',
      row.user ?? '',
      row.at ?? '',
    ]),
  )

  section('PROFITABILITY')
  table(
    ['Figure', 'Amount', 'What it is'],
    [
      ['Sales revenue', report.profitability.revenue, 'Invoices raised in the period, refunds excluded'],
      ['Cost of goods sold', report.profitability.cogs, 'Cost of the stock those invoices actually shipped'],
      ['Estimated gross profit', report.profitability.grossProfit, 'Revenue minus cost of goods sold'],
      ['Gross margin %', money_(report.profitability.margin), 'Gross profit as a share of revenue'],
      ['Purchase expenditure', report.profitability.purchases, 'What was ordered in the period, not a cost of sale'],
      ['Inventory valuation', report.profitability.inventory, 'Cost value of stock on the shelf today, a balance, not an expense'],
      ['Uncosted lines', report.profitability.basis.uncosted, 'Sold lines with no cost on file, which make the profit figure incomplete'],
    ],
  )

  if (report.limits.length) {
    section('DATA LIMITS')
    report.limits.forEach((line) => rows.push([line]))
  }

  return toCsv(rows)
}
