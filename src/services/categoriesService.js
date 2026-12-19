// ---------------------------------------------------------------------------
// Category master data access.
//
// Owns the category list for ONE business. Every read is filtered by the
// session's businessId and every write is refused for a row the session does not
// own, so "each category belongs to the authenticated business" is a property of
// the data layer rather than a promise the UI makes.
//
// Product figures (counts, stock value) are never stored here: they are summed
// from the live catalog through productsService, which keeps the Products page
// and this page in agreement. The dependency runs one way — productsService
// registers its category source with this module and never imports it.
//
// Nothing here formats for display — the page turns numbers into currency.
// ---------------------------------------------------------------------------

import { categories as seedCategories, categoryColors } from '@/data/mockData'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import {
  countProductsByCategory,
  deleteProductsByCategory,
  ensureCatalog,
  getCatalog,
  listProductsByCategory,
  moveProductsByCategory,
  registerCategoryPrimer,
  registerCategorySource,
  resyncCatalog,
} from '@/services/productsService'
import {
  belongsToCurrentBusiness,
  getBusinessId,
  getCurrentBusiness,
  requireBusiness,
} from '@/services/sessionService'

const READ_LATENCY_MS = 450
const WRITE_LATENCY_MS = 600

/** Deletion strategies for a category that still holds products. */
export const STRATEGY_BLOCK = 'block'
export const STRATEGY_MOVE = 'move'
export const STRATEGY_DELETE_PRODUCTS = 'delete-products'

/** A rejected write carries field errors so the form can show them inline. */
export class CategoryValidationError extends Error {
  constructor(fields) {
    super('Some fields need attention')
    this.name = 'CategoryValidationError'
    this.fields = fields
  }
}

/**
 * Thrown when a category is deleted while it still holds products and the caller
 * has not chosen a strategy. Carries the plan so the dialog can offer one.
 */
export class CategoryInUseError extends Error {
  constructor(category, productCount) {
    super(`${category} still contains ${productCount} product(s)`)
    this.name = 'CategoryInUseError'
    this.category = category
    this.productCount = productCount
  }
}

const snapshot = (row) => ({ ...row, subCategories: [...row.subCategories] })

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

// ---- Live table ----------------------------------------------------------

function normalize(row) {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    status: row.status === 'archived' ? 'archived' : 'active',
    description: row.description ?? '',
    subCategories: [...(row.subCategories ?? [])],
    color: row.color ?? categoryColors[row.name] ?? '#2dd4bf',
    image: row.image ?? '',
    businessId: row.businessId ?? null,
  }
}

/**
 * Seed rows belong to the signed-in business. One row is filed under a different
 * business on purpose: it proves the scoping filter works instead of asserting it.
 * Once the table is behind the screen (`ensureCategories`) this whole block is
 * replaced by its rows, and the foreign row with it — the table cannot return a
 * category that is not ours, so there is nothing left to filter. Its
 * `products`/`stockValue` columns from mockData are deliberately dropped in both
 * cases — those figures are derived, never stored.
 */
const FOREIGN_BUSINESS_ID = 'biz_northwind_demo'

let master = [
  ...seedCategories.map((row) => normalize({ ...row, businessId: getBusinessId() })),
  normalize({
    id: 900,
    name: 'Industrial Safety',
    code: 'IND',
    status: 'active',
    subCategories: ['Harnesses', 'Signage'],
    color: '#64748b',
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
  if (!row) throw new Error('That category no longer exists')
  if (!belongsToCurrentBusiness(row)) {
    throw new Error('That category belongs to a different business')
  }
  return row
}

const productsIn = (name) => listProductsByCategory(name)

/** Live figures for one category, summed from the catalog. */
function figuresFor(rows) {
  const catalog = getCatalog()
  const byCategory = new Map()
  catalog.forEach((product) => {
    const list = byCategory.get(product.category) ?? []
    list.push(product)
    byCategory.set(product.category, list)
  })

  return rows.map((row) => {
    const items = byCategory.get(row.name) ?? []
    const units = items.reduce((sum, product) => sum + product.quantity, 0)
    return {
      ...row,
      productCount: items.length,
      units,
      stockValue: Number(items.reduce((sum, p) => sum + p.quantity * p.costPrice, 0).toFixed(2)),
      retailValue: Number(items.reduce((sum, p) => sum + p.quantity * p.sellingPrice, 0).toFixed(2)),
      low: items.filter((product) => product.status === 'low').length,
      out: items.filter((product) => product.status === 'out').length,
    }
  })
}

/**
 * Publishes the selectable names so product forms and filters stay current.
 * The getter is live rather than a snapshot: a rename re-files products after
 * this runs, and the catalog must see the names as they are now.
 */
function publish() {
  registerCategorySource(() => {
    const active = ownedRows()
      .filter((row) => row.status === 'active')
      .map((row) => row.name)
    const inUse = [...new Set(getCatalog().map((product) => product.category))]
    return [...active, ...inUse.filter((name) => !active.includes(name))]
  })
}

publish()
//  The product side reads the same master, so it is handed the loader as well as
//  the getter: without it, a category created in the table would not be selectable
//  on the Products page until someone visited Categories first.
registerCategoryPrimer(ensureCategories)

// ---- Validation ----------------------------------------------------------

const CODE_PATTERN = /^[A-Z][A-Z0-9]{1,4}$/
const hasValue = (value) => String(value ?? '').trim() !== ''
const nameKey = (value) => String(value ?? '').trim().toLowerCase()

/**
 * Field rules for the category form, checked against the current business only:
 * another workspace may already use the same name or code. Returns `{}` when the
 * record is storable.
 */
export function validateCategory(input, { excludingId = null, rows = ownedRows() } = {}) {
  const errors = {}

  const name = String(input.name ?? '').trim()
  if (!name) errors.name = 'Category name is required'
  else if (name.length > 40) errors.name = 'Keep the name under 40 characters'
  else if (rows.some((row) => row.id !== excludingId && nameKey(row.name) === nameKey(name)))
    errors.name = `${name} already exists in this business`

  const code = (input.code ? String(input.code) : name.slice(0, 3)).trim().toUpperCase()
  if (!code) errors.code = 'Short code is required'
  else if (!CODE_PATTERN.test(code)) errors.code = '2-5 letters or digits, starting with a letter'
  else if (rows.some((row) => row.id !== excludingId && row.code === code))
    errors.code = `${code} is already used by another category`

  if (!['active', 'archived'].includes(input.status))
    errors.status = 'Pick active or archived'

  const description = String(input.description ?? '').trim()
  if (description.length > 160) errors.description = 'Keep the description under 160 characters'

  const subs = (input.subCategories ?? []).map((sub) => String(sub).trim()).filter(Boolean)
  if (subs.length > 12) errors.subCategories = 'Twelve sub-categories is plenty'
  else if (subs.some((sub) => sub.length > 32))
    errors.subCategories = 'Keep each sub-category under 32 characters'
  else if (new Set(subs.map(nameKey)).size !== subs.length)
    errors.subCategories = 'Sub-categories must be unique'

  // Same acceptance as a product photo: a link, an inline upload, or a path
  // served out of public/. Empty means "show the short code instead".
  const image = String(input.image ?? '').trim()
  if (image && !/^(https?:\/\/|data:image\/|\/)/i.test(image))
    errors.image = 'Upload a file or paste a direct image link'

  return errors
}

function toRecord(input) {
  const name = String(input.name).trim()
  return {
    name,
    code: (input.code ? String(input.code) : name.slice(0, 3)).trim().toUpperCase(),
    status: input.status === 'archived' ? 'archived' : 'active',
    description: String(input.description ?? '').trim(),
    subCategories: (input.subCategories ?? []).map((sub) => String(sub).trim()).filter(Boolean),
    image: String(input.image ?? '').trim(),
  }
}

// ---- Reads ---------------------------------------------------------------

/** The category master for this business, with live product figures attached. */
export function getCategories() {
  return figuresFor(ownedRows())
}

export async function fetchCategories() {
  // Every count on this page is summed from the catalog, so the catalog is read
  // first even though the two masters come from separate tables.
  await ensureCatalog()
  await ensureCategories()
  const rows = figuresFor(ownedRows())
  const catalog = getCatalog()
  const names = new Set(ownedRows().map((row) => row.name))
  return read({
    rows,
    business: getCurrentBusiness(),
    // Honest counter for the visibility note: rows that exist but are not ours.
    // Against the table this is zero by construction — the read is scoped, so a
    // category belonging to another business was never in the list to filter out.
    scopedOut: master.length - ownedRows().length,
    facets: { statuses: ['active', 'archived'] },
    // The same convention the Products page keeps: the screen states which register
    // it is reading, because the seed was generated from mockData and agrees with
    // it to the unit, so identical figures prove nothing on their own.
    persistedIn: isSupabaseConfigured ? 'PostgreSQL' : 'this browser',
    source: categoriesOrigin,
    syncFailure: categoriesSyncFailure,
    integrity: {
      // Products filed under a name this business no longer has a master row for.
      orphans: catalog.filter((product) => !names.has(product.category)).length,
    },
  })
}

export function getCategory(id) {
  const row = findOwned(id)
  return figuresFor([row])[0]
}

/** Products filed under a category, newest value first. */
export function getCategoryProducts(id) {
  const row = findOwned(id)
  return productsIn(row.name).sort((a, b) => b.quantity * b.costPrice - a.quantity * a.costPrice)
}

/** Categories another business could never be shown, for the visibility note. */
export function getActiveCategoryOptions(excludeId = null) {
  return ownedRows()
    .filter((row) => row.id !== excludeId && row.status === 'active')
    .map((row) => ({ value: row.name, label: row.name }))
}

/**
 * What deleting a category would do. Pure — the page renders this and the user
 * picks a strategy before anything is written.
 */
export function planDeletion(id) {
  const row = findOwned(id)
  const products = productsIn(row.name)
  const targets = getActiveCategoryOptions(row.id)
  return {
    category: snapshot(row),
    productCount: products.length,
    units: products.reduce((sum, product) => sum + product.quantity, 0),
    stockValue: Number(products.reduce((sum, p) => sum + p.quantity * p.costPrice, 0).toFixed(2)),
    needsStrategy: products.length > 0,
    canMove: targets.length > 0,
    targets,
    products,
  }
}

// ---- PostgreSQL ----------------------------------------------------------
//
// The table holds the master; the figures stay derived. Nothing below writes a
// product count or a stock value, because `categories` has no column for either —
// productsService owns those, so a card on this page and a row on the Products
// page are the same sum read twice rather than two numbers that drift apart.

/** 'demo' while mockData is behind the screen, 'supabase' once the table is. */
let categoriesOrigin = 'demo'
let categoriesSyncFailure = null
let categoriesLoadedFor = null
let categoriesLoading = null

// PostgREST caps a response at the project's max-rows setting, 1000 by default.
const PAGE_CEILING = 1000

export function getCategoriesOrigin() {
  return categoriesOrigin
}

/** Why the master is demo data rather than the table, when it is. */
export function getCategoriesSyncFailure() {
  return categoriesSyncFailure
}

/** True when the table — not mockData — is behind the screen. */
function isLive() {
  return categoriesOrigin === 'supabase' && Boolean(supabase)
}

function dbProblem(error, subject) {
  return new Error(`${subject} was refused by the workspace: ${error.message}`)
}

/**
 * A categories row as the table stores it, in the shape the page reads.
 *
 * `color` is resolved here rather than stored: a null column means nobody chose a
 * tint, and normalize() then applies the mockData palette or the default. Writing
 * that fallback into the row would freeze today's palette into the master, which
 * is why toDbCategory never sends the column either.
 */
function fromDbCategory(row) {
  return normalize({
    // bigint ids arrive as strings over the REST interface; every lookup in the
    // app compares them with === against a number.
    id: Number(row.id),
    businessId: row.business_id,
    name: row.name,
    code: row.code ?? '',
    status: row.status,
    description: row.description ?? '',
    subCategories: row.sub_categories ?? [],
    color: row.color ?? null,
    image: row.image ?? '',
  })
}

/** Editable columns. `color` is absent on purpose, see fromDbCategory(). */
function toDbCategory(record) {
  return {
    name: record.name,
    code: record.code || null,
    status: record.status,
    description: record.description || null,
    sub_categories: record.subCategories,
    image: record.image || null,
  }
}

async function loadFromDb(businessId) {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('business_id', businessId)
    .order('name', { ascending: true })
  if (error) return { message: error.message }

  const rows = (data ?? []).map(fromDbCategory)
  return {
    rows,
    warning:
      rows.length === PAGE_CEILING
        ? `The category master hit the ${PAGE_CEILING}-row read ceiling, so what the page shows is partial.`
        : null,
  }
}

/**
 * Points the module at this workspace's categories, once per business.
 *
 * Memoised on the business id and on an in-flight promise, the same shape as
 * ensureCatalog(): the services that read the master synchronously (suppliers,
 * reports, and productsService through the registered source) each await the same
 * round trip rather than issuing four.
 *
 * A signed-in workspace with no categories is shown as empty. Falling back to the
 * demo master there would be the comfortable wrong answer — it is the same shape
 * as an RLS policy that quietly filters everything out.
 */
export function ensureCategories() {
  if (!isSupabaseConfigured || !supabase) return Promise.resolve(false)
  const id = getBusinessId()
  if (!id) return Promise.resolve(false)
  if (categoriesLoadedFor === id) return Promise.resolve(true)
  if (categoriesLoading) return categoriesLoading

  categoriesLoading = loadFromDb(id)
    .then((result) => {
      if (!result) {
        categoriesSyncFailure = 'The category master could not be read.'
        return false
      }
      if (result.message) {
        categoriesSyncFailure = result.message
        return false
      }
      master = result.rows
      // The counter has to clear the highest id the table handed out, or the next
      // local row is created with an id something already has.
      sequence = Math.max(0, ...master.map((row) => row.id)) + 1
      categoriesOrigin = 'supabase'
      categoriesLoadedFor = id
      categoriesSyncFailure = result.warning ?? null
      // The product picker reads this module's names, so a master that changed
      // source has to be republished, not just replaced.
      publish()
      return true
    })
    .finally(() => {
      categoriesLoading = null
    })

  return categoriesLoading
}

/** Writes the row and returns it as the table saved it. */
async function insertCategoryOnDb(businessId, record) {
  const { data, error } = await supabase
    .from('categories')
    .insert({ business_id: businessId, ...toDbCategory(record) })
    .select('*')
    .single()
  if (error) throw dbProblem(error, record.name)

  const row = fromDbCategory(data)
  master = [...master, row]
  // The identity comes from the database, so the local counter only has to stay
  // clear of it rather than predict it.
  sequence = Math.max(sequence, row.id + 1)
  publish()
  return row
}

async function patchCategoryOnDb(row, payload) {
  const { data, error } = await supabase
    .from('categories')
    .update(payload)
    .eq('id', row.id)
    .eq('business_id', row.businessId ?? getBusinessId())
    .select('*')
    .single()
  if (error) throw dbProblem(error, row.name)

  const updated = fromDbCategory(data)
  master = master.map((item) => (item.id === updated.id ? updated : item))
  publish()
  return updated
}

// ---- Writes --------------------------------------------------------------

export async function createCategory(input) {
  const business = requireBusiness()
  const errors = validateCategory(input)
  if (Object.keys(errors).length > 0) throw new CategoryValidationError(errors)

  if (isLive()) return figuresFor([await insertCategoryOnDb(business.id, toRecord(input))])[0]

  return write(() => {
    const row = normalize({ ...toRecord(input), id: sequence++, businessId: business.id })
    master = [...master, row]
    publish()
    return figuresFor([row])[0]
  })
}

/**
 * Saves a category and keeps the catalog consistent: if the name changed, every
 * product filed under the old name is re-filed, so no SKU points at a category
 * that no longer exists. `moved` tells the page how many were re-tagged.
 *
 * Against the table the re-filing is not this module's job: the foreign key is
 * ON UPDATE CASCADE, so the one UPDATE that renames the master moves the SKUs with
 * it. What is still this module's job is the copy of the catalog it keeps in
 * memory — after a cascade the guess is stale, so it is dropped and read back.
 */
export async function updateCategory(id, input) {
  const existing = findOwned(id)
  const errors = validateCategory(input, { excludingId: id })
  if (Object.keys(errors).length > 0) throw new CategoryValidationError(errors)

  if (isLive()) {
    const record = toRecord(input)
    const renamed = existing.name !== record.name
    // Counted before the write, because the statement that renames the category
    // is the statement that re-files the products; after it, nothing is left
    // under the old name to count.
    const moved = renamed ? countProductsByCategory(existing.name) : 0
    const row = await patchCategoryOnDb(existing, toDbCategory(record))
    if (renamed && moved > 0) await resyncCatalog()
    return { ...figuresFor([row])[0], moved }
  }

  const updated = await write(() => {
    const row = normalize({ ...existing, ...toRecord(input) })
    master = master.map((item) => (item.id === id ? row : item))
    publish()
    return figuresFor([row])[0]
  })

  if (existing.name !== updated.name && countProductsByCategory(existing.name) > 0) {
    const result = await moveProductsByCategory({ from: existing.name, to: updated.name })
    return { ...updated, moved: result.moved }
  }
  return { ...updated, moved: 0 }
}

/** Flips active/archived. Archiving keeps products intact by design. */
export async function setCategoryStatus(id, status) {
  const row = findOwned(id)
  const next = status === 'archived' ? 'archived' : 'active'

  if (isLive()) return figuresFor([await patchCategoryOnDb(row, { status: next })])[0]

  return write(() => {
    master = master.map((item) =>
      item.id === row.id ? normalize({ ...item, status: next }) : item,
    )
    publish()
    return figuresFor([master.find((item) => item.id === row.id)])[0]
  })
}

/**
 * Deletes a category, refusing to orphan products.
 *
 * With `strategy: 'block'` (the default) a category that still holds products
 * throws `CategoryInUseError` and nothing is written. `'move'` re-files them
 * into another of this business's active categories; `'delete-products'` removes
 * them and writes their stock off in the movement ledger. The final check runs
 * against the live catalog, so even a caller that skipped the dialog cannot
 * delete a category that still contains products.
 *
 * Against the table the same guard exists twice over: `products_category_per_business`
 * is ON DELETE RESTRICT, so the database refuses the row while any SKU still names
 * it. The application check runs first because it can put the refusal into words
 * the dialog already knows how to render.
 */
export async function deleteCategory(id, { strategy = STRATEGY_BLOCK, targetName = null } = {}) {
  const row = findOwned(id)
  const count = countProductsByCategory(row.name)
  const outcome = { name: row.name, strategy, moved: 0, deletedProducts: 0, writtenOff: 0 }

  if (count > 0) {
    if (strategy === STRATEGY_MOVE) {
      const target = ownedRows().find((item) => item.name === targetName && item.id !== row.id)
      if (!target) {
        throw new CategoryValidationError({
          targetName: 'Pick one of your active categories to move into',
        })
      }
      if (target.status !== 'active') {
        throw new CategoryValidationError({ targetName: `${target.name} is archived` })
      }
      const result = await moveProductsByCategory({ from: row.name, to: target.name })
      outcome.moved = result.moved
    } else if (strategy === STRATEGY_DELETE_PRODUCTS) {
      const result = await deleteProductsByCategory(row.name)
      outcome.deletedProducts = result.deleted
      outcome.writtenOff = result.writtenOff
    } else {
      throw new CategoryInUseError(row.name, count)
    }
  }

  const still = countProductsByCategory(row.name)
  if (still > 0) throw new CategoryInUseError(row.name, still)

  if (isLive()) {
    const { error } = await supabase
      .from('categories')
      .delete()
      .eq('id', row.id)
      .eq('business_id', row.businessId ?? getBusinessId())
    if (error) throw dbProblem(error, row.name)

    master = master.filter((item) => item.id !== row.id)
    publish()
    return { ...outcome, productCount: count }
  }

  return write(() => {
    master = master.filter((item) => item.id !== row.id)
    publish()
    return { ...outcome, productCount: count }
  })
}

// ---- Figures for the header cards ----------------------------------------

export function summarizeCategories(rows, { products = getCatalog() } = {}) {
  const mapped = rows.reduce((sum, row) => sum + row.productCount, 0)
  const names = new Set(rows.map((row) => row.name))
  const largest = rows.reduce(
    (best, row) => (best === null || row.productCount > best.productCount ? row : best),
    null,
  )
  return {
    categories: rows.length,
    active: rows.filter((row) => row.status === 'active').length,
    archived: rows.filter((row) => row.status === 'archived').length,
    mapped,
    unfiled: products.filter((product) => !names.has(product.category)).length,
    subCategories: rows.reduce((sum, row) => sum + row.subCategories.length, 0),
    empty: rows.filter((row) => row.productCount === 0).length,
    stockValue: Number(rows.reduce((sum, row) => sum + row.stockValue, 0).toFixed(2)),
    retailValue: Number(rows.reduce((sum, row) => sum + row.retailValue, 0).toFixed(2)),
    largest: largest ? { name: largest.name, count: largest.productCount } : null,
  }
}
