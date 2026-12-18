import { useState } from 'react'
import { Activity, Gauge, PackageX, Trophy, Turtle } from 'lucide-react'

import { Tabs } from '@/components/common'
import { RecordTable } from '@/components/table/RecordTable'
import { RankBars } from './RankCharts'
import { BasisNote, DeltaPill, ReportCard, reportFormat } from './reportMeta'

const BOARDS = [
  { value: 'bestSelling', label: 'Best Selling', icon: Trophy },
  { value: 'topRevenue', label: 'Highest Revenue', icon: Activity },
  { value: 'fastMoving', label: 'Fast Moving', icon: Gauge },
  { value: 'slowMoving', label: 'Slow Moving', icon: Turtle },
  { value: 'lowStock', label: 'Low Stock', icon: PackageX },
]

const DEFINITION = {
  bestSelling: 'Units sold inside the window, most first. Ties break on revenue.',
  topRevenue: 'Money the invoices brought in for each product, highest first.',
  fastMoving: 'Units sold per day the window covers, a burn rate, not a total.',
  slowMoving: `Stock still on the shelf that sold nothing at all in this window. ${''}`,
  lowStock: 'On-hand quantity at or under the product\'s reorder point, emptiest first.',
}

export function ProductPerformance({ report }) {
  const fmt = reportFormat(report)
  const [board, setBoard] = useState('bestSelling')
  const { products } = report
  const rows = products[board] ?? []
  const soldBoard = board === 'bestSelling' || board === 'topRevenue' || board === 'fastMoving'

  const columns = [
    {
      key: 'sku',
      label: 'Product',
      sortable: true,
      render: (row) => (
        <span className="block min-w-[180px]">
          <span className="block font-medium text-ink/90">{row.name}</span>
          <span className="block text-[11px] text-mute/70">
            {row.sku} · {row.category}
            {!row.inCatalog && board !== 'slowMoving' && board !== 'lowStock' && ' · no longer in the catalogue'}
          </span>
        </span>
      ),
    },
    ...(soldBoard
      ? [
          { key: 'units', label: 'Units Sold', align: 'right', sortable: true, render: (row) => fmt.num(row.units) },
          {
            key: 'revenue',
            label: 'Revenue',
            align: 'right',
            sortable: true,
            render: (row) => <span className="font-semibold text-ink/90">{fmt.money(row.revenue)}</span>,
          },
          {
            key: 'profit',
            label: 'Gross Profit',
            align: 'right',
            sortable: true,
            render: (row) => (
              <span className={row.profit >= 0 ? 'text-success' : 'text-danger'}>{fmt.money(row.profit)}</span>
            ),
          },
          { key: 'margin', label: 'Margin', align: 'right', sortable: true, render: (row) => fmt.pct(row.margin) },
          {
            key: 'perDay',
            label: 'Units / Day',
            align: 'right',
            sortable: true,
            render: (row) => (row.perDay == null ? '—' : row.perDay.toFixed(2)),
          },
          { key: 'orders', label: 'On Invoices', align: 'right', sortable: true, render: (row) => fmt.num(row.orders) },
        ]
      : [
          {
            key: 'units',
            label: 'Sold in window',
            align: 'right',
            sortable: true,
            render: (row) => (row.units ? fmt.num(row.units) : <span className="text-warning">nothing</span>),
          },
        ]),
    {
      key: 'held',
      label: 'On Hand',
      align: 'right',
      sortable: true,
      render: (row) => (
        <span className={row.held <= row.reorderPoint ? 'font-semibold text-danger' : undefined}>
          {fmt.num(row.held)}
          <span className="ml-1 block text-[10px] text-mute/60">of {fmt.num(row.reorderPoint)} reorder</span>
        </span>
      ),
    },
    { key: 'heldValue', label: 'Value Held', align: 'right', sortable: true, render: (row) => fmt.money(row.heldValue) },
    {
      key: 'lastSold',
      label: 'Last Sold',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.daysSince ?? 99999,
      render: (row) => (
        <span>
          {row.lastSold ?? 'never'}
          {row.daysSince != null && (
            <span className="ml-1 block text-[10px] text-mute/60">{fmt.num(row.daysSince)} days ago</span>
          )}
        </span>
      ),
    },
  ]

  const trendColumn = {
    key: 'trend',
    label: 'vs previous',
    align: 'right',
    sortable: true,
    sortValue: (row) => row.trend ?? -999,
    render: (row) => <DeltaPill value={row.trend} label="units sold" />,
  }
  const withTrend = soldBoard && report.prior ? [...columns, trendColumn] : columns

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Tabs items={BOARDS} value={board} onChange={setBoard} className="w-full justify-start" />
        </div>
        <p className="text-[11px] leading-relaxed text-mute">
          {board === 'slowMoving'
            ? `Nothing sold in ${report.period.label} (${report.period.days ?? 'the whole register'} days) while stock remains on the shelf.`
            : DEFINITION[board]}
        </p>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <RankBars
          title="Top 5 by Units Sold"
          subtitle={`${fmt.num(products.counted)} products sold at all in ${report.period.label}`}
          rows={products.bestSelling.slice(0, 5).map((row) => ({ key: row.sku, name: row.name, value: row.units, revenue: row.revenue }))}
          hint={(row) => fmt.whole(row.revenue)}
          empty="No product sold inside this window."
        />
        <RankBars
          title="Top 5 by Revenue"
          subtitle="What each product brought in"
          rows={products.topRevenue.slice(0, 5).map((row) => ({ key: row.sku, name: row.name, value: row.revenue, units: row.units }))}
          format={(value) => fmt.whole(value)}
          hint={(row) => `${fmt.num(row.units)} units`}
          empty="No revenue was booked inside this window."
        />
        <ReportCard title="Where the Range Sits" subtitle="Spread across the counted population" bodyClassName="p-3 sm:p-4">
          <ul className="space-y-2 text-xs">
            {[
              ['Products that sold', fmt.num(products.counted)],
              ['Ranked as slow-moving', fmt.num(products.slowMoving.length)],
              ['At or under reorder point', fmt.num(products.lowStock.length)],
              ['Best single product', products.bestSelling[0]?.name ?? '—'],
            ].map(([label, value]) => (
              <li key={label} className="flex items-baseline justify-between gap-3 border-b border-edge/60 pb-2 last:border-0">
                <span className="text-mute">{label}</span>
                <span className="text-right font-semibold text-ink/90">{value}</span>
              </li>
            ))}
          </ul>
          <BasisNote>
            The population is the {fmt.num(report.inventory.totals.skus)} products the current filters select, priced at
            the cost the catalogue holds today.
          </BasisNote>
        </ReportCard>
      </div>

      <RecordTable
        title={BOARDS.find((item) => item.value === board)?.label}
        subtitle={`${fmt.num(rows.length)} products · ${report.period.label}`}
        columns={withTrend}
        rows={rows.map((row, index) => ({ ...row, id: `${row.sku}-${index}` }))}
        searchKeys={['sku', 'name', 'category']}
        searchPlaceholder="Find a product or SKU…"
        filters={[{ key: 'category', allLabel: 'All categories', options: report.facets.categories }]}
        pageSize={10}
        pageSizeOptions={[10, 25, 50]}
        emptyMessage="No product falls into this ranking inside the current filters."
      />
    </div>
  )
}
