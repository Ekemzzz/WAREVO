// ---------------------------------------------------------------------------
// Notifications — what the business was told about, and when.
//
// Why this one is stored rather than derived. Everything else in the app is a
// calculation over a register: a report, a margin, a balance. A notification is
// different, because the useful part is *somebody saw it*. Whether an alert has
// been acknowledged cannot be recomputed from the stock ledger, and a view that
// re-derived the inbox on every read could not tell a shelf that has been low for
// a fortnight from one that dropped an hour ago, nor stop the same SKU firing
// three hundred times. So rows land here once, carry their own `readAt`, and stay
// in PostgreSQL after they leave the screen.
//
// What is *not* stored: the rule. A row records the moment, the figures and the
// sentence; `status` (open/resolved) is reconciled against the catalog on every
// read by `planStockSweep()`, so a condition alert cannot outlive the shelf it
// describes and a product cannot be missing an alert because a write happened
// while nobody was watching the bell.
//
// Emission runs one way. productsService, salesService and purchasesService each
// expose a listener set and know nothing about notifications; this module imports
// them and subscribes at load. That keeps the registers free of a back-reference
// (which would close a cycle) and means a write can never be unwound by an
// alert — the listener is told after the record stands, and a throwing subscriber
// is logged and skipped (utils/emitter.js).
//
// Two persistence adapters, same rows: the `notifications` table when Supabase is
// configured (see supabase/migrations), and a browser-local register in demo mode
// which survives a reload and says so in `limits`. Supabase Realtime carries
// changes across tabs and devices; in demo mode an in-module emitter is the
// transport, so an alert raised by a sale recorded this second reaches the bell
// without a refresh.
//
// What reaches the inbox at all is not this module's decision. The routing table
// stored on the Settings page is consulted on every write and on every read, so a
// type switched off there stops arriving — and the feed says which types are muted
// and how many rows are being withheld, instead of going quiet without explanation.
// ---------------------------------------------------------------------------

import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { getCatalog, getLedger, onStockMovement } from '@/services/productsService'
import { getPurchases, onPurchaseEvent } from '@/services/purchasesService'
import { getSales, onSaleEvent } from '@/services/salesService'
import {
  belongsToCurrentBusiness,
  getBusinessId,
  getBusinessProfile,
  getCurrentUser,
} from '@/services/sessionService'
import { getNotificationPreferences, onSettingsChange } from '@/services/settingsService'
import { DAY_MS, parseDate, startOfDay } from '@/utils/date'
import { MOVEMENT_TYPES } from '@/utils/movements'
import { orderedUnits } from '@/utils/purchases'
import { isInAppEnabled, mutedPreferenceLabels } from '@/utils/settings'
import {
  NOTIFICATION_TYPES,
  NOTIFICATION_TYPE_LIST,
  classifyMovementEvent,
  classifyStockEvent,
  dedupeKeyFor,
  describe,
  isUnread,
  planStockSweep,
  resolveNoteFor,
  sortHistory,
  sortInbox,
  stockAlertFor,
  summarizeNotifications,
} from '@/utils/notifications'

const TABLE = 'notifications'
const CHANNEL = 'warevo-notifications'
const STORAGE_PREFIX = 'warevo:notifications:v1'

/** Round trips are simulated so loading and error states are real code paths. */
const READ_LATENCY_MS = 420
const WRITE_LATENCY_MS = 380

/**
 * How far back the live registers are read for alerts nobody has. The register
 * keeps what it holds; this only decides how much of the *other* tables gets
 * translated into notifications on a read, and the page quotes the figure.
 */
const HISTORY_WINDOW_DAYS = 45

/** Ceilings, so a business with a long ledger still gets a readable inbox. */
const MAX_ROWS = 400
const BACKFILL_LIMITS = { sales: 24, purchases: 24 }

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const text = (value) => {
  const given = String(value ?? '').trim()
  return given ? given : null
}
const num = (value) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

// ---- Live table ----------------------------------------------------------

/** The working set for the current business, newest first. */
let rows = []
let loadedFor = null
let syncFailure = null
// While positive, a bulk reconcile is running: the demo write is held back so the feed is
// serialised once at the end instead of once per row added.
let batchDepth = 0
let lastBackfill = null
let localSequence = 0

/**
 * Whether a type reaches this inbox right now, asked of the workspace's routing
 * table rather than decided here. A settings module that has not loaded answers
 * "yes" for every type, so an unread feed is never silently trimmed by a seam that
 * has not run yet.
 */
const delivered = (type) => isInAppEnabled(getNotificationPreferences(), type)

/**
 * Rows are identified before they reach the server, because an alert is made in
 * this browser the moment a movement lands and then has to travel under the same
 * identity. A uuid keeps two devices from ever claiming the same row; the fallback
 * only runs where the platform has no crypto, and stays unique within the session.
 */
function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  localSequence += 1
  return `ntf-${Date.now().toString(36)}-${localSequence}`
}

/**
 * Loads the register for whoever is signed in. Returns false with no session,
 * because an alert filed under nobody is nobody's record.
 */
function ensureLoaded() {
  const id = getBusinessId()
  if (!id) {
    rows = []
    loadedFor = null
    return false
  }
  if (loadedFor === id) return true
  loadedFor = id
  syncFailure = null
  lastBackfill = null
  rows = isSupabaseConfigured ? [] : readStorage(id)
  return true
}

const byNewest = (a, b) => {
  const left = parseDate(a.createdAt, new Date())?.getTime() ?? 0
  const right = parseDate(b.createdAt, new Date())?.getTime() ?? 0
  return right - left
}

const publicRow = (row) => ({ ...row, unread: isUnread(row) })
const scoped = () => rows.filter(belongsToCurrentBusiness)

// ---- Storing -------------------------------------------------------------

/**
 * Turns a plain event into the row the table holds. The words come from
 * `describe()`, so the bell, the inbox and a stored row cannot disagree about the
 * same event, and the row keeps the figures it was written from.
 */
function buildRow(event, { origin = 'live', read = false, at = null } = {}) {
  const profile = getBusinessProfile()
  const copy = describe({ ...event, currency: profile.currency })
  const spec = NOTIFICATION_TYPES[copy.type]
  if (!spec) return null

  const created = parseDate(at ?? event.at, new Date()) ?? new Date()
  const row = {
    id: newId(),
    businessId: getBusinessId(),
    type: copy.type,
    nature: spec.nature,
    severity: copy.severity,
    title: copy.title,
    body: copy.body,
    to: copy.link?.to ?? null,
    actionLabel: copy.link?.label ?? null,
    ref: text(event.ref),
    sku: text(event.sku),
    product: text(event.product),
    quantity: num(event.quantity),
    units: num(event.units),
    amount: num(event.amount),
    delta: num(event.delta),
    user: text(event.user ?? getCurrentUser()?.name),
    status: spec.nature === 'state' ? 'open' : 'logged',
    createdAt: created.toISOString(),
    updatedAt: null,
    readAt: read ? created.toISOString() : null,
    resolvedAt: null,
    resolution: null,
    note: text(event.note),
    origin,
    currency: profile.currency,
  }
  row.dedupeKey = dedupeKeyFor(row)
  return row
}

/**
 * Whether an existing row may absorb a new one.
 *
 * A condition has one open episode per SKU, so only an *open* alert is refreshed —
 * a resolved one is history, and a relapse starts a fresh episode with a fresh
 * timestamp. A document announces itself once, so any row with that document's key
 * is the row, and re-saving an order cannot stack a second alert.
 */
function reusable(existing, incoming) {
  if (incoming.nature !== 'state') return true
  return existing.status === 'open'
}

/** Brings an open condition up to date without pretending it just happened. */
function refresh(existing, incoming) {
  const next = {
    ...existing,
    severity: incoming.severity,
    title: incoming.title,
    body: incoming.body,
    to: incoming.to,
    actionLabel: incoming.actionLabel,
    quantity: incoming.quantity ?? existing.quantity,
    units: incoming.units ?? existing.units,
    amount: incoming.amount ?? existing.amount,
    delta: incoming.delta ?? existing.delta,
    product: incoming.product ?? existing.product,
    updatedAt: incoming.createdAt,
  }
  const changed =
    next.body !== existing.body ||
    next.title !== existing.title ||
    next.severity !== existing.severity ||
    next.quantity !== existing.quantity ||
    next.updatedAt !== existing.updatedAt
  if (!changed) return existing

  rows = rows.map((row) => (row.id === next.id ? next : row))
  queue(next, 'update')
  writeStorage()
  if (!QUIET.includes(incoming.origin)) signal({ kind: 'update', row: publicRow(next) })
  return next
}

/**
 * Origins that reconcile the past rather than report a new event. They update rows
 * silently: a read that quietly re-labels a stale alert must not make the hook
 * reload itself in a loop.
 */
const QUIET = ['backfill', 'sweep']

/**
 * Adds a row, or refreshes the one that already covers it. Never throws: a failed
 * alert is a missed notification, not a rolled-back sale.
 */
function put(event, options = {}) {
  if (!ensureLoaded()) return null
  const row = buildRow(event, options)
  if (!row) return null

  // Routing first: a muted type writes no row, so it cannot arrive later either.
  // Nothing is counted here — a suppressed alert never existed, and the feed's
  // disclosure speaks of the stored rows the filter is hiding, which are real.
  if (!delivered(row.type)) return null

  const key = row.dedupeKey
  if (key) {
    const existing = rows.find((candidate) => candidate.dedupeKey === key && reusable(candidate, row))
    if (existing) return refresh(existing, row)
  }

  rows = [row, ...rows].sort(byNewest).slice(0, MAX_ROWS)
  queue(row, 'insert')
  writeStorage()
  if (!QUIET.includes(options.origin)) signal({ kind: 'insert', row: publicRow(row) })
  return row
}

function patchRows(keep, make) {
  const stamp = new Date().toISOString()
  let changed = 0
  rows = rows.map((row) => {
    if (!keep(row)) return row
    const next = make(row, stamp)
    if (next === row) return row
    changed += 1
    queue(next, 'update')
    return next
  })
  writeStorage()
  return changed
}

// ---- Persistence: PostgreSQL --------------------------------------------

const toDb = (row) => ({
  id: row.id,
  business_id: row.businessId,
  type: row.type,
  nature: row.nature,
  severity: row.severity,
  title: row.title,
  body: row.body,
  link_to: row.to,
  link_label: row.actionLabel,
  ref: row.ref,
  sku: row.sku,
  product_name: row.product,
  quantity: row.quantity,
  units: row.units,
  amount: row.amount,
  delta: row.delta,
  user_name: row.user,
  status: row.status,
  created_at: row.createdAt,
  updated_at: row.updatedAt,
  read_at: row.readAt,
  resolved_at: row.resolvedAt,
  resolution: row.resolution,
  note: row.note,
  origin: row.origin,
  currency: row.currency,
  dedupe_key: row.dedupeKey,
})

function fromDb(record) {
  if (!record) return null
  return {
    id: String(record.id),
    businessId: record.business_id,
    type: record.type,
    nature: record.nature ?? NOTIFICATION_TYPES[record.type]?.nature ?? 'event',
    severity: record.severity ?? 'info',
    title: record.title ?? '',
    body: record.body ?? '',
    to: record.link_to ?? null,
    actionLabel: record.link_label ?? null,
    ref: record.ref ?? null,
    sku: record.sku ?? null,
    product: record.product_name ?? null,
    quantity: record.quantity ?? null,
    units: record.units ?? null,
    amount: record.amount ?? null,
    delta: record.delta ?? null,
    user: record.user_name ?? null,
    status: record.status ?? 'logged',
    createdAt: record.created_at,
    updatedAt: record.updated_at ?? null,
    readAt: record.read_at ?? null,
    resolvedAt: record.resolved_at ?? null,
    resolution: record.resolution ?? null,
    note: record.note ?? null,
    origin: record.origin ?? 'server',
    currency: record.currency ?? null,
    dedupeKey: record.dedupe_key ?? null,
  }
}

/**
 * Sends a row to the table and reports the failure without throwing it back into
 * the write that produced the alert. The in-memory register is already correct,
 * so the user still sees the alert; `limits` says it did not reach the server.
 */
function queue(row, kind) {
  if (!isSupabaseConfigured || !supabase) return
  const payload = toDb(row)
  const request =
    kind === 'insert'
      ? supabase.from(TABLE).upsert(payload, { onConflict: 'id' })
      : supabase.from(TABLE).update(payload).eq('id', payload.id)
  request.then(({ error }) => {
    if (error) syncFailure = error.message
  })
}

async function loadFromDb() {
  const id = getBusinessId()
  if (!id || !supabase) return null
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('business_id', id)
    .order('created_at', { ascending: false })
    .limit(MAX_ROWS)
  if (error) {
    syncFailure = error.message
    return null
  }
  syncFailure = null
  return (data ?? []).map(fromDb).filter(Boolean)
}

function adopt(remote) {
  rows = remote
  lastBackfill = null
}

// ---- Persistence: demo register -----------------------------------------

function storageKeyFor(id) {
  return `${STORAGE_PREFIX}:${id}`
}

function readStorage(id) {
  try {
    const raw = window.localStorage.getItem(storageKeyFor(id))
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list : []
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[WAREVO] stored alerts could not be read', error)
    return []
  }
}

function writeStorage() {
  if (isSupabaseConfigured) return
  if (batchDepth > 0) return
  const id = getBusinessId()
  if (!id) return
  try {
    window.localStorage.setItem(storageKeyFor(id), JSON.stringify(rows.slice(0, MAX_ROWS)))
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[WAREVO] alerts could not be stored locally', error)
  }
}

// ---- Reading the registers back -----------------------------------------

const ACTIVITY_HEADLINE = {
  reversal: 'Movement reversed',
  refund: 'Stock returned on a refund',
  opening: 'Opening balance recorded',
  write_off: 'Stock written off',
  system: 'System stock change',
  movement: 'Stock movement',
}

/** The event a ledger entry describes, in the shape `describe()` expects. */
function movementEvent(movement, verdict) {
  const label = MOVEMENT_TYPES[movement.type]?.label ?? 'Stock movement'
  return {
    type: verdict.kind,
    ref: movement.ref,
    sku: movement.sku,
    product: movement.product,
    movementLabel: verdict.reason ? (ACTIVITY_HEADLINE[verdict.reason] ?? label) : label,
    previousQuantity: movement.previousQuantity,
    newQuantity: movement.newQuantity,
    quantity: movement.quantity,
    delta: movement.delta,
    reason: movement.reason,
    user: movement.user,
    at: movement.at,
  }
}

/** The event a stock condition describes. The figures are the product's own. */
function alertEvent(product, cause = null) {
  return {
    type: stockAlertFor(product),
    sku: product.sku,
    product: product.name,
    quantity: product.quantity,
    reorderPoint: product.reorderPoint,
    location: product.warehouse,
    cause,
  }
}

/** The newest ledger entry per SKU, which is also when its balance last moved. */
function newestBySku(ledger) {
  const map = new Map()
  ledger.forEach((movement) => {
    const key = String(movement.sku ?? '').toUpperCase()
    if (key && !map.has(key)) map.set(key, movement)
  })
  return map
}

function saleEvent(sale) {
  return {
    type: 'new_sale',
    ref: sale.invoice,
    customer: sale.customer,
    units: sale.units,
    lines: (sale.lines ?? []).length,
    amount: sale.total,
    balance: sale.balance,
    at: sale.at,
  }
}

/** One row per order, describing the stage the order is actually at. */
function purchaseEvent(purchase, { stage, grn = null, units = null } = {}) {
  const received = stage === 'received' || (purchase.receipts ?? []).length > 0
  const chosen = stage ?? (received ? 'received' : purchase.status === 'draft' ? 'raised' : 'placed')
  const latest = received ? [...(purchase.receipts ?? [])].reverse()[0] : null
  return {
    type: 'new_purchase',
    stage: chosen,
    ref: chosen === 'received' ? (grn ?? latest?.grn ?? purchase.po) : purchase.po,
    po: purchase.po,
    supplier: purchase.supplier,
    units: units ?? (chosen === 'received' ? (latest?.units ?? 0) : orderedUnits(purchase.lines ?? [])),
    amount: purchase.total,
    expected: chosen === 'received' ? null : purchase.expected === '—' ? null : purchase.expected,
    at: chosen === 'received' ? (purchase.receivedAt ?? purchase.orderedAt) : purchase.orderedAt,
  }
}

/**
 * Translates what the registers already hold into alerts nobody has yet.
 *
 * This runs on every read, which is what makes the inbox trustworthy rather than
 * lucky: an alert produced while the notifications module was not mounted — a sale
 * on a phone, a receipt in another tab — is picked up here, stamped with the time
 * the record really carries and filed as read, because it is history and not an
 * interruption. Deduplication is what makes it idempotent.
 */
function backfill(now = new Date()) {
  const floor = startOfDay(now).getTime() - HISTORY_WINDOW_DAYS * DAY_MS
  const inside = (value) => {
    const at = parseDate(value, now)
    return at && at.getTime() >= floor ? at : null
  }

  const ledger = safe(getLedger, 'ledger')
  let movements = 0
  let sales = 0
  let purchases = 0

  ledger.forEach((movement) => {
    if (!inside(movement.at)) return
    const verdict = classifyMovementEvent(movement)
    if (!verdict) return
    movements += 1
    put(movementEvent(movement, verdict), { origin: 'backfill', read: true, at: movement.at })
  })

  safe(getSales, 'sales')
    .slice(0, BACKFILL_LIMITS.sales)
    .forEach((sale) => {
      if (!inside(sale.at)) return
      sales += 1
      put(saleEvent(sale), { origin: 'backfill', read: true, at: sale.at })
    })

  safe(getPurchases, 'purchases')
    .slice(0, BACKFILL_LIMITS.purchases)
    .forEach((purchase) => {
      const at = purchase.receivedAt ?? purchase.orderedAt
      if (!inside(at)) return
      purchases += 1
      put(purchaseEvent(purchase), { origin: 'backfill', read: true, at })
    })

  lastBackfill = {
    movements,
    sales,
    purchases,
    windowDays: HISTORY_WINDOW_DAYS,
    truncated:
      safe(getSales, 'sales').length > BACKFILL_LIMITS.sales ||
      safe(getPurchases, 'purchases').length > BACKFILL_LIMITS.purchases,
  }
  return lastBackfill
}

/**
 * Reconciles the two condition alerts against the shelf: an open alert the product
 * has outgrown is resolved, and a low or out SKU with no open alert gets one.
 *
 * This is where "reach the minimum stock level configured on it" is enforced, and
 * it reads `reorderPoint` and `status` from productsService rather than restating
 * the threshold rule here.
 */
function sweep(now = new Date()) {
  const products = safe(getCatalog, 'catalog')
  if (products.length === 0) return { created: 0, resolved: 0, observed: false }

  const ledger = newestBySku(safe(getLedger, 'ledger'))
  const plan = planStockSweep(scoped(), products, now)

  plan.resolve.forEach(({ row, product }) => {
    const outcome = resolveNoteFor(row, product)
    patchRows(
      (candidate) => candidate.id === row.id,
      (candidate) => ({
        ...candidate,
        status: 'resolved',
        resolvedAt: now.toISOString(),
        resolution: outcome.kind,
        note: outcome.note,
      }),
    )
  })

  plan.create.forEach((product) => {
    const entry = ledger.get(String(product.sku).toUpperCase())
    put(alertEvent(product, entry?.ref ? `the ${entry.ref} entry` : null), {
      origin: 'sweep',
      at: parseDate(entry?.at ?? product.modifiedDate, now) ?? now,
    })
  })

  return { created: plan.create.length, resolved: plan.resolve.length, observed: true }
}

function safe(getter, label) {
  try {
    const value = getter()
    return Array.isArray(value) ? value : []
  } catch (error) {
    if (import.meta.env.DEV) console.warn(`[WAREVO] ${label} could not be read for alerts`, error)
    return []
  }
}

// ---- Live emission -------------------------------------------------------

/** A posted movement, as the shelf now stands. Called by productsService. */
export function recordStockMovement({ movement, product } = {}) {
  if (!movement) return null
  const verdict = classifyStockEvent({ movement, product })
  if (!verdict) return null

  if (verdict.kind === 'low_stock' || verdict.kind === 'out_of_stock') {
    return put(alertEvent(product, verdict.viaDocument ? `the ${verdict.viaDocument} entry` : null), {
      origin: 'movement',
    })
  }
  return put(movementEvent(movement, verdict), { origin: 'movement', at: movement.at })
}

/** An invoice that has just landed. Called by salesService. */
export function recordSale(sale) {
  if (!sale?.invoice) return null
  return put(saleEvent(sale), { origin: 'sale', at: sale.at })
}

/** An order raised, placed or booked in. Called by purchasesService. */
export function recordPurchase(purchase, stage = null, extras = {}) {
  if (!purchase?.po) return null
  const event = purchaseEvent(purchase, { stage, ...extras })
  return put(event, { origin: 'purchase', at: event.at ?? new Date() })
}

// ---- The feed ------------------------------------------------------------

function buildFacets(stats) {
  return {
    types: NOTIFICATION_TYPE_LIST.map((spec) => ({
      ...spec,
      total: stats.byType[spec.value] ?? 0,
      unread: stats.unreadByType[spec.value] ?? 0,
    })),
  }
}

/**
 * What this inbox cannot honestly answer. Every line is a fact about the data or
 * the transport, never a disclaimer for a shortcut: alerts stored in a browser are
 * not alerts stored in a database, and a history built from the last 45 days is not
 * the whole log.
 */
function buildLimits(stats, routing = { withheld: 0, muted: [] }) {
  const limits = []
  const profile = getBusinessProfile()

  if (!isSupabaseConfigured) {
    limits.push(
      'Demo mode: these alerts are kept in this browser only, so they survive a reload but not another device. The notifications table in supabase/migrations moves them to PostgreSQL.',
    )
  }
  if (syncFailure) {
    limits.push(
      `The last save to the server failed (${syncFailure}). The alerts shown are from this session and have not been confirmed in PostgreSQL.`,
    )
  }
  if (profile.currencySource && profile.currencySource !== 'business') {
    limits.push(
      `Money inside an alert reads in ${profile.currency}, the system default, this business has no currency of its own on file yet.`,
    )
  }
  if (lastBackfill) {
    limits.push(
      `History is built back over the last ${lastBackfill.windowDays} days: ${lastBackfill.movements} stock ledger entries, ${lastBackfill.sales} invoices and ${lastBackfill.purchases} orders became alerts. Anything older stays in those registers; nothing here was invented to fill the gap.`,
    )
    if (lastBackfill.truncated) {
      limits.push(
        `Only the newest ${BACKFILL_LIMITS.sales} invoices and ${BACKFILL_LIMITS.purchases} orders are turned into alerts, so the list stays readable.`,
      )
    }
  }
  if (rows.length >= MAX_ROWS) {
    limits.push(
      `The list is capped at ${MAX_ROWS} alerts; older ones leave the screen but not the ledger behind them.`,
    )
  }
  if (stats.total === 0) {
    limits.push(
      'Nothing has met an alert condition on the records this business holds. An empty inbox is a statement about the data, not a load that failed.',
    )
  }
  if (routing.muted?.length) {
    limits.push(
      `${routing.muted.join(', ')} ${routing.muted.length === 1 ? 'is' : 'are'} switched off under Settings → Notification preferences, so ${
        routing.withheld
      } stored ${routing.withheld === 1 ? 'alert is' : 'alerts are'} not on this screen and no new ones are being written. Switching the type back on brings the stored rows with it.`,
    )
  }
  return limits
}

function payload(now = new Date()) {
  const stored = scoped().map(publicRow)
  const preferences = getNotificationPreferences()
  // The routing filter. Rows stored while a type was on stay in the register and
  // come back when it is switched on again: a preference hides an alert channel, it
  // does not destroy the record that the condition happened.
  const list = stored.filter((row) => isInAppEnabled(preferences, row.type))
  const stats = summarizeNotifications(list, now)
  const withheld = stored.length - list.length
  const muted = mutedPreferenceLabels(preferences)
  return {
    rows: sortInbox(list, now),
    history: sortHistory(list, now),
    // No grouping here: the centre groups the rows it is actually showing, which may
    // be filtered, so a grouping computed against the whole feed would be stale.
    stats,
    facets: buildFacets(stats),
    routing: {
      muted,
      withheld,
      stored: stored.length,
      preferences,
    },
    source: isSupabaseConfigured ? 'supabase' : 'demo',
    live: isSupabaseConfigured ? 'postgres_changes' : 'in-app',
    persistedIn: isSupabaseConfigured ? 'PostgreSQL' : 'this browser',
    limits: buildLimits(stats, { withheld, muted }),
    fetchedAt: now.toISOString(),
  }
}

/**
 * The one read: pull what is stored, reconcile the shelf and the registers into it,
 * and hand back the rows plus the counts every card and chip quotes.
 */
export async function fetchNotifications() {
  const now = new Date()
  await delay(READ_LATENCY_MS)
  const id = getBusinessId()
  if (!id) {
    return {
      ...payload(now),
      limits: [
        'No business is on this session, so there is nothing to alert on. Sign in to see this organisation’s alerts.',
      ],
    }
  }

  ensureLoaded()
  if (isSupabaseConfigured) {
    const remote = await loadFromDb()
    if (remote) adopt(remote)
  }
  // backfill and sweep can each add dozens of rows. Each put() would otherwise
  // re-serialise the whole feed, so the batch holds the write back to this one flush.
  batchDepth += 1
  try {
    backfill(now)
    sweep(now)
  } finally {
    batchDepth -= 1
  }
  writeStorage()
  return payload(now)
}

/**
 * What the routing switches currently cost the inbox, counted from the register.
 *
 * Settings shows it beside each switch: somebody turning Low Stock off is entitled to
 * know that twelve stored alerts leave the screen with it. Read-only, and it counts the
 * rows that exist rather than the ones a session happens to have rendered.
 */
export function routingImpact() {
  if (!ensureLoaded()) return { stored: 0, delivered: 0, withheld: 0, byType: {} }
  const preferences = getNotificationPreferences()
  const byType = NOTIFICATION_TYPE_LIST.reduce((acc, type) => ({ ...acc, [type.value]: 0 }), {})
  let delivered = 0
  let withheld = 0
  scoped().forEach((row) => {
    if (byType[row.type] != null) byType[row.type] += 1
    if (isInAppEnabled(preferences, row.type)) delivered += 1
    else withheld += 1
  })
  return { stored: delivered + withheld, delivered, withheld, byType }
}

// ---- Acknowledgement -----------------------------------------------------

const mutate = (produce) =>
  new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(produce())
      } catch (error) {
        reject(error)
      }
    }, WRITE_LATENCY_MS)
  })

/** Reads one alert. Returns how many rows it changed and the new payload. */
export function markRead(id) {
  return mutate(() => {
    ensureLoaded()
    const changed = patchRows(
      (row) => String(row.id) === String(id) && !row.readAt,
      (row, stamp) => ({ ...row, readAt: stamp }),
    )
    return { ...payload(), changed }
  })
}

/** Puts an alert back in the bell — a mis-click should not cost an obligation. */
export function markUnread(id) {
  return mutate(() => {
    ensureLoaded()
    const changed = patchRows(
      (row) => String(row.id) === String(id) && Boolean(row.readAt),
      (row) => ({ ...row, readAt: null }),
    )
    return { ...payload(), changed }
  })
}

export function markAllRead() {
  return mutate(() => {
    ensureLoaded()
    const changed = patchRows(
      (row) => !row.readAt,
      (row, stamp) => ({ ...row, readAt: stamp }),
    )
    return { ...payload(), changed }
  })
}

/** The unread figure the nav badge and the bell quote between reads. */
export function getUnreadCount() {
  if (!ensureLoaded()) return 0
  return scoped().filter(isUnread).length
}

// ---- Realtime ------------------------------------------------------------

const feed = new Set()

function signal(event) {
  feed.forEach((handler) => {
    try {
      handler(event)
    } catch (error) {
      if (import.meta.env.DEV) console.warn('[WAREVO] a notification subscriber failed', error)
    }
  })
}

/**
 * Applies a row that arrived over the wire, so a change made on another device
 * lands in this inbox without a reload. The database row wins on id: it is the one
 * that passed the constraints and the policy.
 */
function applyRemote(change) {
  const record = change?.new ?? change?.old
  const row = fromDb(record)
  if (!row || !ensureLoaded()) return
  if (change.eventType === 'DELETE') {
    rows = rows.filter((candidate) => candidate.id !== row.id)
  } else {
    const known = rows.some((candidate) => candidate.id === row.id)
    rows = known
      ? rows.map((candidate) => (candidate.id === row.id ? { ...candidate, ...row } : candidate))
      : [row, ...rows].sort(byNewest)
  }
  writeStorage()
  signal({ kind: 'remote', action: change.eventType, row: publicRow(row) })
}

let remote = null
let refs = 0

function attachRemote() {
  refs += 1
  if (refs === 1 && supabase) {
    const id = getBusinessId()
    remote = supabase
      .channel(CHANNEL)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: TABLE,
          ...(id ? { filter: `business_id=eq.${id}` } : {}),
        },
        applyRemote,
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' && import.meta.env.DEV) {
          console.warn('[WAREVO] realtime alerts are not arriving, the channel failed to open')
        }
      })
  }
  return () => {
    refs -= 1
    if (refs === 0 && remote && supabase) {
      supabase.removeChannel(remote)
      remote = null
    }
  }
}

/**
 * Subscribes to the feed. Returns the unsubscribe, which every caller must run —
 * an orphan channel keeps a socket open and a context alive.
 */
export function subscribeToNotifications(handler) {
  if (typeof handler !== 'function') return () => {}
  feed.add(handler)
  const detach = attachRemote()
  return () => {
    feed.delete(handler)
    detach()
  }
}

// ---- Wiring --------------------------------------------------------------

// The registers tell us; we never ask them to know we exist.
onStockMovement(recordStockMovement)
onSaleEvent(({ sale }) => recordSale(sale))
onPurchaseEvent(({ purchase, stage, grn, units }) => recordPurchase(purchase, stage, { grn, units }))

// A routing change on the Settings page is a change to this feed: a type switched on
// mid-session has stored rows that belong in the inbox again, and the badge count
// moves with them. Same emitter the registers use, so the bell follows without a
// reload of the page.
onSettingsChange(() => signal({ kind: 'routing' }))
