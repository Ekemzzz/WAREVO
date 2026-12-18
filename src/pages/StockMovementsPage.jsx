import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Download,
  Plus,
  RefreshCw,
  ScrollText,
  WifiOff,
} from 'lucide-react'

import {
  Button,
  ConfirmDialog,
  DateRangeFilter,
  EmptyState,
  Modal,
  SkeletonStatCard,
  SkeletonTable,
  Spinner,
  Tabs,
  windowLabel,
} from '@/components/common'
import { StatCard } from '@/components/dashboard/StatCard'
import PageHeader from '@/components/layout/PageHeader'
import {
  MovementDetail,
  MovementForm,
  buildMovementColumns,
  movementIcon,
  toMovementFormState,
} from '@/components/movements'
import { RecordTable } from '@/components/table/RecordTable'
import { useMovements } from '@/hooks/useMovements'
import { useToast } from '@/context/ToastContext'
import {
  locationLabels,
  summarizeMovements,
  withinRange,
} from '@/services/movementsService'
import { MOVEMENT_TYPE_LIST, reversalOf, typeLabel } from '@/utils/movements'
import { formatDate, formatNumber } from '@/utils/format'

// Cards for the ledger. Every figure is counted from the rows in the table. 
function buildStats(summary) {
  const { byType } = summary
  const net = summary.net
  return [
    {
      id: 'entries',
      label: 'Ledger Entries',
      value: formatNumber(summary.entries),
      icon: 'receipt-text',
      tone: 'teal',
      caption: `${formatNumber(summary.skus)} SKUs touched · last posted ${
        summary.lastAt ? formatDate(summary.lastAt, { dateStyle: 'medium', timeStyle: 'short' }) : '—'
      }`,
    },
    {
      id: 'in',
      label: 'Units Received',
      value: formatNumber(summary.unitsIn),
      icon: 'arrow-left-right',
      tone: 'accent',
      caption: `${formatNumber(byType.in.count)} stock-ins · ${formatNumber(byType.return.count)} returns`,
    },
    {
      id: 'out',
      label: 'Units Issued',
      value: formatNumber(summary.unitsOut),
      icon: 'arrow-right-left',
      tone: 'danger',
      caption: `${formatNumber(byType.out.count)} stock-outs · ${formatNumber(byType.damage.count)} damage write-offs`,
    },
    {
      id: 'net',
      label: 'Net Movement',
      value: `${net >= 0 ? '+' : '−'}${formatNumber(Math.abs(net))}`,
      icon: 'trending-up',
      tone: net >= 0 ? 'accent' : 'danger',
      caption: `${formatNumber(byType.adjust.count)} adjustments · ${formatNumber(
        byType.transfer.count,
      )} ${byType.transfer.count === 1 ? 'transfer' : 'transfers'} across ${summary.locations} locations`,
    },
  ]
}

export default function StockMovementsPage() {
  const { push } = useToast()
  const { status, data, error, busy, reload, record, reverse } = useMovements()
  const [searchParams, setSearchParams] = useSearchParams()

  const [tab, setTab] = useState('all')
  const [window_, setWindow] = useState({ from: '', to: '' })
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(() => toMovementFormState())
  const [errors, setErrors] = useState({})
  const [detailId, setDetailId] = useState(null)
  const [pendingReverse, setPendingReverse] = useState(null)

  const rows = data?.rows ?? []
  const summary = useMemo(() => (data ? summarizeMovements(rows) : null), [data, rows])
  const stats = useMemo(() => (summary ? buildStats(summary) : []), [summary])

  // The date filter runs here rather than in the toolbar's own state, so RecordTable
  // re-filters when the window changes instead of holding a stale matcher.
  const windowed = useMemo(
    () => rows.filter((row) => withinRange(row, window_)),
    [rows, window_],
  )
  const view = useMemo(
    () => (tab === 'all' ? windowed : windowed.filter((row) => row.type === tab)),
    [windowed, tab],
  )

  const detail = detailId == null ? null : rows.find((row) => row.id === detailId) ?? null
  const detailProduct = detail ? data?.products.find((row) => row.sku === detail.sku) ?? null : null
  const detailEntries = detail
    ? rows.filter((row) => row.sku === detail.sku).length
    : 0

  const tabCounts = useMemo(() => {
    const counts = { all: windowed.length }
    MOVEMENT_TYPE_LIST.forEach((spec) => {
      counts[spec.value] = windowed.filter((row) => row.type === spec.value).length
    })
    return counts
  }, [windowed])

  const openRecord = (product) => {
    setErrors({})
    setForm(
      toMovementFormState({
        user: data?.me,
        productId: product?.id ?? '',
        fromLocation: product?.location ?? '',
      }),
    )
    setFormOpen(true)
  }

  // /stock-movements?record=MRP-1042 opens the form with that SKU already picked,
  // which is how the Products page hands a quantity change over to the ledger.
  useEffect(() => {
    const sku = searchParams.get('record')
    if (!sku || !data) return
    const product = data.products.find((row) => row.sku.toUpperCase() === sku.toUpperCase())
    if (product) openRecord(product)
    else
      push({
        title: `${sku} is not in the catalog`,
        description: 'Record the movement against a product that exists.',
        tone: 'warning',
      })
    const next = new URLSearchParams(searchParams)
    next.delete('record')
    setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, data])

  const setField = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const saveMovement = async (event) => {
    event.preventDefault()
    try {
      const { movement, product } = await record({ ...form, productId: Number(form.productId) })
      push({
        title: `${typeLabel(movement.type)} recorded`,
        description: `${movement.ref} · ${formatNumber(movement.quantity)} units · ${product.sku} now at ${formatNumber(
          product.quantity,
        )} on hand.`,
        tone: 'success',
      })
      setFormOpen(false)
    } catch (failure) {
      if (failure?.fields) {
        setErrors(failure.fields)
        push({
          title: 'Check the highlighted fields',
          description: 'Nothing was posted to the ledger yet.',
          tone: 'warning',
        })
        return
      }
      push({
        title: 'The movement was not posted',
        description: failure?.message ?? 'The ledger refused this entry. Try again.',
        tone: 'danger',
      })
    }
  }

  const confirmReverse = async () => {
    const row = pendingReverse
    try {
      const movement = await reverse(row.id)
      push({
        title: `${row.ref} reversed`,
        description: `${movement.ref} posts ${formatNumber(movement.quantity)} units the other way. ${row.ref} stands in the ledger.`,
        tone: 'success',
      })
      setPendingReverse(null)
      setDetailId(movement.id)
    } catch (failure) {
      push({
        title: 'The reversal was not posted',
        description: failure?.message ?? 'The ledger refused this entry.',
        tone: 'danger',
      })
    }
  }

  const showSkuEntries = (row) => {
    const next = new URLSearchParams(searchParams)
    next.set('q', row.sku)
    setSearchParams(next, { replace: true })
    setDetailId(null)
    push({
      title: `Filtered to ${row.sku}`,
      description: `${formatNumber(detailEntries)} entries in the ledger for this product.`,
      tone: 'info',
    })
  }

  const exportLedger = () =>
    push({
      title: 'CSV export queued',
      description: `${formatNumber(view.length)} entries, generation runs server-side once Supabase is connected.`,
      tone: 'info',
    })

  const columns = useMemo(
    () => buildMovementColumns({ onView: (row) => setDetailId(row.id) }),
    // The handler only sets state, so the column set is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const windowActive = Boolean(window_.from || window_.to)

  // The correction is the opposite entry, so the confirmation names that type
  // rather than the one being reversed.
  const reversePlan = pendingReverse ? reversalOf(pendingReverse) : null

  return (
    <div>
      <PageHeader
        title="Stock Movements"
        description="Every receipt, issue, adjustment, write-off, return and transfer, one append-only audit ledger."
      >
        <Button variant="outline" onClick={exportLedger} disabled={rows.length === 0}>
          <Download className="h-4 w-4" />
          Export CSV
        </Button>
        <Button onClick={() => openRecord(null)} disabled={status !== 'ready'}>
          <Plus className="h-4 w-4" />
          Record Movement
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
          title="The ledger could not be read"
          description={error?.message ?? 'The stock movements query did not return.'}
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
            <Tabs
              value={tab}
              onChange={setTab}
              items={[
                { value: 'all', label: 'All movements', count: tabCounts.all },
                ...MOVEMENT_TYPE_LIST.map((spec) => ({
                  value: spec.value,
                  label: spec.label,
                  count: tabCounts[spec.value],
                  icon: movementIcon(spec.value),
                })),
              ]}
            />
          </section>

          <section className="mt-4">
            {rows.length === 0 ? (
              <EmptyState
                icon={ScrollText}
                title="The ledger is empty"
                description="Nothing has been received, issued or adjusted yet. Record the first movement and every quantity change from here on is auditable."
              >
                <Button onClick={() => openRecord(null)}>
                  <Plus className="h-4 w-4" />
                  Record Movement
                </Button>
              </EmptyState>
            ) : (
              <RecordTable
                title="Movement Ledger"
                subtitle={`${formatNumber(view.length)} of ${formatNumber(
                  rows.length,
                )} entries · newest first${
                  windowActive ? ` · ${windowLabel(window_)}` : ''
                }`}
                columns={columns}
                rows={view}
                pageSize={12}
                pageSizeOptions={[12, 25, 50]}
                initialSort={{ key: 'at', dir: 'desc' }}
                searchKeys={['ref', 'sku', 'product', 'user', 'recordedBy', 'reason', 'location']}
                searchPlaceholder="Search reference, product, user or reason…"
                filters={[
                  {
                    key: 'productId',
                    allLabel: 'All Products',
                    options: data.facets.products,
                    width: 'w-56',
                    ariaLabel: 'Filter by product',
                    match: (row, value) => String(row.productId) === String(value),
                  },
                  {
                    key: 'user',
                    allLabel: 'All Users',
                    options: data.facets.users,
                    width: 'w-40',
                    ariaLabel: 'Filter by responsible user',
                  },
                  {
                    key: 'location',
                    allLabel: 'All Locations',
                    options: data.facets.locations,
                    width: 'w-44',
                    ariaLabel: 'Filter by location',
                    match: (row, value) => locationLabels(row).includes(value),
                  },
                ]}
                toolbarExtra={
                  <DateRangeFilter value={window_} onChange={setWindow} label="movements" />
                }
                actions={
                  <Button variant="secondary" size="sm" onClick={() => openRecord(null)}>
                    <Plus className="h-3.5 w-3.5" />
                    New
                  </Button>
                }
                emptyMessage={
                  windowActive
                    ? 'No movements in this date window, widen it or clear the type tab.'
                    : 'No movements match the current search and filters.'
                }
              />
            )}
          </section>
        </>
      )}

      {/* Record dialog */}
      <Modal
        open={formOpen}
        onClose={() => (busy ? undefined : setFormOpen(false))}
        size="lg"
        title="Record stock movement"
        description="Posts an auditable entry and applies the new balance in the same step."
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="movement-form" disabled={busy}>
              {busy && <Spinner className="h-4 w-4 text-[#04231a]" />}
              {busy ? 'Posting…' : 'Post movement'}
            </Button>
          </>
        }
      >
        <MovementForm
          values={form}
          errors={errors}
          onChange={setField}
          onSubmit={saveMovement}
          products={data?.products ?? []}
          locations={data?.locations ?? []}
          users={data?.users ?? []}
          recordedBy={data?.me}
          busy={busy}
        />
      </Modal>

      {/* Detail sheet */}
      <Modal
        open={detail !== null}
        onClose={() => setDetailId(null)}
        size="xl"
        title={detail ? `${detail.ref} · ${typeLabel(detail.type)}` : ''}
        description={
          detail
            ? `${detail.product} (${detail.sku}) · posted ${formatDate(detail.at, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })} by ${detail.recordedBy || detail.user}`
            : ''
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setDetailId(null)}>
              Close
            </Button>
            <Button variant="outline" onClick={() => openRecord(detailProduct)}>
              <Plus className="h-4 w-4" />
              Movement for this SKU
            </Button>
          </>
        }
      >
        {detail && (
          <MovementDetail
            row={detail}
            product={detailProduct}
            entriesForSku={detailEntries}
            onReverse={setPendingReverse}
            onViewOtherEntries={showSkuEntries}
            busy={busy && pendingReverse === null}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={pendingReverse !== null}
        onClose={() => setPendingReverse(null)}
        onConfirm={confirmReverse}
        busy={busy && pendingReverse !== null}
        deferClose
        tone="warning"
        title={`Reverse ${pendingReverse?.ref ?? 'this entry'}?`}
        message={
          pendingReverse
            ? `${formatNumber(pendingReverse.quantity)} units of ${pendingReverse.product} go the other way as a new ${
                typeLabel(reversePlan?.type)
              } entry. ${pendingReverse.ref} stays in the ledger exactly as it was posted.`
            : ''
        }
        confirmLabel="Post reversal"
      />
    </div>
  )
}
