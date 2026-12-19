import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  Building2,
  CircleDashed,
  Database,
  LayoutGrid,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Table2,
  TriangleAlert,
  Truck,
  WifiOff,
} from 'lucide-react'

import {
  AccessNote,
  Button,
  Card,
  EmptyState,
  Modal,
  SearchInput,
  Select,
  SkeletonStatCard,
  SkeletonTable,
  Spinner,
  Tabs,
} from '@/components/common'
import {
  DeleteSupplierDialog,
  SupplierCard,
  SupplierDetail,
  SupplierForm,
  buildSupplierColumns,
  toSupplierFormState,
  toSupplierPayload,
} from '@/components/suppliers'
import { StatCard } from '@/components/dashboard/StatCard'
import PageHeader from '@/components/layout/PageHeader'
import { RecordTable } from '@/components/table/RecordTable'
import { useSuppliers } from '@/hooks/useSuppliers'
import { useDebounce } from '@/hooks/useDebounce'
import { useToast } from '@/context/ToastContext'
import {
  planDeletion,
  purchaseHistory,
  summarizeSuppliers,
  suppliedProducts,
} from '@/services/suppliersService'
import { formatCurrencyWhole, formatDate, formatNumber } from '@/utils/format'
import { COUNTRY_UNSTATED, SUPPLIER_STATUS_LIST, countryOf } from '@/utils/suppliers'

/** What the register — not the record — says about a supplier. Table and cards share it. */
const standingOptions = [
  { value: 'awaiting', label: 'Goods still awaiting' },
  { value: 'overdue', label: 'An order past its date' },
  { value: 'owed', label: 'Money still owed' },
  { value: 'never', label: 'Never ordered from' },
  { value: 'unreachable', label: 'No contact route' },
  { value: 'gaps', label: 'Record has gaps' },
  { value: 'deletable', label: 'Safe to delete' },
]

function matchesStanding(row, value) {
  if (value === 'awaiting') return row.awaitingUnits > 0
  if (value === 'overdue') return row.overdueOrders > 0
  if (value === 'owed') return row.owed > 0
  if (value === 'never') return row.orders === 0
  if (value === 'unreachable') return !row.reachable
  if (value === 'gaps') return row.gaps.length > 0
  if (value === 'deletable') return row.deletable
  return true
}

//  Every field a directory search reads, so the table and the cards match the same text.
const SEARCH_FIELDS = [
  'name',
  'businessName',
  'contact',
  'email',
  'phone',
  'address',
  'notes',
  'categories',
]

// Directory-wide text match, used by the card view (the table has its own). 
function matchesText(row, needle) {
  if (!needle) return true
  const haystack = SEARCH_FIELDS.map((key) => row[key] ?? []).join(' ').toLowerCase()
  return haystack.includes(needle)
}


//  The supplier directory.

//  Two views of one master: a searchable table (the standard RecordTable toolbar, so
//  `?q=` works the same here as on Products, Sales and Purchases) and a card directory
//  for reading the relationships. Both are scoped to the signed-in business, and every
//  figure, orders held, units awaiting, money owed, SKUs supplied, delivery history
//  is measured from the purchase register rather than stored on the row, so nothing on
//  this page can drift from the Purchases page behind it.
 
export default function SuppliersPage() {
  const { push } = useToast()
  const navigate = useNavigate()
  const { status, data, error, busy, reload, create, update, setStatus, remove } = useSuppliers()
  const [searchParams, setSearchParams] = useSearchParams()

  const [tab, setTab] = useState('all')
  const [view, setView] = useState('table')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(() => toSupplierFormState(null))
  const [errors, setErrors] = useState({})
  const [detailId, setDetailId] = useState(null)
  const [plan, setPlan] = useState(null)
  const [deleteErrors, setDeleteErrors] = useState({})

  // The card view owns its toolbar, but shares `?q=` with the table so switching views
  // keeps the term the user is working on.
  const urlQuery = searchParams.get('q') ?? ''
  const [query, setQuery] = useState(urlQuery)
  const [category, setCategory] = useState('')
  const [country, setCountry] = useState('')
  const debouncedQuery = useDebounce(query, 250)

  const rows = data?.rows ?? []
  const summary = useMemo(() => (data ? summarizeSuppliers(rows) : null), [data, rows])

  const lifecycle = useMemo(
    () => (tab === 'all' ? rows : rows.filter((row) => row.status === tab)),
    [rows, tab],
  )

  const tabCounts = useMemo(() => {
    const counts = { all: rows.length }
    SUPPLIER_STATUS_LIST.forEach((spec) => {
      counts[spec.value] = rows.filter((row) => row.status === spec.value).length
    })
    return counts
  }, [rows])

  const cardRows = useMemo(() => {
    const needle = debouncedQuery.trim().toLowerCase()
    return lifecycle
      .filter((row) => matchesText(row, needle))
      .filter((row) => (category ? row.categories.includes(category) : true))
      .filter((row) => (country ? (countryOf(row.address) || COUNTRY_UNSTATED) === country : true))
      .sort((a, b) => b.orders - a.orders || a.name.localeCompare(b.name))
  }, [lifecycle, debouncedQuery, category, country])

  const detailRow = detailId == null ? null : rows.find((row) => row.id === detailId) ?? null
  const products = useMemo(
    // Re-read while the record is open, so a delivery booked a moment ago is already here.
    () => (detailRow ? suppliedProducts(detailRow.id) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [detailRow?.id, rows],
  )
  const history = useMemo(
    () => (detailRow ? purchaseHistory(detailRow.id) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [detailRow?.id, rows],
  )

  // /suppliers?supplier=Northwind Supplies opens the record — how GlobalSearch lands here.
  useEffect(() => {
    const name = searchParams.get('supplier')
    if (!name || !data) return
    const hit = rows.find((row) => row.name.toLowerCase() === name.toLowerCase())
    if (hit) setDetailId(hit.id)
    else
      push({
        title: 'That supplier is not in your directory',
        description: `No row named “${name}” belongs to ${data.business?.name ?? 'this business'}.`,
        tone: 'warning',
      })
    const next = new URLSearchParams(searchParams)
    next.delete('supplier')
    setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, data])

  // Mirror the card view's term into the URL, exactly as RecordTable does for the table.
  useEffect(() => {
    if (view !== 'directory') return
    const next = debouncedQuery.trim()
    if (next === (searchParams.get('q') ?? '')) return
    const params = new URLSearchParams(searchParams)
    if (next) params.set('q', next)
    else params.delete('q')
    setSearchParams(params, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, view])

  // Adopt a term that arrives from outside (global search, browser back).
  useEffect(() => {
    setQuery((current) => (urlQuery === current ? current : urlQuery))
  }, [urlQuery])

  const clearCardFilters = () => {
    setQuery('')
    setCategory('')
    setCountry('')
  }

  const setField = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const openCreate = (prefill = {}) => {
    setEditing(null)
    setForm({ ...toSupplierFormState(null, prefill), ...prefill })
    setErrors({})
    setFormOpen(true)
  }

  const openEdit = (row) => {
    setEditing(row)
    setForm(toSupplierFormState(row))
    setErrors({})
    setDetailId(null)
    setFormOpen(true)
  }

  const orderFrom = (row) => {
    setDetailId(null)
    navigate(`/purchases?supplier=${encodeURIComponent(row.name)}`)
  }

  const saveSupplier = async (event) => {
    event.preventDefault()
    const payload = toSupplierPayload(form)
    try {
      if (editing) {
        const row = await update(editing.id, payload)
        push({
          title: 'Supplier updated',
          description: row.refiled
            ? `${row.name} saved · ${formatNumber(row.refiled)} purchase order${row.refiled === 1 ? '' : 's'} re-filed from ${row.renamedFrom}.`
            : `${row.name} saved. Their orders, receipts and payments are untouched.`,
          tone: 'success',
        })
      } else {
        const row = await create(payload)
        push({
          title: 'Supplier added',
          description: `${row.name} now belongs to ${data?.business?.name ?? 'your business'} and can be named on a purchase order.`,
          tone: 'success',
        })
        setDetailId(row.id)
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
        title: editing ? 'Could not update supplier' : 'Could not add supplier',
        description: failure?.message ?? 'The write did not go through. Try again.',
        tone: 'danger',
      })
    }
  }

  // Stopping a supplier is the reversible answer to deleting them, which is why the
  // record offers it before the delete dialog ever has to.
  const changeStatus = async (row, next) => {
    try {
      await setStatus(row.id, next)
      push({
        title: next === 'inactive' ? 'Supplier deactivated' : `Supplier set to ${next}`,
        description:
          next === 'inactive'
            ? `${row.name} keeps all ${formatNumber(row.orders)} order(s) on the register but no new order can name them.`
            : `${row.name} can be named on new purchase orders again.`,
        tone: next === 'inactive' ? 'warning' : 'success',
      })
    } catch (failure) {
      push({
        title: 'Could not change the status',
        description: failure?.message ?? 'Their lifecycle status is unchanged.',
        tone: 'danger',
      })
    }
  }

  // The plan is computed before the dialog opens, so the buyer sees exactly how many
  // orders the register still cites, and confirm stays locked until a strategy is set.
  const askDelete = (row) => {
    try {
      setDeleteErrors({})
      setPlan(planDeletion(row.id))
    } catch (failure) {
      push({
        title: 'Could not check that supplier',
        description: failure?.message ?? 'Nothing was deleted.',
        tone: 'danger',
      })
    }
  }

  const confirmDelete = async ({ strategy, targetName }) => {
    const supplier = plan.supplier
    try {
      const result = await remove(supplier.id, { strategy, targetName })
      setPlan(null)
      if (detailId === supplier.id) setDetailId(null)
      push({
        title: `${result.name} deleted`,
        description:
          result.refiled > 0
            ? `${formatNumber(result.refiled)} order${result.refiled === 1 ? '' : 's'} moved to ${result.target}. Their receipts and payments came with the orders; the stock ledger keeps the entries it already posted.`
            : 'Nothing on the register named them, so no order, receipt, payment or movement was touched.',
        tone: 'success',
      })
    } catch (failure) {
      if (failure?.fields) {
        setDeleteErrors(failure.fields)
        push({
          title: 'Pick somewhere for the orders to go',
          description: Object.values(failure.fields)[0] ?? 'Choose which supplier takes them over.',
          tone: 'warning',
        })
        return
      }
      if (failure?.name === 'SupplierInUseError') {
        push({
          title: 'The register still names them',
          description: `${failure.supplier} is on ${formatNumber(failure.orderCount)} purchase order(s). Re-file those orders or deactivate the supplier instead.`,
          tone: 'warning',
        })
        setPlan(planDeletion(plan.supplier.id))
        return
      }
      push({
        title: 'Delete failed',
        description: failure?.message ?? 'The supplier is still in your directory.',
        tone: 'danger',
      })
    }
  }

  const columns = useMemo(
    () =>
      buildSupplierColumns({
        onOpen: (row) => setDetailId(row.id),
        onEdit: openEdit,
        onOrder: orderFrom,
        onDelete: askDelete,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data],
  )

  const integrity = data?.integrity
  const orphans = integrity?.orphans ?? []
  const cardStats = summary
    ? [
        {
          id: 'directory',
          label: 'Suppliers',
          value: formatNumber(summary.suppliers),
          icon: 'truck',
          tone: 'accent',
          caption: `${summary.active} active · ${summary.pending} pending · ${summary.inactive} inactive`,
        },
        {
          id: 'orders',
          label: 'Orders Held',
          value: formatNumber(summary.ordersHeld),
          icon: 'shopping-cart',
          tone: 'teal',
          caption: `of ${formatNumber(summary.orders)} on the register · ${summary.busiest ? `${summary.busiest.name} the busiest with ${formatNumber(summary.busiest.orders)}` : 'no order placed yet'}`,
        },
        {
          id: 'spend',
          label: 'Committed Spend',
          value: formatCurrencyWhole(summary.spend),
          icon: 'banknote',
          tone: 'accent',
          caption: `${formatCurrencyWhole(summary.owed)} owed${summary.owedUnclaimed ? ` · ${formatCurrencyWhole(summary.owedUnclaimed)} owed on cancelled orders` : ''} · ${summary.biggest ? `${summary.biggest.name} the biggest` : 'nothing bought'}`,
        },
        {
          id: 'risk',
          label: 'Awaiting Goods',
          value: formatNumber(summary.awaitingUnits),
          icon: 'alert',
          tone: summary.overdueOrders ? 'danger' : 'teal',
          caption: summary.overdueOrders
            ? `${formatNumber(summary.overdueOrders)} order${summary.overdueOrders === 1 ? '' : 's'} past its promised date · ${formatNumber(summary.incomplete)} record${summary.incomplete === 1 ? '' : 's'} with gaps`
            : `nothing past due · ${formatNumber(summary.incomplete)} record${summary.incomplete === 1 ? '' : 's'} with gaps · ${formatNumber(summary.deletable)} safe to delete`,
        },
      ]
    : []

  return (
    <div>
      <PageHeader
        title="Suppliers"
        description="Who this business buys from, how to reach them, what they supply and what the register says about them."
      >
        <Link
          to="/purchases"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-edge px-4 text-sm text-mute transition-colors hover:border-teal/60 hover:bg-accent/5 hover:text-ink"
        >
          <ShoppingCart className="h-4 w-4" />
          Purchase Orders
        </Link>
        <Button onClick={() => openCreate()} disabled={status !== 'ready'}>
          <Plus className="h-4 w-4" />
          Add Supplier
        </Button>
      </PageHeader>

      {status === 'loading' && (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <SkeletonStatCard key={index} />
            ))}
          </section>
          <section className="mt-6" aria-busy="true">
            <SkeletonTable rows={8} columns={8} />
          </section>
        </>
      )}

      {status === 'error' && (
        <EmptyState
          icon={WifiOff}
          title="Suppliers could not be loaded"
          description={error?.message ?? 'The supplier query did not return.'}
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
            {cardStats.map((stat, index) => (
              <StatCard key={stat.id} {...stat} index={index} />
            ))}
          </section>

          {/* Says so when the table refused the read, rather than letting the demo
              directory stand in quietly behind a page that looks populated. */}
          {data.syncFailure && (
            <div className="mt-4">
              <AccessNote>
                {data.source === 'demo'
                  ? `These are the demo suppliers, not the workspace’s: ${data.syncFailure}`
                  : data.syncFailure}
              </AccessNote>
            </div>
          )}

          {/* Names the register the directory came from, and the one the figures beside
              it are measured against. Both are the workspace’s own now; the line stays
              because an agreement between two seeds is not evidence of anything. */}
          <p className="mt-4 flex items-center gap-2 text-xs text-mute/70">
            <Database className="h-3.5 w-3.5 shrink-0 text-teal-soft" />
            {formatNumber(rows.length)} suppliers read from {data.persistedIn} · order counts,
            spend and delivery figures measured from{' '}
            {data.registerOrigin === 'supabase'
              ? 'this workspace’s purchase register'
              : 'the demo purchase register'}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Tabs
              value={tab}
              onChange={setTab}
              items={[
                { value: 'all', label: 'All suppliers', count: tabCounts.all },
                ...SUPPLIER_STATUS_LIST.map((spec) => ({
                  value: spec.value,
                  label: spec.label,
                  count: tabCounts[spec.value] ?? 0,
                })),
              ]}
            />
            <Tabs
              className="ml-auto"
              size="sm"
              value={view}
              onChange={setView}
              items={[
                { value: 'table', label: 'Table', icon: Table2 },
                { value: 'directory', label: 'Directory', icon: LayoutGrid },
              ]}
            />
          </div>

          {data.scopedOut > 0 && (
            <p className="mt-3 flex items-center gap-2 text-xs text-mute/70">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-teal-soft" />
              Showing only {data.business?.name ?? 'your business'}’s suppliers ·{' '}
              {data.scopedOut} directory row{data.scopedOut === 1 ? '' : 's'} filed under another
              business {data.scopedOut === 1 ? 'is' : 'are'} hidden and cannot be read or changed
              from this session.
            </p>
          )}

          {(orphans.length > 0 ||
            integrity.staleCategories > 0 ||
            integrity.duplicateEmails > 0 ||
            summary.unreachable > 0) && (
            <Card
              title="Cross-checks against the register"
              subtitle="Nothing here is edited from this page, each line says where the figures disagree."
              className="mt-4"
              bodyClassName="space-y-2"
            >
              {orphans.length > 0 && (
                <p className="flex flex-wrap items-center gap-2 text-xs leading-5 text-mute">
                  <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-danger" />
                  {formatNumber(orphans.length)} supplier name{orphans.length === 1 ? '' : 's'} on
                  the purchase register ha{orphans.length === 1 ? 's no directory row' : 've no directory rows'}:{' '}
                  {orphans.map((name) => (
                    <Link
                      key={name}
                      to={`/purchases?q=${encodeURIComponent(name)}`}
                      className="rounded text-teal-soft hover:text-accent-soft"
                    >
                      {name}
                    </Link>
                  ))}
                  <button
                    type="button"
                    onClick={() => openCreate({ name: orphans[0] })}
                    className="rounded text-teal-soft underline decoration-dotted underline-offset-2 hover:text-accent-soft"
                  >
                    Add {orphans[0]} to the directory
                  </button>
                </p>
              )}
              {integrity.staleCategories > 0 && (
                <p className="flex flex-wrap items-center gap-2 text-xs leading-5 text-mute">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" />
                  {formatNumber(integrity.staleCategories)} supplier
                  {integrity.staleCategories === 1 ? ' states' : 's state'} a category this business
                  no longer keeps ·{' '}
                  <Link to="/categories" className="rounded text-teal-soft hover:text-accent-soft">
                    open the category master
                  </Link>
                </p>
              )}
              {integrity.duplicateEmails > 0 && (
                <p className="flex items-start gap-2 text-xs leading-5 text-mute">
                  <CircleDashed className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                  {formatNumber(integrity.duplicateEmails)} inbox{integrity.duplicateEmails === 1 ? ' is' : 'es are'} shared by two
                  rows, usually the same supplier entered twice.
                </p>
              )}
              {summary.unreachable > 0 && (
                <p className="flex items-start gap-2 text-xs leading-5 text-mute">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                  {formatNumber(summary.unreachable)} supplier
                  {summary.unreachable === 1 ? ' has' : 's have'} neither an email nor a phone, so no
                  order can be sent to them.
                </p>
              )}
            </Card>
          )}

          <section className="mt-4">
            {rows.length === 0 ? (
              <EmptyState
                icon={Building2}
                title="No suppliers yet"
                description={`Nothing is on ${data.business?.name ?? 'your business'}'s directory. Add who you buy from and every purchase order can name them.`}
              >
                <Button onClick={() => openCreate()}>
                  <Plus className="h-4 w-4" />
                  Add Supplier
                </Button>
              </EmptyState>
            ) : view === 'table' ? (
              <RecordTable
                title="Supplier Directory"
                subtitle={`${formatNumber(lifecycle.length)} of ${formatNumber(rows.length)} suppliers · ${data.business?.name ?? 'your business'}`}
                columns={columns}
                rows={lifecycle}
                pageSize={10}
                pageSizeOptions={[10, 25, 50]}
                initialSort={{ key: 'orders', dir: 'desc' }}
                searchKeys={SEARCH_FIELDS}
                searchPlaceholder="Search name, business, contact, email, phone, address, notes or category…"
                filters={[
                  {
                    key: 'categories',
                    allLabel: 'All Categories',
                    options: data.facets.categories,
                    width: 'w-40',
                    ariaLabel: 'Filter by stated category',
                    match: (row, value) => row.categories.includes(value),
                  },
                  {
                    key: 'country',
                    allLabel: 'All Countries',
                    options: data.facets.countries,
                    width: 'w-40',
                    ariaLabel: 'Filter by country code',
                    match: (row, value) =>
                      (countryOf(row.address) || COUNTRY_UNSTATED) === value,
                  },
                  {
                    key: 'standing',
                    allLabel: 'Any Standing',
                    options: standingOptions,
                    width: 'w-44',
                    ariaLabel: 'Filter by what the register shows',
                    match: (row, value) => matchesStanding(row, value),
                  },
                ]}
                actions={
                  <Button variant="secondary" size="sm" onClick={() => openCreate()}>
                    <Plus className="h-3.5 w-3.5" />
                    New
                  </Button>
                }
              />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-edge bg-card px-4 py-3">
                  <SearchInput
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onClear={() => setQuery('')}
                    placeholder="Search name, business, contact, email, phone, address or notes…"
                  />
                  <Select
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    aria-label="Filter by stated category"
                    wrapperClassName="w-40"
                  >
                    <option value="">All Categories</option>
                    {data.facets.categories.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={country}
                    onChange={(event) => setCountry(event.target.value)}
                    aria-label="Filter by country code"
                    wrapperClassName="w-40"
                  >
                    <option value="">All Countries</option>
                    {data.facets.countries.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </Select>
                  {(query.trim() || category || country || tab !== 'all') && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        clearCardFilters()
                        setTab('all')
                      }}
                    >
                      Reset
                    </Button>
                  )}
                  <p className="ml-auto text-xs text-mute">
                    {cardRows.length === lifecycle.length
                      ? `${formatNumber(cardRows.length)} supplier${cardRows.length === 1 ? '' : 's'} · most orders first`
                      : `${formatNumber(cardRows.length)} of ${formatNumber(lifecycle.length)} · most orders first`}
                  </p>
                </div>

                {cardRows.length === 0 ? (
                  <EmptyState
                    icon={Search}
                    title="No suppliers match"
                    description={`Nothing in ${data.business?.name ?? 'your business'}${tab !== 'all' ? ` marked ${tab}` : ''} matches those filters.`}
                  >
                    <Button
                      variant="secondary"
                      onClick={() => {
                        clearCardFilters()
                        setTab('all')
                      }}
                    >
                      Clear filters
                    </Button>
                  </EmptyState>
                ) : (
                  <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {cardRows.map((row) => (
                      <SupplierCard
                        key={row.id}
                        row={row}
                        onOpen={(item) => setDetailId(item.id)}
                        onEdit={openEdit}
                        onOrder={orderFrom}
                        onDelete={askDelete}
                        onSetStatus={changeStatus}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => openCreate()}
                      className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-edge bg-card/40 text-mute transition-colors hover:border-teal/50 hover:bg-white/[0.03] hover:text-ink"
                    >
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent/10 text-accent">
                        <Plus className="h-5 w-5" />
                      </span>
                      <span className="text-sm font-medium">Add a supplier</span>
                      <span className="max-w-[220px] text-center text-xs text-mute/70">
                        A directory row is what a purchase order names. Orders held, money owed and
                        delivery performance are counted from the register, never typed in.
                      </span>
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-mute/60">
            <Truck className="h-3.5 w-3.5 shrink-0" />
            {summary.measuredDeliveries > 0
              ? `${formatNumber(summary.measuredDeliveries)} delivery${summary.measuredDeliveries === 1 ? '' : 'ies'} on the register carries both an order date and an arrival date, that is the whole sample any on-time figure rests on`
              : 'No delivery on the register carries an arrival date yet, so no supplier is rated on time here, every figure on this page is counted, none is assumed'}
            {summary.unmeasuredLanding > 0
              ? ` · ${formatNumber(summary.unmeasuredLanding)} order${summary.unmeasuredLanding === 1 ? '' : 's'} landed with no date`
              : ''}
            {summary.newestAt
              ? ` · newest order placed ${formatDate(summary.newestAt, { dateStyle: 'long' })}`
              : ' · no order has ever been placed'}
            .
          </p>
        </>
      )}

      {/* The record: figures, contact, products supplied, purchase history */}
      <Modal
        open={detailRow !== null}
        onClose={() => setDetailId(null)}
        size="xl"
        title={detailRow?.name ?? ''}
        description={
          detailRow
            ? `${formatNumber(detailRow.orders)} order${detailRow.orders === 1 ? '' : 's'} · ${formatNumber(detailRow.skus)} SKU${detailRow.skus === 1 ? '' : 's'} supplied · ${formatCurrencyWhole(detailRow.spend)} committed`
            : ''
        }
        footer={
          <>
            {detailRow && (
              <Link
                to={`/purchases?q=${encodeURIComponent(detailRow.name)}`}
                onClick={() => setDetailId(null)}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-edge px-4 text-sm text-mute transition-colors hover:border-teal/60 hover:bg-accent/5 hover:text-ink"
              >
                <Search className="h-4 w-4" />
                Their orders
              </Link>
            )}
            <Button variant="secondary" onClick={() => setDetailId(null)}>
              Close
            </Button>
            {detailRow?.status !== 'inactive' && (
              <Button
                variant="outline"
                onClick={() => changeStatus(detailRow, 'inactive')}
                disabled={busy}
              >
                Deactivate
              </Button>
            )}
            {detailRow?.orderable && (
              <Button variant="outline" onClick={() => orderFrom(detailRow)}>
                <ShoppingCart className="h-4 w-4" />
                Order
              </Button>
            )}
            <Button onClick={() => openEdit(detailRow)}>Edit supplier</Button>
          </>
        }
      >
        <SupplierDetail
          row={detailRow}
          products={products}
          history={history}
          business={data?.business ?? null}
          onOrder={orderFrom}
        />
      </Modal>

      {/* Create / edit */}
      <Modal
        open={formOpen}
        onClose={() => (busy ? undefined : setFormOpen(false))}
        size="lg"
        title={editing ? `Edit ${editing.name}` : 'Add supplier'}
        description={
          editing
            ? 'The details your team and your orders rely on. Orders held and money owed are counted, not typed.'
            : 'Who you buy from. A row here is the name a purchase order can cite.'
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="supplier-form" disabled={busy}>
              {busy && <Spinner className="h-4 w-4 text-[#04231a]" />}
              {editing ? 'Save changes' : 'Add supplier'}
            </Button>
          </>
        }
      >
        <SupplierForm
          values={form}
          errors={errors}
          onChange={setField}
          onSubmit={saveSupplier}
          busy={busy}
          original={editing}
          categoryOptions={data?.categoryOptions ?? []}
        />
      </Modal>

      <DeleteSupplierDialog
        open={plan !== null}
        plan={plan}
        busy={busy && plan !== null}
        errors={deleteErrors}
        onClose={() => setPlan(null)}
        onConfirm={confirmDelete}
        onDeactivate={(supplier) => {
          setPlan(null)
          changeStatus(supplier, 'inactive')
        }}
      />
    </div>
  )
}
