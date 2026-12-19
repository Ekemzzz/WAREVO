import { CircleDollarSign, PackageCheck, ShoppingCart, Truck } from 'lucide-react'

import { RecordTable } from '@/components/table/RecordTable'
import { PurchaseTrendChart } from './ReportCharts'
import { RankBars } from './RankCharts'
import { MiniStat } from './SalesSection'
import { BasisNote, DeltaPill, NothingMeasured, ReportCard, reportFormat } from './reportMeta'
import { Badge } from '@/components/common'


// §6 — purchase analytics.
 
//  What the business ordered, when it landed and who it came from. Expenditure is kept in its
//  own column throughout and never folded into cost of goods sold: an order that is still on
//  the shelf is stock, not a cost of sale, and the two numbers answering different questions
//  must not be added together to make a third that answers neither.
 

const STATUS_TONE = {
  draft: 'neutral',
  ordered: 'info',
  partial: 'warning',
  received: 'success',
  cancelled: 'danger',
  overdue: 'danger',
}

export function PurchasesSection({ report }) {
  const fmt = reportFormat(report)
  const { purchases } = report
  const summary = purchases.summary

  const historyColumns = [
    {
      key: 'po',
      label: 'Order',
      sortable: true,
      render: (row) => (
        <span className="font-semibold text-ink/90">{row.po}</span>
      ),
    },
    { key: 'supplier', label: 'Supplier', sortable: true },
    { key: 'orderedLabel', label: 'Raised', sortable: true, sortValue: (row) => row.orderedAt, render: (row) => row.orderedLabel || 'Not dated' },
    {
      key: 'status',
      label: 'State',
      sortable: true,
      render: (row) => (
        <Badge tone={STATUS_TONE[row.status] ?? 'neutral'}>{row.statusLabel ?? row.status}</Badge>
      ),
    },
    { key: 'units', label: 'Units', align: 'right', sortable: true, render: (row) => fmt.num(row.units) },
    {
      key: 'receivedUnits',
      label: 'Landed',
      align: 'right',
      sortable: true,
      render: (row) => (
        <span className={row.receivedUnits >= row.units ? 'text-success' : 'text-mute'}>
          {fmt.num(row.receivedUnits)}
        </span>
      ),
    },
    {
      key: 'total',
      label: purchases.basis === 'lines' ? 'Matched lines' : 'Order value',
      align: 'right',
      sortable: true,
      render: (row) => (
        <span className="font-semibold text-ink/90">{fmt.money(row.total)}</span>
      ),
    },
    {
      key: 'balance',
      label: 'Balance',
      align: 'right',
      sortable: true,
      render: (row) => (
        <span>
          {fmt.money(row.balance)}
          <span className="ml-1 block text-[10px] text-mute/60">{row.paymentStatusLabel}</span>
        </span>
      ),
    },
  ]

  const supplierColumns = [
    { key: 'supplier', label: 'Supplier', sortable: true },
    { key: 'orders', label: 'Orders', align: 'right', sortable: true, render: (row) => fmt.num(row.orders) },
    { key: 'value', label: 'Ordered value', align: 'right', sortable: true, render: (row) => fmt.money(row.value) },
    {
      key: 'landedUnits',
      label: 'Units landed',
      align: 'right',
      sortable: true,
      render: (row) => fmt.num(row.landedUnits),
    },
    {
      key: 'awaitingUnits',
      label: 'Still expected',
      align: 'right',
      sortable: true,
      render: (row) => (row.awaitingUnits ? <span className="text-warning">{fmt.num(row.awaitingUnits)}</span> : fmt.num(0)),
    },
    { key: 'owed', label: 'Owed', align: 'right', sortable: true, render: (row) => fmt.money(row.owed) },
  ]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat
          icon={ShoppingCart}
          label="Purchase Expenditure"
          value={fmt.money(purchases.spend)}
          note={`${fmt.num(purchases.counted)} of ${fmt.num(purchases.orders)} orders, cancellations excluded`}
        />
        <MiniStat
          icon={Truck}
          label="Units Ordered"
          value={fmt.num(purchases.units)}
          note={`${fmt.num(summary.stillExpected)} still expected from the period's orders`}
        />
        <MiniStat
          icon={PackageCheck}
          label="Units Landed"
          value={fmt.num(purchases.landed)}
          note={`${summary.receiptRate}% of ordered units received`}
        />
        <MiniStat
          icon={CircleDollarSign}
          label="Average Order"
          value={fmt.money(summary.average)}
          note={`Largest ${fmt.money(summary.largest)} · ${fmt.num(summary.drafts)} still drafts`}
        />
      </div>

      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <PurchaseTrendChart report={report} />
        </div>
        <RankBars
          title="Spend by Supplier"
          subtitle={`${fmt.num(purchases.bySupplier.length)} suppliers ordered from`}
          rows={purchases.bySupplier.map((row) => ({ name: row.supplier, value: row.value, orders: row.orders }))}
          format={(value) => fmt.whole(value)}
          hint={(row) => `${row.orders} orders`}
          limit={8}
          empty="No purchase orders were raised inside this window."
        />
      </div>

      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-3">
        <ReportCard title="Against the previous period" subtitle={report.prior ? `${report.prior.from} to ${report.prior.to}` : 'Nothing dated before this window'}>
          {purchases.prior ? (
            <>
              <div className="flex flex-wrap gap-2">
                <DeltaPill value={purchases.delta.spend} invert label="expenditure" />
                <DeltaPill value={purchases.delta.orders} label="order count" />
              </div>
              <ul className="mt-3 space-y-1.5 text-xs text-mute">
                <li className="flex justify-between gap-3">
                  <span>Ordered now / then</span>
                  <span className="tabular-nums text-ink/90">
                    {fmt.money(purchases.spend)} / {fmt.money(purchases.prior.spend)}
                  </span>
                </li>
                <li className="flex justify-between gap-3">
                  <span>Units ordered</span>
                  <span className="tabular-nums text-ink/90">
                    {fmt.num(purchases.units)} / {fmt.num(purchases.prior.units)}
                  </span>
                </li>
                <li className="flex justify-between gap-3">
                  <span>Orders counted</span>
                  <span className="tabular-nums text-ink/90">
                    {fmt.num(purchases.counted)} / {fmt.num(purchases.prior.counted)}
                  </span>
                </li>
              </ul>
            </>
          ) : (
            <NothingMeasured>
              No equally long dated window precedes this one, so purchase trends are reported
              without a comparison.
            </NothingMeasured>
          )}
        </ReportCard>

        <ReportCard title="Money and receipts" subtitle="What the register can and cannot confirm" className="xl:col-span-2" bodyClassName="p-3 sm:p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Figure label="Paid against these orders" value={fmt.money(summary.paid)} />
            <Figure label="Owed on them" value={fmt.money(summary.owed)} />
            <Figure
              label="Orders with no payment record"
              value={fmt.num(summary.moneyUnrecorded)}
              tone="warning"
              note={`${fmt.money(summary.moneyUnrecordedValue)} of value sits behind them`}
            />
            <Figure
              label="Totals that do not match their lines"
              value={fmt.num(summary.unreconciled)}
              tone={summary.unreconciled ? 'warning' : 'neutral'}
            />
            <Figure label="Overdue orders" value={fmt.num(summary.overdue)} tone={summary.overdue ? 'danger' : 'neutral'} note={`${fmt.money(summary.overdueValue)} still to land`} />
            <Figure label="Goods landed on cancelled orders" value={fmt.num(summary.cancelledLanded)} note={`${fmt.money(summary.owedCancelled)} still owed for them`} />
          </div>
          <BasisNote>
            {summary.moneyUnrecorded === summary.orders
              ? 'No payment has been recorded against any order in this population, so payables read as unrecorded rather than zero. Nothing here is inferred from an order being old.'
              : `${fmt.num(summary.orders - summary.moneyUnrecorded)} of ${fmt.num(summary.orders)} orders carry a payment record; the rest are reported as unrecorded.`}
          </BasisNote>
        </ReportCard>
      </div>

      <RecordTable
        title="Supplier Breakdown"
        subtitle={`${fmt.num(purchases.bySupplier.length)} suppliers · ${fmt.money(purchases.spend)} ordered`}
        columns={supplierColumns}
        rows={purchases.bySupplier.map((row, index) => ({ ...row, id: `${row.supplier}-${index}` }))}
        searchKeys={['supplier']}
        searchPlaceholder="Find a supplier…"
        pageSize={10}
        initialSort={{ key: 'value', dir: 'desc' }}
        emptyMessage="No supplier was ordered from inside this window."
      />

      <RecordTable
        title="Purchase History"
        subtitle={`${fmt.num(purchases.history.length)} orders dated inside ${report.period.label}`}
        columns={historyColumns}
        rows={purchases.history}
        searchKeys={['po', 'supplier']}
        searchPlaceholder="Find an order or supplier…"
        filters={[
          {
            key: 'status',
            allLabel: 'All states',
            options: [...new Set(purchases.history.map((row) => row.status))].map((value) => ({
              value,
              label: purchases.history.find((row) => row.status === value).statusLabel ?? value,
            })),
          },
          { key: 'supplier', allLabel: 'All suppliers', options: report.facets.suppliers },
        ]}
        pageSize={10}
        pageSizeOptions={[10, 25, 50]}
        initialSort={{ key: 'orderedAt', dir: 'desc' }}
        emptyMessage="No purchase orders fall inside the current filters."
      />

    </div>
  )
}

function Figure({ label, value, note, tone = 'neutral' }) {
  return (
    <div className="rounded-lg border border-edge bg-base/40 px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-mute">{label}</p>
      <p
        className={
          tone === 'warning'
            ? 'mt-1 text-base font-bold text-warning tabular-nums'
            : tone === 'danger'
              ? 'mt-1 text-base font-bold text-danger tabular-nums'
              : 'mt-1 text-base font-bold text-ink tabular-nums'
        }
      >
        {value}
      </p>
      {note && <p className="mt-0.5 text-[11px] text-mute/70">{note}</p>}
    </div>
  )
}
