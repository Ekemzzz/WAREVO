import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Download,
  Database,
  Plus,
  RefreshCw,
  ShoppingCart,
  SlidersHorizontal,
  WifiOff,
} from 'lucide-react'

import {
  AccessNote,
  Button,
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
  CancelOrderForm,
  PaySupplierForm,
  PurchaseForm,
  PurchaseOrder,
  ReceiveForm,
  buildPurchaseColumns,
} from '@/components/purchases'
import { RecordTable } from '@/components/table/RecordTable'
import { usePurchases } from '@/hooks/usePurchases'
import { useToast } from '@/context/ToastContext'
import {
  buildPurchaseDocument,
  describeOrder,
  emptyPurchaseForm,
  isOverdue,
  newPurchaseLine,
  purchaseForm,
  summarizePurchases,
  supplierBySku,
} from '@/services/purchasesService'
import { isoDay, withinWindow } from '@/utils/date'
import { formatCurrency, formatNumber } from '@/utils/format'
import { PURCHASE_STATUS_LIST } from '@/utils/purchases'
import { canOrderFrom, statusLabelSp } from '@/utils/suppliers'

// Cards for the register. Every figure is summed from the rows in the table. 
function buildStats(summary) {
  const { byStatus } = summary
  return [
    {
      id: 'committed',
      label: 'Committed Spend',
      value: formatCurrency(summary.committedValue),
      icon: 'shopping-cart',
      tone: 'accent',
      caption: `${byStatus.ordered.count + byStatus.partial.count + byStatus.received.count} orders with the supplier · ${formatCurrency(summary.average)} average · ${formatCurrency(summary.draftValue)} still in draft`,
    },
    {
      id: 'expected',
      label: 'Units Expected',
      value: formatNumber(summary.stillExpected),
      icon: 'truck',
      tone: summary.awaiting > 0 ? 'warning' : 'teal',
      caption: `${formatNumber(summary.awaiting)} order${summary.awaiting === 1 ? '' : 's'} still short · ${formatNumber(summary.landedUnits)} of ${formatNumber(summary.orderedUnits)} landed (${summary.receiptRate}%)`,
    },
    {
      id: 'owed',
      label: 'Owed To Suppliers',
      value: formatCurrency(summary.owed),
      icon: 'banknote',
      tone: summary.owed > 0 ? 'danger' : 'teal',
      caption: `${formatCurrency(summary.paid)} paid on file · ${formatNumber(summary.moneyUnrecorded)} order${summary.moneyUnrecorded === 1 ? '' : 's'} with no money history${summary.owedCancelled > 0 ? ` · ${formatCurrency(summary.owedCancelled)} of it owed on cancelled orders` : ''}`,
    },
    {
      id: 'late',
      label: 'Late Deliveries',
      value: formatNumber(summary.overdue),
      icon: 'calendar-clock',
      tone: summary.overdue > 0 ? 'danger' : 'teal',
      caption:
        summary.overdue > 0
          ? `${formatCurrency(summary.overdueValue)} on late orders · ${formatNumber(summary.overdueUnits)} units still expected on them`
          : `Nothing past its expected date${summary.undated > 0 ? ` · ${formatNumber(summary.undated)} order${summary.undated === 1 ? '' : 's'} undated, so unwatched` : ''}`,
    },
  ]
}

export default function PurchasesPage() {
  const { push } = useToast()
  const navigate = useNavigate()
  const { status, data, error, busy, reload, create, edit, place, receive, pay, cancel } =
    usePurchases()
  const [searchParams, setSearchParams] = useSearchParams()

  const [tab, setTab] = useState('all')
  const [range, setRange] = useState({ from: '', to: '' })
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyPurchaseForm)
  const [errors, setErrors] = useState({})
  const [detailId, setDetailId] = useState(null)
  const [receiveFor, setReceiveFor] = useState(null)
  const [receiveForm, setReceiveForm] = useState({ units: {}, grn: '', receivedAt: '', note: '' })
  const [receiveErrors, setReceiveErrors] = useState({})
  const [payFor, setPayFor] = useState(null)
  const [payForm, setPayForm] = useState({ amount: '', method: 'bank', reference: '', note: '' })
  const [payErrors, setPayErrors] = useState({})
  const [cancelFor, setCancelFor] = useState(null)
  const [cancelForm, setCancelForm] = useState({ reason: '' })
  const [cancelErrors, setCancelErrors] = useState({})

  const rows = data?.rows ?? []
  // The date window lives on the page rather than inside the toolbar, so RecordTable
  // re-filters when it changes instead of holding a stale matcher. An empty window means
  // "no date filter" and is skipped: an unplaced draft the history never dated has no
  // timestamp to fall inside, and it must still appear when nobody asked for a period.
  const windowed = useMemo(() => {
    const open = !range.range && !range.from && !range.to
    return rows.filter((row) => open || (row.orderedAt && withinWindow(row.orderedAt, range)))
  }, [rows, range])
  const view = useMemo(
    () => (tab === 'all' ? windowed : windowed.filter((row) => row.status === tab)),
    [windowed, tab],
  )
  const summary = useMemo(
    () => (data ? summarizePurchases(windowed) : null),
    [data, windowed],
  )
  // Against the table, "nothing has been paid" is a measured thing: every row states its own
  // payments, so an order with no deposit booked is one whose money simply has not moved yet.
  // `summary.moneyUnrecorded` counts something else entirely — orders whose money history
  // predates this module — and that is a demo-file figure which is always zero here.
  const nothingPaid = useMemo(
    () =>
      windowed.filter(
        (row) =>
          row.status !== 'draft' && row.status !== 'cancelled' && (Number(row.amountPaid) || 0) <= 0,
      ).length,
    [windowed],
  )
  const stats = useMemo(() => (summary ? buildStats(summary) : []), [summary])

  const tabCounts = useMemo(() => {
    const counts = { all: windowed.length }
    PURCHASE_STATUS_LIST.forEach((spec) => {
      counts[spec.value] = windowed.filter((row) => row.status === spec.value).length
    })
    return counts
  }, [windowed])

  const detail = detailId == null ? null : rows.find((row) => row.id === detailId) ?? null
  const doc = useMemo(
    () =>
      detail
        ? buildPurchaseDocument(detail, {
            business: data?.business,
            supplier: data?.suppliers.find((supplier) => supplier.name === detail.supplier) ?? null,
          })
        : null,
    // Rebuilt whenever the row behind it changes, so a delivery booked a moment ago is on the
    // sheet the same screen shows.
    [detail, data?.business, data?.suppliers],
  )
  const receiveRow = receiveFor == null ? null : rows.find((row) => row.id === receiveFor) ?? null
  const payRow = payFor == null ? null : rows.find((row) => row.id === payFor) ?? null
  const cancelRow = cancelFor == null ? null : rows.find((row) => row.id === cancelFor) ?? null
  const editRow = editingId == null ? null : rows.find((row) => row.id === editingId) ?? null

  // An order that has gone to the supplier keeps its lines, its supplier and its terms —
  // that is the agreement, and the workspace refuses an edit that re-cuts it. The dialog
  // shows them read-only instead of offering a change that can only be refused on save.
  // A draft is still a draft, and a cancelled order is refused outright by the service.
  const dealLocked = Boolean(editRow) && editRow.status !== 'draft'

  const openNew = (product, supplierName = '') => {
    setEditingId(null)
    setErrors({})
    setForm(
      product
        ? {
            ...emptyPurchaseForm(supplierName),
            lines: [newPurchaseLine(product, '1')],
          }
        : emptyPurchaseForm(supplierName),
    )
    setFormOpen(true)
  }

  // /purchases?buy=MRP-1042 opens the order form with that SKU on line one and its usual
  // supplier already chosen — this is how the low-stock card hands a reorder over to buying.
  useEffect(() => {
    const sku = searchParams.get('buy')
    if (!sku || !data) return
    const product = data.products.find((row) => row.sku.toUpperCase() === sku.toUpperCase())
    if (product) {
      const known = supplierBySku().get(String(product.sku).toUpperCase())
      openNew(product, known ?? '')
      if (!known)
        push({
          title: `${product.sku} has no supplier on file`,
          description: 'Pick who this order goes to, or add them from the Suppliers page.',
          tone: 'info',
        })
    } else
      push({
        title: `${sku} is not in the catalog`,
        description: 'Order a product that exists, or add it from the Products page.',
        tone: 'warning',
      })
    const next = new URLSearchParams(searchParams)
    next.delete('buy')
    setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, data])

  // /purchases?supplier=Northwind Supplies opens a blank order already addressed to them —
  // this is how a supplier record hands "Order" over to the register. A supplier the master
  // has stopped cannot take a new order, so the handoff says so rather than opening a form
  // that would refuse to save, and someone who is not on this business's master is refused
  // outright instead of being typed in as free text.
  useEffect(() => {
    const name = searchParams.get('supplier')
    if (!name || !data) return
    const listed = data.suppliers.find(
      (supplier) => supplier.name.toLowerCase() === name.toLowerCase(),
    )
    if (!listed)
      push({
        title: 'That supplier is not on your master',
        description: `No supplier named “${name}” belongs to ${data.business?.name ?? 'this business'}. Add them from the Suppliers page first.`,
        tone: 'warning',
      })
    else if (!canOrderFrom(listed))
      push({
        title: `${listed.name} cannot take a new order`,
        description: `They are ${statusLabelSp(listed.status).toLowerCase()} on the supplier master. Reactivate them from the Suppliers page, or choose another supplier.`,
        tone: 'warning',
      })
    else openNew(null, listed.name)
    const next = new URLSearchParams(searchParams)
    next.delete('supplier')
    setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, data])

  const openEdit = (row) => {
    setEditingId(row.id)
    setErrors({})
    setForm(purchaseForm(row))
    setFormOpen(true)
    setDetailId(null)
  }

  const setField = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const setLineField = (key, field, value) => {
    setForm((current) => ({
      ...current,
      lines: current.lines.map((line) => (line.key === key ? { ...line, [field]: value } : line)),
    }))
    setErrors((current) => ({
      ...current,
      [`${key}.${field}`]: undefined,
      [`${key}.sku`]: field === 'productId' ? undefined : current[`${key}.sku`],
    }))
  }

  const addLine = () =>
    setForm((current) => ({ ...current, lines: [...current.lines, newPurchaseLine()] }))

  const removeLine = (key) =>
    setForm((current) =>
      current.lines.length > 1
        ? { ...current, lines: current.lines.filter((line) => line.key !== key) }
        : current,
    )

  const saveOrder = async (event) => {
    event.preventDefault()
    try {
      if (editingId != null) {
        const purchase = await edit(editingId, form)
        push({
          title: `${purchase.po} re-lined`,
          description: `${describeOrder(purchase)} · ${formatCurrency(purchase.total)} · ${formatNumber(
            purchase.units,
          )} units ordered. No stock moved, that happens when a delivery is booked in.`,
          tone: 'success',
        })
        setFormOpen(false)
        setDetailId(purchase.id)
        return
      }
      const result = await create(form)
      const { purchase } = result
      push({
        title: `${purchase.po} ${purchase.status === 'draft' ? 'drafted' : 'placed'}`,
        description: `${purchase.supplier} · ${formatCurrency(purchase.total)} · ${formatNumber(
          purchase.units,
        )} units across ${formatNumber(purchase.lines.length)} line${purchase.lines.length === 1 ? '' : 's'}${
          purchase.amountPaid > 0 ? ` · ${formatCurrency(purchase.amountPaid)} paid` : ''
        }${
          purchase.status === 'draft'
            ? ' · a draft owes the supplier nothing and books no stock'
            : ' · nothing has been received yet'
        }.`,
        tone: 'success',
      })
      setFormOpen(false)
      setDetailId(purchase.id)
    } catch (failure) {
      if (failure?.fields) {
        setErrors(failure.fields)
        push({
          title: 'The order was not filed',
          description: failure.message || 'Check the highlighted fields, nothing was written.',
          tone: 'warning',
        })
        return
      }
      push({
        title: 'The order was not filed',
        description: failure?.message ?? 'The register refused this order. Try again.',
        tone: 'danger',
      })
    }
  }

  const runPlace = async (row) => {
    try {
      const purchase = await place(row.id)
      push({
        title: `${purchase.po} placed with ${purchase.supplier}`,
        description: `${formatNumber(purchase.units)} units are now expected from ${formatCurrency(
          purchase.total,
        )} of committed spend. No stock has moved yet.`,
        tone: 'success',
      })
      setDetailId(purchase.id)
    } catch (failure) {
      if (failure?.fields) {
        push({
          title: 'The order was not placed',
          description: Object.values(failure.fields)[0] ?? 'Nothing changed.',
          tone: 'warning',
        })
        return
      }
      push({
        title: 'The order was not placed',
        description: failure?.message ?? 'The register refused this draft.',
        tone: 'danger',
      })
    }
  }

  const openReceive = (row) => {
    setReceiveErrors({})
    setReceiveForm({ units: {}, grn: '', receivedAt: isoDay(new Date()), note: '' })
    setReceiveFor(row.id)
    if (detailId === row.id) setDetailId(null)
  }

  const setReceiveUnit = (key, value) => {
    setReceiveForm((current) => ({ ...current, units: { ...current.units, [key]: value } }))
    setReceiveErrors((current) => ({ ...current, [`${key}.units`]: undefined }))
  }

  const setReceiveField = (key, value) => {
    setReceiveForm((current) => ({ ...current, [key]: value }))
    setReceiveErrors((current) => ({ ...current, [key]: undefined }))
  }

  const saveReceive = async (event) => {
    event.preventDefault()
    try {
      const result = await receive(receiveFor, receiveForm)
      push({
        title: `${formatNumber(result.units)} units booked into stock on ${result.purchase.po}`,
        description: `${result.grn} · ${formatNumber(result.movements.length)} stock movement${
          result.movements.length === 1 ? '' : 's'
        } posted${
          result.complete
            ? ` · ${result.purchase.po} is now fully received`
            : ` · ${formatNumber(result.outstanding)} units still expected`
        }.`,
        tone: 'success',
      })
      setReceiveFor(null)
      setDetailId(result.purchase.id)
    } catch (failure) {
      if (failure?.fields) {
        setReceiveErrors(failure.fields)
        push({
          title: 'Nothing was booked into stock',
          description:
            Object.values(failure.fields)[0] ??
            'The delivery was refused whole, no movement was posted.',
          tone: 'warning',
        })
        return
      }
      push({
        title: 'The delivery was not booked',
        description: failure?.message ?? 'The ledger refused this delivery.',
        tone: 'danger',
      })
    }
  }

  const openPay = (row) => {
    setPayErrors({})
    setPayForm({
      amount: String(row.balance),
      method: row.method ?? 'bank',
      reference: '',
      note: '',
    })
    setPayFor(row.id)
    if (detailId === row.id) setDetailId(null)
  }

  const savePayment = async (event) => {
    event.preventDefault()
    const before = payRow
    try {
      const purchase = await pay(payFor, payForm)
      const booked = purchase.amountPaid - (before?.amountPaid ?? 0)
      push({
        title: `${formatCurrency(booked)} booked on ${purchase.po}`,
        description:
          purchase.paymentStatus === 'unrecorded'
            ? `${formatCurrency(purchase.amountPaid)} of the ${formatCurrency(purchase.total)} billed is now on file. The order still reads Not on file until the whole amount is recorded, because what the history did not state is unknown rather than unpaid.`
            : purchase.balance > 0
              ? `${formatCurrency(purchase.balance)} is still owed to ${purchase.supplier}.`
              : `${purchase.po} is settled, the status moved on its own.`,
        tone: 'success',
      })
      setPayFor(null)
      setDetailId(purchase.id)
    } catch (failure) {
      if (failure?.fields) {
        setPayErrors(failure.fields)
        return
      }
      push({
        title: 'The payment was not recorded',
        description: failure?.message ?? 'The register refused this entry.',
        tone: 'danger',
      })
    }
  }

  const openCancel = (row) => {
    setCancelErrors({})
    setCancelForm({ reason: '' })
    setCancelFor(row.id)
    if (detailId === row.id) setDetailId(null)
  }

  const saveCancel = async (event) => {
    event.preventDefault()
    try {
      const result = await cancel(cancelFor, { reason: cancelForm.reason })
      push({
        title: `${result.purchase.po} cancelled`,
        description: `${formatNumber(result.expected)} unit${result.expected === 1 ? '' : 's'} stop being expected${
          result.landed > 0
            ? ` · ${formatNumber(result.landed)} already received stay on the shelf and in the ledger`
            : ' · nothing had arrived'
        }${result.owed > 0 ? ` · ${formatCurrency(result.owed)} is still owed` : ''}.`,
        tone: 'warning',
      })
      setCancelFor(null)
      setDetailId(result.purchase.id)
    } catch (failure) {
      if (failure?.fields) {
        setCancelErrors(failure.fields)
        push({
          title: 'The order was not cancelled',
          description: Object.values(failure.fields)[0] ?? 'Nothing changed.',
          tone: 'warning',
        })
        return
      }
      push({
        title: 'The order was not cancelled',
        description: failure?.message ?? 'The register refused this cancellation.',
        tone: 'danger',
      })
    }
  }

  // Sends a movement reference to the ledger, where its entry lives.
  const showMovement = (ref) => {
    setDetailId(null)
    navigate(`/stock-movements?q=${encodeURIComponent(ref)}`)
  }

  const exportRegister = () =>
    push({
      title: 'CSV export queued',
      description: `${formatNumber(view.length)} purchase orders, generation runs server-side once Supabase is connected.`,
      tone: 'info',
    })

  const columns = useMemo(
    () =>
      buildPurchaseColumns({
        onOpen: (row) => setDetailId(row.id),
        onReceive: (row) => openReceive(row),
        onPlace: (row) => runPlace(row),
        onPay: (row) => openPay(row),
      }),
    // The handlers only act on the row they are handed, so the column set is stable and
    // cannot be left holding a stale row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const rangeActive = Boolean(range.from || range.to || range.range)

  return (
    <div>
      <PageHeader
        title="Purchases"
        description="Raise an order, follow the deliveries in and keep the supplier's money straight, one register."
      >
        <Button variant="outline" onClick={exportRegister} disabled={rows.length === 0}>
          <Download className="h-4 w-4" />
          Export CSV
        </Button>
        <Button onClick={() => openNew(null)} disabled={status !== 'ready'}>
          <Plus className="h-4 w-4" />
          New Purchase Order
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
            <SkeletonTable rows={8} columns={9} />
          </section>
        </>
      )}

      {status === 'error' && (
        <EmptyState
          icon={WifiOff}
          title="The purchase register could not be read"
          description={error?.message ?? 'The purchases query did not return.'}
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
              fill
              items={[
                { value: 'all', label: 'All orders', count: tabCounts.all },
                ...PURCHASE_STATUS_LIST.map((spec) => ({
                  value: spec.value,
                  label: spec.label,
                  count: tabCounts[spec.value],
                })),
              ]}
            />
          </section>

          <section className="mt-4">
            {rows.length === 0 ? (
              <EmptyState
                icon={ShoppingCart}
                title="No purchase orders yet"
                description="Nothing has been bought on this register. Raising an order files the document; booking a delivery is what moves stock and posts the movements."
              >
                <Button onClick={() => openNew(null)}>
                  <Plus className="h-4 w-4" />
                  New Purchase Order
                </Button>
              </EmptyState>
            ) : (
              <RecordTable
                title="Purchase Orders"
                subtitle={`${formatNumber(view.length)} of ${formatNumber(
                  rows.length,
                )} orders · newest first${rangeActive ? ` · ${windowLabel(range)}` : ''}`}
                columns={columns}
                rows={view}
                pageSize={12}
                pageSizeOptions={[12, 25, 50]}
                initialSort={{ key: 'ordered', dir: 'desc' }}
                searchKeys={['po', 'supplier', 'reference', 'note', 'placedBy', 'recordedBy']}
                searchPlaceholder="Search PO number, supplier, reference or note…"
                filters={[
                  {
                    key: 'sku',
                    allLabel: 'All Products',
                    options: data.products.map((product) => ({
                      value: product.sku,
                      label: `${product.sku}, ${product.name}`,
                    })),
                    width: 'w-56',
                    ariaLabel: 'Filter by product ordered',
                    match: (row, value) =>
                      (row.lines ?? []).some(
                        (line) => String(line.sku).toUpperCase() === String(value).toUpperCase(),
                      ),
                  },
                  {
                    key: 'supplier',
                    allLabel: 'All Suppliers',
                    options: data.facets.suppliers,
                    width: 'w-48',
                    ariaLabel: 'Filter by supplier',
                  },
                  {
                    key: 'paymentStatus',
                    allLabel: 'Any Payment State',
                    options: data.facets.paymentStates.map((entry) => ({
                      value: entry.value,
                      label: entry.label,
                    })),
                    width: 'w-44',
                    ariaLabel: 'Filter by payment status',
                  },
                  {
                    key: 'delivery',
                    allLabel: 'Any Delivery',
                    options: [
                      { value: 'awaiting', label: 'Still expecting goods' },
                      { value: 'complete', label: 'Fully received' },
                      { value: 'late', label: 'Past expected date' },
                      { value: 'carried', label: 'Counted, no line record' },
                    ],
                    width: 'w-48',
                    ariaLabel: 'Filter by delivery state',
                    match: (row, value) => {
                      if (value === 'awaiting') return row.canReceive
                      if (value === 'complete') return row.status === 'received'
                      if (value === 'late') return isOverdue(row)
                      return row.carriedReceived > 0
                    },
                  },
                  {
                    key: 'value',
                    allLabel: 'Any Value',
                    options: [
                      { value: 'high', label: 'Above $2,000' },
                      { value: 'low', label: 'Under $2,000' },
                    ],
                    width: 'w-40',
                    ariaLabel: 'Filter by order value',
                    match: (row, value) => (value === 'high' ? row.total >= 2000 : row.total < 2000),
                  },
                ]}
                toolbarExtra={
                  <DateRangeFilter value={range} onChange={setRange} label="purchases" />
                }
                actions={
                  <Button variant="secondary" size="sm" onClick={() => openNew(null)}>
                    <Plus className="h-3.5 w-3.5" />
                    New
                  </Button>
                }
                emptyMessage={
                  rangeActive
                    ? 'No purchase orders in this date window, widen it, clear it, or check the status tab. An undated draft never shows inside a window.'
                    : 'No purchase orders match the current search and filters.'
                }
              />
            )}
          </section>

          <p className="mt-4 flex items-center gap-2 text-xs text-mute/70">
            <Database className="h-3.5 w-3.5 shrink-0 text-teal-soft" />
            {formatNumber(rows.length)} orders read from {data.persistedIn}
          </p>

          {/* Says so when the table refused the read, rather than letting the demo
              register stand in quietly behind cards that look populated. */}
          {data.syncFailure && (
            <div className="mt-3">
              <AccessNote>
                {data.source === 'demo'
                  ? `These are the demo orders, not the workspace’s: ${data.syncFailure}`
                  : data.syncFailure}
              </AccessNote>
            </div>
          )}

          <p className="mt-4 flex flex-wrap items-center gap-2 text-xs leading-5 text-mute/70">
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            An order never changes stock on its own, a booked delivery does, and the receipt
            ledger is what decides whether an order is partially or fully received, so
            re-marking one cannot count a crate twice.{' '}
            {data.source === 'supabase'
              ? // A row read off the table has no units that arrived without a line behind
                // them: qty_received lives on the line and the receipt event names it. Nor does
                // it have money that predates this module — the payments are on the row, so what
                // is still unsettled is stated off them instead of a gap that cannot exist.
                <>
                Every order here is a row in the register, so nothing counts units it has no
                line for; {formatNumber(nothingPaid)} placed
                {nothingPaid === 1 ? ' order has' : ' orders have'} nothing paid against them
                {summary.unreconciled > 0
                  ? `, and ${formatNumber(summary.unreconciled)} state a total their lines do not add up to`
                  : ''}
                .
                </>
              : <>
                {formatNumber(summary.untraceable)} order
                {summary.untraceable === 1 ? '' : 's'} in the existing history count{' '}
                {formatNumber(summary.carriedUnits)} units with no line record,{' '}
                {formatNumber(summary.moneyUnrecorded)} have no payments on file
                {summary.restated > 0
                  ? `, ${formatNumber(summary.restated)} read differently once their own numbers were counted`
                  : ''}
                {summary.unreconciled > 0
                  ? ` and ${formatNumber(summary.unreconciled)} state a total their lines do not add up to`
                  : ''}
                .</>}
            {data.business && `Filed under ${data.business}.`}
          </p>
        </>
      )}

      {/* New / edit order */}
      <Modal
        open={formOpen}
        onClose={() => (busy ? undefined : setFormOpen(false))}
        size="xl"
        title={editRow ? `Edit ${editRow.po}` : 'New purchase order'}
        description={
          editRow
            ? dealLocked
              ? `${editRow.supplier} · placed ${editRow.ordered} · its lines and terms are the agreement, so only the delivery date, the reference and the note can be corrected here`
              : `${editRow.supplier} · ordered ${editRow.ordered} · the lines can still be re-cut because nothing has landed`
            : 'The supplier, the lines and the money owed, filed as one document that moves no stock.'
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="purchase-form" disabled={busy}>
              {busy && <Spinner className="h-4 w-4 text-[#04231a]" />}
              {busy ? 'Filing…' : editRow ? 'Save order' : 'Raise order'}
            </Button>
          </>
        }
      >
        <PurchaseForm
          mode={editRow ? 'edit' : 'new'}
          values={form}
          errors={errors}
          onChange={setField}
          onLineChange={setLineField}
          onAddLine={addLine}
          onRemoveLine={removeLine}
          onSubmit={saveOrder}
          products={data?.products ?? []}
          suppliers={data?.suppliers ?? []}
          nextPo={data?.nextPo}
          recordedBy={data?.me}
          dealLocked={dealLocked}
          busy={busy}
        />
      </Modal>

      {/* Order sheet */}
      <Modal
        open={detail !== null}
        onClose={() => setDetailId(null)}
        size="xl"
        title={detail ? `Purchase order ${detail.po}` : ''}
        description={
          detail
            ? `${detail.supplier} · ordered ${detail.ordered || 'on no date'} · ${formatCurrency(
                detail.total,
              )} billed`
            : ''
        }
        footer={
          <Button variant="secondary" onClick={() => setDetailId(null)}>
            Close
          </Button>
        }
      >
        <PurchaseOrder
          doc={doc}
          busy={busy && receiveFor === null && payFor === null && cancelFor === null}
          onReceive={() => detail && openReceive(detail)}
          onPay={() => detail && openPay(detail)}
          onEdit={() => detail && openEdit(detail)}
          onCancel={() => detail && openCancel(detail)}
          onViewMovements={showMovement}
        />
      </Modal>

      {/* Book a delivery */}
      <Modal
        open={receiveRow !== null}
        onClose={() => (busy ? undefined : setReceiveFor(null))}
        size="xl"
        title={receiveRow ? `Receive ${receiveRow.po}` : ''}
        description="Books the crate onto the shelf: one stock movement per line and a goods-receipt note, as one unit of work."
        footer={
          <>
            <Button variant="secondary" onClick={() => setReceiveFor(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="receive-form" disabled={busy}>
              {busy && <Spinner className="h-4 w-4 text-[#04231a]" />}
              {busy ? 'Booking…' : 'Book into stock'}
            </Button>
          </>
        }
      >
        <ReceiveForm
          row={receiveRow}
          values={receiveForm}
          errors={receiveErrors}
          onChange={setReceiveField}
          onUnitChange={setReceiveUnit}
          onSubmit={saveReceive}
          liveRegister={data?.source === 'supabase'}
          busy={busy}
        />
      </Modal>

      {/* Pay the supplier */}
      <Modal
        open={payRow !== null}
        onClose={() => (busy ? undefined : setPayFor(null))}
        title={payRow ? `Payment on ${payRow.po}` : ''}
        description="Books money against the supplier's bill. No payment is processed and no stock moves."
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayFor(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="pay-form" disabled={busy}>
              {busy && <Spinner className="h-4 w-4 text-[#04231a]" />}
              {busy ? 'Booking…' : 'Book payment'}
            </Button>
          </>
        }
      >
        <PaySupplierForm
          row={payRow}
          values={payForm}
          errors={payErrors}
          onChange={(key, value) => {
            setPayForm((current) => ({ ...current, [key]: value }))
            setPayErrors((current) => ({ ...current, [key]: undefined }))
          }}
          onSubmit={savePayment}
          busy={busy}
        />
      </Modal>

      {/* Cancel the order */}
      <Modal
        open={cancelRow !== null}
        onClose={() => (busy ? undefined : setCancelFor(null))}
        title={cancelRow ? `Cancel ${cancelRow.po}` : ''}
        description="Stops the order and its future deliveries. What has already landed stays on the shelf."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelFor(null)} disabled={busy}>
              Keep the order
            </Button>
            <Button variant="danger" type="submit" form="cancel-form" disabled={busy}>
              {busy && <Spinner className="h-4 w-4 text-white" />}
              {busy ? 'Cancelling…' : 'Cancel order'}
            </Button>
          </>
        }
      >
        <CancelOrderForm
          row={cancelRow}
          values={cancelForm}
          errors={cancelErrors}
          onChange={(key, value) => {
            setCancelForm((current) => ({ ...current, [key]: value }))
            setCancelErrors((current) => ({ ...current, [key]: undefined }))
          }}
          onSubmit={saveCancel}
          busy={busy}
        />
      </Modal>
    </div>
  )
}
