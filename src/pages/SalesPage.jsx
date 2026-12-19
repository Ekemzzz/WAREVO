import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Database,
  Download,
  Plus,
  RefreshCw,
  ReceiptText,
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
  PaymentForm,
  RefundForm,
  SaleForm,
  SaleReceipt,
  buildSaleColumns,
} from '@/components/sales'
import { RecordTable } from '@/components/table/RecordTable'
import { useSales } from '@/hooks/useSales'
import { useToast } from '@/context/ToastContext'
import {
  buildReceipt,
  describeSale,
  emptySaleForm,
  newSaleLine,
  summarizeSales,
} from '@/services/salesService'
import { withinWindow } from '@/utils/date'
import { PAYMENT_STATUS_LIST, WALK_IN_CUSTOMER } from '@/utils/sales'
import { formatCurrency, formatDate, formatNumber } from '@/utils/format'

//  Cards for the register. Every figure is summed from the rows in the table. 
function buildStats(summary) {
  const { byStatus } = summary
  return [
    {
      id: 'revenue',
      label: 'Revenue',
      value: formatCurrency(summary.revenue),
      icon: 'trending-up',
      tone: 'accent',
      caption: `${formatCurrency(summary.margin)} margin on ${formatCurrency(
        summary.cost,
      )} of cost · ${formatCurrency(summary.average)} average order`,
    },
    {
      id: 'orders',
      label: 'Sales Orders',
      value: formatNumber(summary.orders),
      icon: 'receipt-text',
      tone: 'teal',
      caption: `${formatNumber(summary.units)} units across ${formatNumber(
        summary.skus,
      )} SKUs · ${formatNumber(summary.customers)} customers`,
    },
    {
      id: 'collected',
      label: 'Collected',
      value: formatCurrency(summary.collected),
      icon: 'banknote',
      tone: 'accent',
      caption: `${formatNumber(byStatus.paid.count)} settled in full · largest ${formatCurrency(
        summary.largest,
      )}`,
    },
    {
      id: 'outstanding',
      label: 'Outstanding',
      value: formatCurrency(summary.outstanding),
      icon: 'alert',
      tone: summary.outstanding > 0 ? 'danger' : 'teal',
      caption: `${formatNumber(byStatus.unpaid.count)} unpaid · ${formatNumber(
        byStatus.partial.count,
      )} partially paid${summary.refunded ? ` · ${formatNumber(summary.refunded)} refunded` : ''}`,
    },
  ]
}

export default function SalesPage() {
  const { push } = useToast()
  const navigate = useNavigate()
  const { status, data, error, busy, reload, create, pay, refund } = useSales()
  const [searchParams, setSearchParams] = useSearchParams()

  const [tab, setTab] = useState('all')
  const [range, setRange] = useState({ from: '', to: '' })
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(emptySaleForm)
  const [errors, setErrors] = useState({})
  const [detailId, setDetailId] = useState(null)
  const [collectFor, setCollectFor] = useState(null)
  const [payForm, setPayForm] = useState({ amount: '', method: 'cash', note: '' })
  const [payErrors, setPayErrors] = useState({})
  const [refundFor, setRefundFor] = useState(null)
  const [refundForm, setRefundForm] = useState({ reason: '', restock: true })
  const [refundErrors, setRefundErrors] = useState({})

  const rows = data?.rows ?? []
  // The date window lives on the page rather than inside the toolbar, so RecordTable
  // re-filters when it changes instead of holding a stale matcher.
  const windowed = useMemo(
    () => rows.filter((row) => withinWindow(row.at, range)),
    [rows, range],
  )
  const view = useMemo(
    () => (tab === 'all' ? windowed : windowed.filter((row) => row.status === tab)),
    [windowed, tab],
  )
  const summary = useMemo(() => (data ? summarizeSales(windowed) : null), [data, windowed])
  const stats = useMemo(() => (summary ? buildStats(summary) : []), [summary])

  const tabCounts = useMemo(() => {
    const counts = { all: windowed.length }
    PAYMENT_STATUS_LIST.forEach((spec) => {
      counts[spec.value] = windowed.filter((row) => row.status === spec.value).length
    })
    return counts
  }, [windowed])

  const detail = detailId == null ? null : rows.find((row) => row.id === detailId) ?? null
  const receipt = useMemo(
    () => (detail ? buildReceipt(detail, { business: data?.business }) : null),
    // Rebuilt whenever the row behind it changes, so a payment recorded a moment ago
    // is on the receipt the same screen shows.
    [detail, data?.business],
  )
  const collectRow = collectFor == null ? null : rows.find((row) => row.id === collectFor) ?? null
  const refundRow = refundFor == null ? null : rows.find((row) => row.id === refundFor) ?? null
  // A line whose SKU has since left the catalog has no shelf to return to; the form
  // says so instead of promising units that cannot be put back.
  const refundSkipped = refundRow
    ? (refundRow.lines ?? []).filter(
        (line) =>
          !(data?.products ?? []).some(
            (product) =>
              (line.productId != null && product.id === line.productId) ||
              String(product.sku).toUpperCase() === String(line.sku).toUpperCase(),
          ),
      ).length
    : 0

  const openNew = (product) => {
    setErrors({})
    setForm(
      product
        ? { ...emptySaleForm(), lines: [newSaleLine(product, '1')] }
        : emptySaleForm(),
    )
    setFormOpen(true)
  }

  // /sales?sell=MRP-1042 opens the order form with that SKU already on line one,
  // which is how a product view hands a sale over to the counter.
  useEffect(() => {
    const sku = searchParams.get('sell')
    if (!sku || !data) return
    const product = data.products.find((row) => row.sku.toUpperCase() === sku.toUpperCase())
    if (product) openNew(product)
    else
      push({
        title: `${sku} is not in the catalog`,
        description: 'Sell a product that exists, or add it from the Products page.',
        tone: 'warning',
      })
    const next = new URLSearchParams(searchParams)
    next.delete('sell')
    setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, data])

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
    setForm((current) => ({ ...current, lines: [...current.lines, newSaleLine()] }))

  const removeLine = (key) =>
    setForm((current) =>
      current.lines.length > 1
        ? { ...current, lines: current.lines.filter((line) => line.key !== key) }
        : current,
    )

  const saveSale = async (event) => {
    event.preventDefault()
    try {
      const result = await create(form)
      const { sale, movements } = result
      push({
        title: 'Sale recorded',
        description: `${describeSale(sale)} · ${formatCurrency(sale.total)} · ${formatNumber(
          movements.length,
        )} stock movements posted${
          sale.change > 0 ? ` · ${formatCurrency(sale.change)} change given` : ''
        }${
          sale.balance > 0
            ? ` · ${formatCurrency(sale.balance)} still outstanding`
            : ' · settled at the counter'
        }.`,
        tone: 'success',
      })
      setFormOpen(false)
      setDetailId(sale.id)
    } catch (failure) {
      if (failure?.fields) {
        setErrors(failure.fields)
        push({
          title: 'The sale was not filed',
          description:
            failure.message || 'Check the highlighted lines, no stock left the shelf.',
          tone: 'warning',
        })
        return
      }
      push({
        title: 'The sale was not filed',
        description: failure?.message ?? 'The register refused this order. Try again.',
        tone: 'danger',
      })
    }
  }

  const openCollect = (row) => {
    setPayErrors({})
    setPayForm({
      amount: String(row.balance),
      method: row.method ?? 'cash',
      note: '',
    })
    setCollectFor(row.id)
  }

  const savePayment = async (event) => {
    event.preventDefault()
    try {
      const sale = await pay(collectFor, {
        amount: Number(payForm.amount),
        method: payForm.method,
        note: payForm.note,
      })
      push({
        title: `${formatCurrency(sale.amountPaid - collectRow.amountPaid)} booked on ${sale.invoice}`,
        description:
          sale.balance > 0
            ? `${formatCurrency(sale.balance)} is still outstanding on this invoice.`
            : `${sale.invoice} is settled, the status moved on its own.`,
        tone: 'success',
      })
      setCollectFor(null)
      setDetailId(sale.id)
    } catch (failure) {
      if (failure?.fields) {
        setPayErrors(failure.fields)
        return
      }
      push({
        title: 'The payment was not booked',
        description: failure?.message ?? 'The register refused this entry.',
        tone: 'danger',
      })
    }
  }

  const openRefund = (row) => {
    setRefundErrors({})
    setRefundForm({ reason: '', restock: true })
    setRefundFor(row.id)
  }

  const confirmRefund = async (event) => {
    event.preventDefault()
    try {
      const result = await refund(refundFor, {
        reason: refundForm.reason,
        restock: refundForm.restock,
      })
      push({
        title: `${result.sale.invoice} refunded`,
        description: `${formatCurrency(result.returned)} back to the customer${
          result.writtenOff > 0 ? `, ${formatCurrency(result.writtenOff)} written off` : ''
        }${
          result.restocked > 0
            ? ` · ${formatNumber(result.restocked)} units returned to stock in ${formatNumber(
                result.movements.length,
              )} movements`
            : ' · no units were returned'
        }${result.skipped > 0 ? ` · ${formatNumber(result.skipped)} line(s) had no shelf to return to` : ''}.`,
        tone: 'success',
      })
      setRefundFor(null)
      setDetailId(result.sale.id)
    } catch (failure) {
      if (failure?.fields) {
        setRefundErrors(failure.fields)
        return
      }
      push({
        title: 'The refund was not recorded',
        description: failure?.message ?? 'The ledger refused this reversal.',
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
      title: 'CSV export is not built',
      // Quoted once the register is a table's, because "queued" would describe a file that no
      // code writes and a server that was never asked.
      description: `${formatNumber(view.length)} invoices are on screen. Nothing has been generated or downloaded — the export exists as a button only.`,
      tone: 'warning',
    })

  const columns = useMemo(
    () =>
      buildSaleColumns({
        onOpen: (row) => setDetailId(row.id),
        onCollect: (row) => openCollect(row),
      }),
    // The handlers only set state from the row they are handed, so the column set is
    // stable and cannot be left holding a stale row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const rangeActive = Boolean(range.from || range.to)

  return (
    <div>
      <PageHeader
        title="Sales"
        description="Record an order, dispatch the stock it takes and keep the money straight, one register."
      >
        <Button variant="outline" onClick={exportRegister} disabled={rows.length === 0}>
          <Download className="h-4 w-4" />
          Export CSV
        </Button>
        <Button onClick={() => openNew(null)} disabled={status !== 'ready'}>
          <Plus className="h-4 w-4" />
          New Sale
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
          title="The register could not be read"
          description={error?.message ?? 'The sales query did not return.'}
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
                { value: 'all', label: 'All sales', count: tabCounts.all },
                ...PAYMENT_STATUS_LIST.map((spec) => ({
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
                icon={ReceiptText}
                title="No sales yet"
                description={
                  data?.source === 'supabase'
                    ? // Says which register is empty and what the button does about it, rather than
                      // leaving a table with no rows looking like a read that quietly failed.
                      'This workspace has filed no invoices. Recording a sale here writes one where it belongs: record_sale() draws the number, takes the units off the shelf and files the invoice, its lines and the stock movements in one transaction, so it is still on this table after a refresh.'
                    : 'Nothing has been sold on this register. Recording a sale issues the invoice, deducts the units and posts one stock movement per line.'
                }
              >
                <Button onClick={() => openNew(null)}>
                  <Plus className="h-4 w-4" />
                  New Sale
                </Button>
              </EmptyState>
            ) : (
              <RecordTable
                title="Sales Register"
                subtitle={`${formatNumber(view.length)} of ${formatNumber(
                  rows.length,
                )} invoices · newest first${rangeActive ? ` · ${windowLabel(range)}` : ''}`}
                columns={columns}
                rows={view}
                pageSize={12}
                pageSizeOptions={[12, 25, 50]}
                initialSort={{ key: 'at', dir: 'desc' }}
                searchKeys={['invoice', 'customer', 'channel', 'reference', 'note', 'soldBy']}
                searchPlaceholder="Search invoice, customer, reference or note…"
                filters={[
                  {
                    key: 'sku',
                    allLabel: 'All Products',
                    options: data.products.map((product) => ({
                      value: product.sku,
                      label: `${product.sku}, ${product.name}`,
                    })),
                    width: 'w-56',
                    ariaLabel: 'Filter by product sold',
                    match: (row, value) =>
                      (row.lines ?? []).some(
                        (line) => String(line.sku).toUpperCase() === String(value).toUpperCase(),
                      ),
                  },
                  {
                    key: 'customer',
                    allLabel: 'All Customers',
                    options: data.facets.customers,
                    width: 'w-48',
                    ariaLabel: 'Filter by customer',
                  },
                  {
                    key: 'channel',
                    allLabel: 'All Channels',
                    options: data.facets.channels,
                    width: 'w-36',
                    ariaLabel: 'Filter by channel',
                  },
                  {
                    key: 'method',
                    allLabel: 'Any Method',
                    options: data.facets.methods.map((method) => ({
                      value: method.value,
                      label: method.label,
                    })),
                    width: 'w-40',
                    ariaLabel: 'Filter by payment method',
                  },
                  {
                    key: 'balance',
                    allLabel: 'Any Balance',
                    options: [
                      { value: 'due', label: 'Balance due' },
                      { value: 'clear', label: 'Fully collected' },
                    ],
                    width: 'w-40',
                    ariaLabel: 'Filter by balance',
                    match: (row, value) =>
                      value === 'due' ? row.balance > 0 : row.balance <= 0,
                  },
                ]}
                toolbarExtra={
                  <DateRangeFilter value={range} onChange={setRange} label="sales" />
                }
                actions={
                  <Button variant="secondary" size="sm" onClick={() => openNew(null)}>
                    <Plus className="h-3.5 w-3.5" />
                    New
                  </Button>
                }
                emptyMessage={
                  rangeActive
                    ? 'No sales in this date window, widen it or clear the status tab.'
                    : 'No sales match the current search and filters.'
                }
              />
            )}
          </section>

          <p className="mt-4 flex items-center gap-2 text-xs text-mute/70">
            <Database className="h-3.5 w-3.5 shrink-0 text-teal-soft" />
            {formatNumber(rows.length)} invoices read from {data.persistedIn}
          </p>

          {/* Says so when the table refused the read, rather than letting the generated demo
              history stand in quietly behind cards that look populated. */}
          {data.syncFailure && (
            <div className="mt-3">
              <AccessNote>
                {data.source === 'demo'
                  ? `These are the demo invoices, not the workspace’s: ${data.syncFailure}`
                  : data.syncFailure}
              </AccessNote>
            </div>
          )}
        </>
      )}

      {/* New sale */}
      <Modal
        open={formOpen}
        onClose={() => (busy ? undefined : setFormOpen(false))}
        size="xl"
        title="Record a sale"
        description="The order, the stock it takes and the money it brings, filed as one record."
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="sale-form" disabled={busy}>
              {busy && <Spinner className="h-4 w-4 text-[#04231a]" />}
              {busy ? 'Filing…' : 'Save sale'}
            </Button>
          </>
        }
      >
        <SaleForm
          values={form}
          errors={errors}
          onChange={setField}
          onLineChange={setLineField}
          onAddLine={addLine}
          onRemoveLine={removeLine}
          onSubmit={saveSale}
          products={data?.products ?? []}
          customers={data?.facets.customers ?? []}
          nextInvoice={data?.nextInvoice}
          recordedBy={data?.me}
          busy={busy}
        />
      </Modal>

      {/* Receipt */}
      <Modal
        open={detail !== null}
        onClose={() => setDetailId(null)}
        size="xl"
        title={detail ? `Receipt ${detail.invoice}` : ''}
        description={
          detail
            ? `${detail.customer || WALK_IN_CUSTOMER} · ${detail.channel} · ${formatDate(
                detail.at,
                { dateStyle: 'medium', timeStyle: 'short' },
              )}`
            : ''
        }
        footer={
          <Button variant="secondary" onClick={() => setDetailId(null)}>
            Close
          </Button>
        }
      >
        <SaleReceipt
          receipt={receipt}
          busy={busy && collectFor === null && refundFor === null}
          onCollect={() => detail && openCollect(detail)}
          onRefund={() => detail && openRefund(detail)}
          onViewMovements={showMovement}
        />
      </Modal>

      {/* Record a payment */}
      <Modal
        open={collectRow !== null}
        onClose={() => (busy ? undefined : setCollectFor(null))}
        title={collectRow ? `Payment on ${collectRow.invoice}` : ''}
        description="Books money against the invoice. No payment is processed and no stock moves."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCollectFor(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="payment-form" disabled={busy}>
              {busy && <Spinner className="h-4 w-4 text-[#04231a]" />}
              {busy ? 'Booking…' : 'Book payment'}
            </Button>
          </>
        }
      >
        <PaymentForm
          row={collectRow}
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

      {/* Refund */}
      <Modal
        open={refundRow !== null}
        onClose={() => (busy ? undefined : setRefundFor(null))}
        title={refundRow ? `Refund ${refundRow.invoice}` : ''}
        description="A recorded reversal: the invoice and its movements stay exactly as they were posted."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRefundFor(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" type="submit" form="refund-form" disabled={busy}>
              {busy && <Spinner className="h-4 w-4 text-white" />}
              {busy ? 'Reversing…' : 'Record refund'}
            </Button>
          </>
        }
      >
        <RefundForm
          row={refundRow}
          values={refundForm}
          errors={refundErrors}
          skipped={refundSkipped}
          onChange={(key, value) => {
            setRefundForm((current) => ({ ...current, [key]: value }))
            setRefundErrors((current) => ({ ...current, [key]: undefined }))
          }}
          onSubmit={confirmRefund}
          busy={busy}
        />
      </Modal>
    </div>
  )
}
