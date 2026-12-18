import { ArrowDownRight, ArrowUpRight, Banknote, Receipt, TrendingUp, Users } from 'lucide-react'

import { RecordTable } from '@/components/table/RecordTable'
import { SalesTrendChart } from './ReportCharts'
import { RankBars } from './RankCharts'
import { BasisNote, DeltaPill, FigureRow, NothingMeasured, ReportCard, reportFormat } from './reportMeta'
import { cn } from '@/utils/cn'


//  §5 — sales performance.
 
//  Revenue, transactions, the average sale and the trend between them, all measured over the
//  window the page asked for. The comparison block only appears when an equally long window
//  before this one actually exists in the register; the report would rather show nothing than
//  pair a real number with a made-up one.
 

function MiniStat({ icon: Icon, label, value, note, tone = 'neutral' }) {
  return (
    <div className="rounded-xl border border-edge bg-base/40 px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-mute">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </p>
      <p
        className={cn(
          'mt-1.5 text-lg font-bold leading-tight tracking-tight tabular-nums',
          tone === 'danger' ? 'text-danger' : 'text-ink',
        )}
      >
        {value}
      </p>
      {note && <p className="mt-0.5 text-[11px] leading-snug text-mute/70">{note}</p>}
    </div>
  )
}

export function SalesSection({ report }) {
  const fmt = reportFormat(report)
  const { sales, buckets } = report
  const periodWord = report.granularity === 'daily' ? 'Day' : report.granularity === 'weekly' ? 'Week' : 'Month'

  const columns = [
    { key: 'label', label: periodWord, sortable: true },
    { key: 'revenue', label: 'Revenue', align: 'right', sortable: true, render: (row) => fmt.money(row.revenue) },
    { key: 'cost', label: 'Cost of goods sold', align: 'right', sortable: true, render: (row) => fmt.money(row.cost) },
    {
      key: 'profit',
      label: 'Gross profit',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.revenue - row.cost,
      render: (row) => (
        <span className={row.revenue - row.cost >= 0 ? 'text-success' : 'text-danger'}>
          {fmt.money(row.revenue - row.cost)}
        </span>
      ),
    },
    { key: 'orders', label: 'Transactions', align: 'right', sortable: true, render: (row) => fmt.num(row.orders) },
    {
      key: 'average',
      label: 'Average sale',
      align: 'right',
      sortable: true,
      sortValue: (row) => (row.orders ? row.revenue / row.orders : 0),
      render: (row) => fmt.money(row.orders ? row.revenue / row.orders : null),
    },
    { key: 'units', label: 'Units', align: 'right', sortable: true, render: (row) => fmt.num(row.units) },
  ]

  const rows = sales.series.map((row) => ({ ...row, id: row.key }))

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat
          icon={Banknote}
          label="Revenue"
          value={fmt.money(sales.revenue)}
          note={`${fmt.num(sales.counted)} of ${fmt.num(sales.transactions)} invoices counted`}
        />
        <MiniStat
          icon={Receipt}
          label="Transactions"
          value={fmt.num(sales.transactions)}
          note={`${fmt.num(sales.refunded)} refunded · excluded from revenue`}
        />
        <MiniStat
          icon={TrendingUp}
          label="Average Transaction"
          value={fmt.money(sales.average)}
          note={`Largest single invoice ${fmt.money(sales.largest)}`}
        />
        <MiniStat
          icon={Users}
          label="Customers Billed"
          value={fmt.num(sales.customers)}
          note={`${fmt.money(sales.collected)} collected · ${fmt.money(sales.outstanding)} still owed`}
        />
      </div>

      <SalesTrendChart report={report} />

      <div className="grid gap-4 xl:grid-cols-3">
        <ReportCard
          title="Comparison"
          subtitle={report.prior ? `${report.prior.from} to ${report.prior.to}` : 'No dated window before this one'}
        >
          {sales.prior ? (
            <>
              <FigureRow
                label="Revenue"
                value={fmt.money(sales.revenue)}
                note={`previous ${fmt.money(sales.prior.revenue)}`}
                strong
              />
              <FigureRow
                label="Transactions"
                value={fmt.num(sales.transactions)}
                note={`previous ${fmt.num(sales.prior.transactions)}`}
              />
              <FigureRow
                label="Average sale"
                value={fmt.money(sales.average)}
                note={`previous ${fmt.money(sales.prior.average)}`}
              />
              <FigureRow label="Units sold" value={fmt.num(sales.units)} note={`previous ${fmt.num(sales.prior.units)}`} />
              <div className="mt-3 flex flex-wrap gap-2 border-t border-edge pt-3">
                <span className="inline-flex items-center gap-1 text-[11px] text-mute">
                  {sales.delta.revenue > 0 ? <ArrowUpRight className="h-3.5 w-3.5 text-success" /> : <ArrowDownRight className="h-3.5 w-3.5 text-danger" />}
                  Revenue
                </span>
                <DeltaPill value={sales.delta.revenue} label="revenue" />
                <DeltaPill value={sales.delta.transactions} label="transactions" />
                <DeltaPill value={sales.delta.average} label="average sale" />
              </div>
            </>
          ) : (
            <NothingMeasured>
              The register holds no equally long dated window before {report.window.from}, so this period has no
              comparison to draw. The figures above stand on their own.
            </NothingMeasured>
          )}
        </ReportCard>

        <RankBars
          title="Revenue by Channel"
          subtitle={`${fmt.num(sales.counted)} invoices, counted on the invoice total`}
          rows={sales.byChannel.map((row) => ({ name: row.name, value: row.value, count: row.count }))}
          value={(row) => row.value}
          hint={(row) => `${row.count} sales`}
          format={(value) => fmt.whole(value)}
          empty="No sales were recorded against a channel inside this window."
        />

        <ReportCard
          title="Invoice State"
          subtitle="What the register says about each invoice it holds"
          bodyClassName="p-3 sm:p-4"
        >
          {sales.byStatus.length === 0 ? (
            <NothingMeasured>No invoices fall inside this window.</NothingMeasured>
          ) : (
            <ul className="divide-y divide-edge/70">
              {sales.byStatus.map((row) => (
                <li key={row.key} className="flex items-center justify-between gap-3 py-2 text-xs">
                  <span className="text-mute">{row.label ?? row.key}</span>
                  <span className="flex items-center gap-3 tabular-nums">
                    <span className="text-mute/70">{fmt.num(row.count)}</span>
                    <span className="font-semibold text-ink/90">{fmt.money(row.value)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <BasisNote>
            {sales.basis === 'lines'
              ? 'A product or category filter is on, so these are line values, not invoice totals.'
              : `Counted on the invoice total. ${fmt.num(sales.integrity.unreconciled)} invoice${
                  sales.integrity.unreconciled === 1 ? '' : 's'
                } state a total that does not match the sum of their lines.`}
          </BasisNote>
        </ReportCard>
      </div>

      <RecordTable
        title={`${periodWord}ly Breakdown`}
        subtitle={`${buckets.length} ${report.granularity} buckets across ${report.period.label}`}
        columns={columns}
        rows={rows}
        searchKeys={['label']}
        searchPlaceholder="Find a period…"
        pageSize={12}
        pageSizeOptions={[12, 24, 50]}
        initialSort={{ key: 'revenue', dir: 'desc' }}
        emptyMessage="No periods fell inside this window."
      />
    </div>
  )
}

/** Exported so the Overview can reuse the same tile chrome. */
export { MiniStat }
