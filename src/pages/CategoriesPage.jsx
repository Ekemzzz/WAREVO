import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Database,
  FolderPlus,
  Package,
  RefreshCw,
  Search,
  WifiOff,
} from 'lucide-react'

import {
  AccessNote,
  Button,
  EmptyState,
  Modal,
  Select,
  SearchInput,
  Skeleton,
  SkeletonStatCard,
  Spinner,
} from '@/components/common'
import {
  CategoryCard,
  CategoryDeleteDialog,
  CategoryForm,
  CategoryProductsDialog,
  parseSubCategories,
  toCategoryFormState,
} from '@/components/categories'
import { StatCard } from '@/components/dashboard/StatCard'
import PageHeader from '@/components/layout/PageHeader'
import { useCategories } from '@/hooks/useCategories'
import { useDebounce } from '@/hooks/useDebounce'
import { useToast } from '@/context/ToastContext'
import {
  getCategoryProducts,
  planDeletion,
  STRATEGY_DELETE_PRODUCTS,
  STRATEGY_MOVE,
  summarizeCategories,
} from '@/services/categoriesService'
import { formatCurrency, formatNumber } from '@/utils/format'

const statusLabels = { active: 'Active', archived: 'Archived' }

const sortOptions = [
  { value: 'count', label: 'Most products' },
  { value: 'name', label: 'Name (A-Z)' },
  { value: 'value', label: 'Highest stock value' },
]

// Name, code, description and sub-categories all match the search term. 
function matches(category, needle) {
  if (!needle) return true
  const haystack = [
    category.name,
    category.code,
    category.description,
    category.subCategories.join(' '),
  ]
    .join(' ')
    .toLowerCase()
  return haystack.includes(needle)
}

const sorters = {
  count: (a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name),
  name: (a, b) => a.name.localeCompare(b.name),
  value: (a, b) => b.stockValue - a.stockValue || a.name.localeCompare(b.name),
}

//  Tile-shaped skeleton so the loading grid holds the same rhythm as the cards.
function CategoryCardSkeleton() {
  return (
    <div className="relative overflow-hidden rounded-xl border border-edge bg-card p-5">
      <span className="absolute inset-x-0 top-0 h-[3px] bg-white/[0.06]" />
      <div className="flex items-center gap-3">
        <Skeleton className="h-11 w-11 rounded-xl" />
        <div className="flex-1">
          <Skeleton className="h-3.5 w-2/5" />
          <Skeleton className="mt-2 h-2.5 w-1/2" />
        </div>
      </div>
      <div className="mt-4 flex gap-1.5">
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-5 w-20 rounded-full" />
        <Skeleton className="h-5 w-12 rounded-full" />
      </div>
      <div className="mt-5 flex items-end justify-between border-t border-edge pt-4">
        <div>
          <Skeleton className="h-2.5 w-16" />
          <Skeleton className="mt-2 h-3.5 w-24" />
        </div>
        <Skeleton className="h-7 w-24 rounded-lg" />
      </div>
    </div>
  )
}

export default function CategoriesPage() {
  const { push } = useToast()
  const navigate = useNavigate()
  const { status, data, error, busy, reload, create, update, setStatus, remove } = useCategories()
  const [searchParams, setSearchParams] = useSearchParams()

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(() => toCategoryFormState(null))
  const [errors, setErrors] = useState({})
  const [viewingId, setViewingId] = useState(null)
  const [plan, setPlan] = useState(null)
  const [deleteErrors, setDeleteErrors] = useState({})
  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const [statusFilter, setStatusFilter] = useState('')
  const [sortBy, setSortBy] = useState('count')

  const debouncedQuery = useDebounce(query, 200)
  const rows = data?.rows ?? []
  // Cards always describe the whole master, never the filtered view, so searching
  // cannot look like deleting stock value.
  const summary = useMemo(() => (data ? summarizeCategories(rows) : null), [data, rows])

  const visible = useMemo(() => {
    const needle = debouncedQuery.trim().toLowerCase()
    return rows
      .filter((row) => matches(row, needle))
      .filter((row) => (statusFilter ? row.status === statusFilter : true))
      .sort(sorters[sortBy])
  }, [rows, debouncedQuery, statusFilter, sortBy])

  const viewingRow = viewingId == null ? null : rows.find((row) => row.id === viewingId) ?? null
  const viewingProducts = useMemo(
    // Re-read while the dialog is open so the listing matches the card behind it.
    () => (viewingRow ? getCategoryProducts(viewingRow.id) : []),
    [viewingRow, rows],
  )

  const filtersActive = Boolean(debouncedQuery.trim()) || Boolean(statusFilter)

  // `?q=` keeps this grid deep-linkable, exactly like the Products toolbar.
  useEffect(() => {
    const next = debouncedQuery.trim()
    if (next === (searchParams.get('q') ?? '')) return
    const params = new URLSearchParams(searchParams)
    if (next) params.set('q', next)
    else params.delete('q')
    setSearchParams(params, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery])

  const clearFilters = () => {
    setQuery('')
    setStatusFilter('')
    setSortBy('count')
  }

  const setField = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const openCreate = () => {
    setEditing(null)
    setForm(toCategoryFormState(null))
    setErrors({})
    setFormOpen(true)
  }

  const openEdit = (category) => {
    setEditing(category)
    setForm(toCategoryFormState(category))
    setErrors({})
    setViewingId(null)
    setFormOpen(true)
  }

  const payload = () => ({
    name: form.name,
    code: form.code,
    status: form.status,
    description: form.description,
    subCategories: parseSubCategories(form.subCategoriesText),
    image: form.image,
  })

  const saveCategory = async (event) => {
    event.preventDefault()
    try {
      if (editing) {
        const row = await update(editing.id, payload())
        push({
          title: 'Category updated',
          description: row.moved
            ? `${row.name} saved · ${row.moved} product${row.moved === 1 ? '' : 's'} re-tagged from ${editing.name}.`
            : `${row.name} saved.`,
          tone: 'success',
        })
      } else {
        const row = await create(payload())
        push({
          title: 'Category created',
          description: `${row.name} (${row.code}) now belongs to ${data?.business?.name ?? 'your business'}.`,
          tone: 'success',
        })
      }
      setFormOpen(false)
      setEditing(null)
    } catch (failure) {
      if (failure?.fields) {
        setErrors(failure.fields)
        push({
          title: 'Check the highlighted fields',
          description: 'Nothing was saved yet.',
          tone: 'warning',
        })
        return
      }
      push({
        title: editing ? 'Could not update category' : 'Could not create category',
        description: failure?.message ?? 'The write did not go through. Try again.',
        tone: 'danger',
      })
    }
  }

  const toggleArchive = async (category) => {
    const next = category.status === 'archived' ? 'active' : 'archived'
    try {
      await setStatus(category.id, next)
      push({
        title: next === 'archived' ? 'Category archived' : 'Category restored',
        description:
          next === 'archived'
            ? `${category.name} keeps its ${category.productCount} product(s) but leaves the product picker.`
            : `${category.name} is available to new products again.`,
        tone: next === 'archived' ? 'warning' : 'success',
      })
    } catch (failure) {
      push({
        title: 'Could not change the category',
        description: failure?.message ?? 'Its status is unchanged.',
        tone: 'danger',
      })
    }
  }

  // The plan is computed before the dialog opens, so the user sees exactly what is
  // at stake and the confirm button stays locked until a strategy is chosen.
  const askDelete = (category) => {
    try {
      setDeleteErrors({})
      setPlan(planDeletion(category.id))
    } catch (failure) {
      push({
        title: 'Could not check that category',
        description: failure?.message ?? 'Nothing was deleted.',
        tone: 'danger',
      })
    }
  }

  const confirmDelete = async ({ strategy, targetName }) => {
    const category = plan.category
    try {
      const result = await remove(category.id, { strategy, targetName })
      setPlan(null)
      if (result.strategy === STRATEGY_MOVE) {
        push({
          title: `${category.name} deleted`,
          description: `${result.moved} product${result.moved === 1 ? '' : 's'} moved to ${targetName}.`,
          tone: 'success',
        })
      } else if (result.strategy === STRATEGY_DELETE_PRODUCTS) {
        push({
          title: `${category.name} and ${result.deletedProducts} product${result.deletedProducts === 1 ? '' : 's'} deleted`,
          description:
            result.writtenOff > 0
              ? `${formatNumber(result.writtenOff)} units on hand were written off in the stock ledger.`
              : 'None of the SKUs held stock, so no write-off entry was needed.',
          tone: 'danger',
        })
      } else {
        push({
          title: `${category.name} deleted`,
          description: 'The category was empty, so no product was touched.',
          tone: 'success',
        })
      }
    } catch (failure) {
      if (failure?.fields) {
        setDeleteErrors(failure.fields)
        push({
          title: 'Pick a strategy',
          description: Object.values(failure.fields)[0] ?? 'Choose where the products should go.',
          tone: 'warning',
        })
        return
      }
      if (failure?.name === 'CategoryInUseError') {
        push({
          title: 'Category still has products',
          description: `${failure.category} holds ${failure.productCount} product(s). Move them or delete them explicitly.`,
          tone: 'warning',
        })
        return
      }
      push({
        title: 'Delete failed',
        description: failure?.message ?? 'The category is still in your master.',
        tone: 'danger',
      })
    }
  }

  return (
    <div>
      <PageHeader
        title="Categories"
        description="Group products into categories and sub-categories for filtering, valuation and reporting."
      >
        <Button onClick={openCreate} disabled={status !== 'ready'}>
          <FolderPlus className="h-4 w-4" />
          Add Category
        </Button>
      </PageHeader>

      {status === 'loading' && (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <SkeletonStatCard key={index} />
            ))}
          </section>
          <section className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
            {Array.from({ length: 6 }, (_, index) => (
              <CategoryCardSkeleton key={index} />
            ))}
          </section>
        </>
      )}

      {status === 'error' && (
        <EmptyState
          icon={WifiOff}
          title="Categories could not be loaded"
          description={error?.message ?? 'The category query did not return.'}
        >
          <Button onClick={reload}>
            <RefreshCw className="h-4 w-4" />
            Try again
          </Button>
        </EmptyState>
      )}

      {status === 'ready' && summary && (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Categories"
              value={formatNumber(summary.categories)}
              icon="grid"
              tone="accent"
              index={0}
              caption={`${summary.active} active · ${summary.archived} archived`}
            />
            <StatCard
              label="Products Mapped"
              value={formatNumber(summary.mapped)}
              icon="bag-pin"
              tone="teal"
              index={1}
              caption={`${formatNumber(summary.subCategories)} sub-categories · ${summary.empty} empty`}
            />
            <StatCard
              label="Stock Value"
              value={formatCurrency(summary.stockValue)}
              icon="growth"
              tone="accent"
              index={2}
              caption={`${formatCurrency(summary.retailValue)} retail · ${summary.largest?.name ?? '—'} has the most products`}
            />
            <StatCard
              label="Unfiled SKUs"
              value={formatNumber(summary.unfiled)}
              icon="open-box"
              tone={summary.unfiled > 0 ? 'danger' : 'teal'}
              index={3}
              caption={
                summary.unfiled > 0
                  ? 'Products point at a category that no longer exists'
                  : 'Every product sits in one of your categories'
              }
            />
          </section>

          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-edge bg-card/60 px-4 py-3">
            <SearchInput
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onClear={() => setQuery('')}
              placeholder="Search name, code, sub-category…"
            />
            <Select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="Filter by status"
              wrapperClassName="w-36"
            >
              <option value="">All Statuses</option>
              {(data.facets.statuses ?? Object.keys(statusLabels)).map((value) => (
                <option key={value} value={value}>
                  {statusLabels[value] ?? value}
                </option>
              ))}
            </Select>
            <Select
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value)}
              aria-label="Sort categories"
              wrapperClassName="w-44"
            >
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            {filtersActive && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Reset
              </Button>
            )}
          </div>

          {/* Names the register the master came from, in the same words the Products
              page uses. The seed and mockData hold the same five categories, so the
              counts agreeing is not evidence of anything — this line is. */}
          <p className="mt-3 flex items-center gap-2 text-xs text-mute/70">
            <Database className="h-3.5 w-3.5 shrink-0 text-teal-soft" />
            {formatNumber(rows.length)} categories read from {data.persistedIn}
          </p>

          {/* Says so when the table refused the read, rather than letting the demo
              master stand in quietly behind cards that look populated. */}
          {data.syncFailure && (
            <div className="mt-3">
              <AccessNote>
                {data.source === 'demo'
                  ? `These are the demo categories, not the workspace’s: ${data.syncFailure}`
                  : data.syncFailure}
              </AccessNote>
            </div>
          )}

          <section className="mt-4">
            {rows.length === 0 ? (
              <EmptyState
                icon={FolderPlus}
                title="No categories yet"
                description="Create your first category to group products, drive filters and split valuation."
              >
                <Button onClick={openCreate}>
                  <FolderPlus className="h-4 w-4" />
                  Add Category
                </Button>
              </EmptyState>
            ) : visible.length === 0 ? (
              <EmptyState
                icon={Search}
                title="No categories match this search"
                description={`Nothing in ${data.business?.name ?? 'your business'} matches “${debouncedQuery.trim()}”${statusFilter ? ` with status ${statusLabels[statusFilter]}` : ''}.`}
              >
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              </EmptyState>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {visible.map((category) => (
                  <CategoryCard
                    key={category.id}
                    category={category}
                    onViewProducts={(row) => setViewingId(row.id)}
                    onEdit={openEdit}
                    onToggleArchive={toggleArchive}
                    onDelete={askDelete}
                  />
                ))}

                {/* Create tile keeps the grid rhythm and doubles as an empty CTA */}
                <button
                  type="button"
                  onClick={openCreate}
                  className="flex min-h-[218px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-edge bg-card/40 text-mute transition-colors hover:border-teal/50 hover:bg-white/[0.03] hover:text-ink"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent/10 text-accent">
                    <FolderPlus className="h-5 w-5" />
                  </span>
                  <span className="text-sm font-medium">Add a category</span>
                  <span className="max-w-[220px] text-center text-xs text-mute/70">
                    Categories drive product filters, valuation groups and report breakdowns.
                  </span>
                </button>
              </div>
            )}
          </section>
        </>
      )}

      {/* Create / edit dialog */}
      <Modal
        open={formOpen}
        onClose={() => (busy ? undefined : setFormOpen(false))}
        size="lg"
        title={editing ? `Edit ${editing.name}` : 'Add category'}
        description="Categories appear in product forms, filters and every valuation report."
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="category-form" disabled={busy}>
              {busy && <Spinner className="h-4 w-4 text-[#04231a]" />}
              {editing ? 'Save changes' : 'Create category'}
            </Button>
          </>
        }
      >
        <CategoryForm
          values={form}
          errors={errors}
          onChange={setField}
          onSubmit={saveCategory}
          busy={busy}
          originalName={editing?.name ?? null}
          productCount={editing?.productCount ?? 0}
        />
      </Modal>

      {/* Products belonging to a category */}
      <Modal
        open={viewingRow !== null}
        onClose={() => setViewingId(null)}
        size="xl"
        title={viewingRow ? `${viewingRow.name} products` : ''}
        description={
          viewingRow
            ? `${formatNumber(viewingRow.productCount)} SKUs · ${formatNumber(viewingRow.units)} units · ${viewingRow.subCategories.length} sub-categories`
            : ''
        }
        footer={
          <>
            <Link
              to={`/products?q=${encodeURIComponent(viewingRow?.name ?? '')}`}
              onClick={() => setViewingId(null)}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-edge px-4 text-sm text-mute transition-colors hover:border-teal/60 hover:bg-accent/5 hover:text-ink"
            >
              <Package className="h-4 w-4" />
              Open in Products
            </Link>
            <Button variant="secondary" onClick={() => setViewingId(null)}>
              Close
            </Button>
            <Button onClick={() => openEdit(viewingRow)}>Edit category</Button>
          </>
        }
      >
        <CategoryProductsDialog
          category={viewingRow}
          products={viewingProducts}
          onEditProduct={(product) => {
            // The Products toolbar owns SKU editing; hand off with the row filtered in.
            setViewingId(null)
            navigate(`/products?q=${encodeURIComponent(product.sku)}`)
          }}
        />
      </Modal>

      <CategoryDeleteDialog
        open={plan !== null}
        plan={plan}
        busy={busy && plan !== null}
        errors={deleteErrors}
        onClose={() => setPlan(null)}
        onConfirm={confirmDelete}
      />
    </div>
  )
}
