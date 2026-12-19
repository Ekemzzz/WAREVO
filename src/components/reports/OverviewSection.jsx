import { CalendarRange, Database, Filter, Receipt, ShoppingCart } from 'lucide-react'

import { CategoryDonut } from '@/components/dashboard/CategoryDonut'
import {
  PurchaseTrendChart,
  SalesTrendChart,
} from './ReportCharts'
import { GaugeCluster } from './GaugeCluster'
import { RankBars, TreemapBlock } from './RankCharts'
import { ReportTiles } from './ReportTiles'
import { BasisNote, FigureRow, ReportCard, reportFormat } from './reportMeta'
import { formatDate, formatNumber } from '@/utils/format'


function IdentityCard({ report }) {
  const fmt = reportFormat(report)
  const { coverage, filters, period, window: span } = report

  return (
    <ReportCard title="About This Report" subtitle="What the figures cover" bodyClassName="p-3 sm:p-4">
      <div className="space-y-0.5">
        <FigureRow label="Business" value={report.business.name ?? 'Not stated'} strong />
        <FigureRow
          label="Period"
          value={period.label}
          note={`${span.from} to ${span.to}${period.days ? ` · ${formatNumber(period.days)} days` : ' · open-ended'}`}
        />
        <FigureRow
          label="Compared with"
          value={report.prior ? 'previous window' : 'nothing'}
          note={report.prior ? `${report.prior.from} to ${report.prior.to}` : 'No equally long earlier window exists in the records'}
        />
        <FigureRow
          label="Money in"
          value={report.business.currency ?? '—'}
          note={report.business.currencySource ?? 'not stated'}
        />
        <FigureRow label="Charts group by" value={report.granularity} note={`Requested ${report.granularityRequested}`} />
        <FigureRow
          label="Filters"
          value={filters.any ? `${filters.active.length} applied` : 'None'}
          note={filters.active.length ? filters.active.join(' · ') : 'The whole register for this window'}
        />
        <FigureRow
          label="Generated"
          value={formatDate(report.generatedAt)}
          note={`Locale ${report.business.locale ?? 'default'}`}
        />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        {[
          { icon: Receipt, label: 'Sales', value: coverage.salesInWindow, of: coverage.salesRows },
          { icon: ShoppingCart, label: 'Orders', value: coverage.purchasesInWindow, of: coverage.purchaseRows },
          { icon: Database, label: 'Ledger', value: coverage.movementsInWindow, of: coverage.ledgerRows },
        ].map((stat) => {
          const Icon = stat.icon
          return (
            <div key={stat.label} className="rounded-lg border border-edge bg-base/50 px-2 py-2.5">
              <Icon className="mx-auto h-3.5 w-3.5 text-teal-soft" />
              <p className="mt-1 text-sm font-bold leading-none text-ink tabular-nums">{formatNumber(stat.value)}</p>
              <p className="mt-1 text-[10px] uppercase tracking-wider text-mute">{stat.label}</p>
              <p className="text-[10px] text-mute/60">of {formatNumber(stat.of)}</p>
            </div>
          )
        })}
      </div>

      <BasisNote>
        {fmt.num(coverage.catalogRows)} products carry the stock valuation.
        {coverage.scopedOut > 0
          ? ` ${fmt.num(coverage.scopedOut)} record${coverage.scopedOut === 1 ? '' : 's'} belonging to another business were excluded before any figure was added up.`
          : ' Every record the query returned belongs to this business.'}
        {coverage.undatedPurchases > 0 &&
          ` ${fmt.num(coverage.undatedPurchases)} order${coverage.undatedPurchases === 1 ? ' carries' : 's carry'} no order date and ${coverage.undatedPurchases === 1 ? 'falls' : 'fall'} outside every range.`}
      </BasisNote>
    </ReportCard>
  )
}

/** Value share by category as a donut — `share` is already a percentage from the service. */
function valueDonut(report) {
  return report.inventory.byCategory
    .filter((row) => row.value > 0)
    .map((row) => ({
      name: row.name,
      color: row.color,
      count: row.skus,
      value: row.share ?? 0,
    }))
}

export function OverviewSection({ report, onJump }) {
  const fmt = reportFormat(report)
  const { sales, purchases } = report

  return (
    <div className="space-y-4">
      {/* [&>*]:min-w-0 lets the chart cards follow the column on a phone; without it a
          grid item's minimum width pins itself to whatever the chart first drew. */}
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <ReportCard
            title="Registers At A Glance"
            subtitle={`${report.period.label} · counted from the records, never estimated`}
            bodyClassName="p-3 sm:p-4"
          >
            <ReportTiles report={report} columns="sm:grid-cols-2 lg:grid-cols-3" />
            <BasisNote>
              Counts are transactions and products the current filters select. Money follows the
              same window, so a tile can be traced to the tab that lists it.
            </BasisNote>
          </ReportCard>
        </div>
        <IdentityCard report={report} />
      </div>

      <GaugeCluster gauges={report.gauges} />

      {/* [&>*]:min-w-0 lets the chart cards follow the column on a phone; without it a
          grid item's minimum width pins itself to whatever the chart first drew. */}
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <TreemapBlock
            nodes={report.inventory.treemap}
            currency={fmt.currency}
            locale={fmt.locale}
            title="Where The Stock Value Sits"
            note="Areas are the cost value held in each category. The same figures are listed row by row on the Inventory tab."
          />
        </div>
        <CategoryDonut
          items={valueDonut(report)}
          total={report.inventory.totals.skus}
          totalLabel="SKUs"
          title="Value Share by Category"
          subtitle="Each category's slice of the cost value held"
        />
      </div>

      {/* [&>*]:min-w-0 lets the chart cards follow the column on a phone; without it a
          grid item's minimum width pins itself to whatever the chart first drew. */}
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <SalesTrendChart report={report} />
        </div>
        <RankBars
          title="Best-Selling Products"
          subtitle={`${fmt.num(sales.units)} units left the shelf in ${report.period.label.toLowerCase()}`}
          rows={sales.topProducts.map((row) => ({ key: row.sku, name: row.name, value: row.units }))}
          hint={(row) => fmt.whole(row.value)}
          empty="Nothing sold inside this window."
        />
      </div>

      {/* [&>*]:min-w-0 lets the chart cards follow the column on a phone; without it a
          grid item's minimum width pins itself to whatever the chart first drew. */}
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <PurchaseTrendChart report={report} />
        </div>
        <RankBars
          title="Suppliers By Spend"
          subtitle={`${fmt.num(purchases.summary.suppliers)} of ${fmt.num(report.facets.suppliers.length)} named in this window`}
          rows={purchases.topSuppliers.map((row) => ({ key: row.supplier, name: row.supplier, value: row.value }))}
          format={(value) => fmt.whole(value)}
          hint={(row) => `${fmt.num(row.orders)} ${row.orders === 1 ? 'order' : 'orders'}`}
          empty="No purchase order was raised inside this window."
        />
      </div>

      <ReportCard title="Where To Go Next" subtitle="Each tab is the same data, laid out for one question" bodyClassName="p-3 sm:p-4">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {[
            ['sales', 'Sales performance', `${fmt.money(sales.revenue)} across ${fmt.num(sales.transactions)} invoices`],
            ['purchases', 'Purchase analytics', `${fmt.money(purchases.spend)} ordered over ${fmt.num(purchases.orders)} orders`],
            ['inventory', 'Inventory', `${fmt.money(report.inventory.totals.costValue)} held · ${fmt.num(report.inventory.totals.low)} low · ${fmt.num(report.inventory.totals.out)} out`],
            ['products', 'Product performance', `${fmt.num(report.products.counted)} products sold at all`],
            ['movements', 'Stock movements', `${fmt.num(report.movements.entries.length)} ledger entries in the window`],
            ['profitability', 'Profitability', `${fmt.money(report.profitability.grossProfit)} estimated gross profit`],
          ].map(([key, label, detail]) => (
            <button
              key={key}
              type="button"
              onClick={() => onJump?.(key)}
              className="rounded-lg border border-edge bg-base/50 px-3 py-2.5 text-left transition-colors hover:border-teal/50 hover:bg-teal/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
            >
              <p className="flex items-center gap-1.5 text-xs font-semibold text-ink/90">
                <CalendarRange className="h-3.5 w-3.5 text-teal-soft" aria-hidden="true" />
                {label}
              </p>
              <p className="mt-1 text-[11px] leading-snug text-mute/70">{detail}</p>
            </button>
          ))}
        </div>
        <BasisNote>
          <span className="inline-flex items-center gap-1">
            <Filter className="h-3 w-3" />
            The controls at the top of the page drive every tab at once, change the window or a
            filter and this overview moves with it.
          </span>
        </BasisNote>
      </ReportCard>
    </div>
  )
}
