import { useMemo, useRef, useState } from 'react'
import {
  Boxes,
  Download,
  PackagePlus,
  RefreshCw,
  Trash2,
  WifiOff,
} from 'lucide-react'

import {
  AccessNote,
  Button,
  ConfirmDialog,
  EmptyState,
  Modal,
  SkeletonStatCard,
  SkeletonTable,
  Spinner,
} from '@/components/common'
import { StatCard } from '@/components/dashboard/StatCard'
import PageHeader from '@/components/layout/PageHeader'
import {
  ProductDetail,
  ProductForm,
  buildProductColumns,
  toFormState,
} from '@/components/products'
import { RecordTable } from '@/components/table/RecordTable'
import { useProducts } from '@/hooks/useProducts'
import { useToast } from '@/context/ToastContext'
import { summarizeProducts } from '@/services/productsService'
import { formatCurrency, formatNumber } from '@/utils/format'

const statusFilters = [
  { value: 'in', label: 'In Stock' },
  { value: 'low', label: 'Low Stock' },
  { value: 'out', label: 'Out of Stock' },
]

//  Cards for the catalog. Every figure is summed from the rows in the table. 
function buildStats(summary) {
  return [
    {
      id: 'skus',
      label: 'Total SKUs',
      value: formatNumber(summary.skus),
      icon: 'layers',
      tone: 'accent',
      caption: `${summary.categories} categories · ${summary.addedRecent} added in 30 days`,
    },
    {
      id: 'value',
      label: 'Stock Value',
      value: formatCurrency(summary.costValue),
      icon: 'growth',
      tone: 'teal',
      caption: `${formatNumber(summary.units)} units on hand · ${formatCurrency(summary.retailValue)} retail`,
    },
    {
      id: 'low',
      label: 'Low Stock',
      value: formatNumber(summary.low),
      icon: 'cash-down',
      tone: 'warning',
      caption: `${formatCurrency(summary.lowValue)} held at ${summary.threshold} units or below`,
    },
    {
      id: 'out',
      label: 'Out of Stock',
      value: formatNumber(summary.out),
      icon: 'box-x',
      tone: 'danger',
      caption: `${formatNumber(summary.gap)} units cover every gap · ${formatCurrency(summary.gapValue)}`,
    },
  ]
}

export default function ProductsPage() {
  const { push } = useToast()
  const { status, data, error, busy, reload, create, update, remove } = useProducts()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(() => toFormState(null))
  const [errors, setErrors] = useState({})
  const [detail, setDetail] = useState(null)
  const [pendingDelete, setPendingDelete] = useState(null)

  const rows = data?.rows ?? []
  // The table columns are built once, so handlers reach the latest rows through
  // this ref instead of closing over the array from the render that built them.
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const summary = useMemo(() => (data ? summarizeProducts(rows) : null), [data, rows])
  const stats = useMemo(() => (summary ? buildStats(summary) : []), [summary])

  const openCreate = () => {
    setEditing(null)
    setForm(
      toFormState(null, {
        category: data?.facets.categories[0],
        warehouse: data?.facets.warehouses[0],
        threshold: summary?.threshold,
      }),
    )
    setErrors({})
    setFormOpen(true)
  }

  const openEdit = (row) => {
    setEditing(row)
    setForm(toFormState(row))
    setErrors({})
    setDetail(null)
    setFormOpen(true)
  }

  const setField = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const askDelete = (ids, row) =>
    setPendingDelete({
      ids,
      row: row ?? rowsRef.current.find((item) => item.id === ids[0]) ?? null,
    })

  const saveProduct = async (event) => {
    event.preventDefault()
    try {
      const row = editing ? await update(editing.id, form) : await create(form)
      push({
        title: editing ? 'Product updated' : 'Product added',
        description: editing
          ? `${row.name} (${row.sku}) saved.`
          : `${row.name} (${row.sku}) is now in the catalog.`,
        tone: 'success',
      })
      setFormOpen(false)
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
        title: editing ? 'Could not update product' : 'Could not add product',
        description: failure?.message ?? 'The write did not go through. Try again.',
        tone: 'danger',
      })
    }
  }

  const confirmDelete = async () => {
    const { ids } = pendingDelete
    try {
      const result = await remove(ids)
      push({
        title:
          result.deleted > 1
            ? `${result.deleted} products deleted`
            : `${result.skus[0]} deleted`,
        description: result.failures?.length
          ? `Some rows stayed: ${result.failures.join(' ')}`
          : result.writtenOff > 0
            ? `${formatNumber(result.writtenOff)} units written off in the ledger, so the stock left with a reason instead of vanishing from the valuation.`
            : 'No stock was on hand, so no write-off entry was needed.',
        tone: 'warning',
      })
      setDetail(null)
    } catch (failure) {
      push({
        title: 'Delete failed',
        description: failure?.message ?? 'The products are still in the catalog.',
        tone: 'danger',
      })
    } finally {
      setPendingDelete(null)
    }
  }

  const exportCatalog = () =>
    push({
      title: 'CSV export queued',
      description: `${formatNumber(rows.length)} SKUs, generation runs server-side once Supabase is connected.`,
      tone: 'info',
    })

  const columns = useMemo(
    () => buildProductColumns({ onView: setDetail, onEdit: openEdit, onDelete: askDelete }),
    // The handlers only touch setters and rowsRef, so the column set is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  return (
    <div>
      <PageHeader
        title="Products"
        description="Manage SKUs, images, pricing and stock thresholds."
      >
        <Button variant="outline" onClick={exportCatalog} disabled={rows.length === 0}>
          <Download className="h-4 w-4" />
          Export
        </Button>
        <Button onClick={openCreate} disabled={status !== 'ready'}>
          <PackagePlus className="h-4 w-4" />
          Add Product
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
          title="The catalog could not be loaded"
          description={error?.message ?? 'The products query did not return.'}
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
            {stats.map((stat, index) => (
              <StatCard key={stat.id} {...stat} index={index} />
            ))}
          </section>

          <section className="mt-6">
            {/* Says so when the table refused the read, rather than letting the
                demo rows stand in quietly behind a heading that implies otherwise. */}
            {data.syncFailure && (
              <div className="mb-4">
                <AccessNote>
                  {data.source === 'demo'
                    ? `These are the demo rows, not the workspace's: ${data.syncFailure}`
                    : data.syncFailure}
                </AccessNote>
              </div>
            )}
            {rows.length === 0 ? (
              <EmptyState
                icon={Boxes}
                title="No products in the catalog yet"
                description="Add your first SKU with its pricing and stock thresholds to start tracking movements."
              >
                <Button onClick={openCreate}>
                  <PackagePlus className="h-4 w-4" />
                  Add Product
                </Button>
              </EmptyState>
            ) : (
              <RecordTable
                title="Product Catalog"
                subtitle={`${formatNumber(summary.skus)} SKUs across ${summary.categories} categories · read from ${data.persistedIn}`}
                columns={columns}
                rows={rows}
                selectable
                pageSizeOptions={[10, 25, 50]}
                searchKeys={['name', 'sku', 'category', 'warehouse', 'variant']}
                searchPlaceholder="Search by name, SKU, category or warehouse…"
                filters={[
                  {
                    key: 'category',
                    allLabel: 'All Categories',
                    options: data.facets.categories,
                    width: 'w-40',
                  },
                  {
                    key: 'status',
                    allLabel: 'All Statuses',
                    options: statusFilters,
                    width: 'w-36',
                  },
                  {
                    key: 'warehouse',
                    allLabel: 'All Locations',
                    options: [...new Set(rows.map((row) => row.warehouse))].sort(),
                    width: 'w-44',
                  },
                ]}
                actions={
                  <Button variant="secondary" size="sm" onClick={openCreate}>
                    <PackagePlus className="h-3.5 w-3.5" />
                    New
                  </Button>
                }
                bulkActions={(selected, clear) => (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      askDelete([...selected])
                      clear()
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                )}
                emptyMessage="No products match the current search and filters."
              />
            )}
          </section>
        </>
      )}

      {/* Create / edit dialog */}
      <Modal
        open={formOpen}
        onClose={() => (busy ? undefined : setFormOpen(false))}
        size="lg"
        title={editing ? `Edit ${editing.sku}` : 'Add product'}
        description={
          editing
            ? 'Changes apply to the catalog and every stock figure derived from it. On hand moves on the Stock Movements page.'
            : 'Create a SKU with its image, pricing and stock thresholds.'
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="product-form" disabled={busy}>
              {busy && <Spinner className="h-4 w-4 text-[#04231a]" />}
              {editing ? 'Save changes' : 'Create product'}
            </Button>
          </>
        }
      >
        <ProductForm
          values={form}
          errors={errors}
          onChange={setField}
          onSubmit={saveProduct}
          categories={data?.facets.categories ?? []}
          warehouses={data?.facets.warehouses ?? []}
          thresholdHint={`Flags low stock at ${summary?.threshold ?? 15} or below unless set otherwise`}
          quantityLocked={editing !== null}
          busy={busy}
        />
      </Modal>

      {/* Product detail */}
      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        size="xl"
        title={detail ? detail.name : ''}
        description={
          detail
            ? `${detail.sku} · ${detail.category} · ${detail.warehouse}`
            : ''
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setDetail(null)}>
              Close
            </Button>
            <Button variant="outline" onClick={() => askDelete([detail.id], detail)}>
              <Trash2 className="h-4 w-4" />
              Delete
            </Button>
            <Button onClick={() => openEdit(detail)}>Edit product</Button>
          </>
        }
      >
        {detail && (
          <ProductDetail
            product={rows.find((row) => row.id === detail.id) ?? detail}
            insight={data?.insights[detail.sku]}
            ledger={data?.ledger[detail.sku] ?? []}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
        busy={busy && pendingDelete !== null}
        deferClose
        title={
          pendingDelete?.ids.length > 1
            ? `Delete ${pendingDelete.ids.length} products?`
            : `Delete ${pendingDelete?.row?.name ?? 'this product'}?`
        }
        message="The SKUs leave the catalog and drop out of valuation. Any stock still on hand is written off in the ledger, and the movement history stays exactly as recorded."
        confirmLabel="Delete"
      />
    </div>
  )
}
