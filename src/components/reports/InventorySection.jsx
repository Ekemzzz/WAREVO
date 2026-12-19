import { AlertTriangle, Boxes, PackageX, Warehouse } from 'lucide-react'

import { CategoryDonut } from '@/components/dashboard/CategoryDonut'
import { RecordTable } from '@/components/table/RecordTable'
import { AvailabilityChart, CategoryValueChart } from './ReportCharts'
import { TreemapBlock } from './RankCharts'
import { MiniStat } from './SalesSection'
import { BasisNote, NothingMeasured, ReportCard, reportFormat } from './reportMeta'
import { ratio } from '@/utils/reports'


export function InventorySection({ report }) {
  const fmt = reportFormat(report)
  const { inventory } = report
  const { totals } = inventory

  const donut = (rows, pick) => {
    const total = rows.reduce((sum, row) => sum + (pick(row) || 0), 0)
    return rows
      .filter((row) => (pick(row) || 0) > 0)
      .map((row) => ({
        name: row.name,
        color: row.color,
        count: pick(row),
        value: total > 0 ? Number(((pick(row) / total) * 100).toFixed(1)) : 0,
      }))
  }

  const categoryColumns = [
    {
      key: 'name',
      label: 'Category',
      sortable: true,
      render: (row) => (
        <span className="flex items-center gap-2">
          <span data-print-dot className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
          <span className="font-medium text-ink/90">{row.name}</span>
        </span>
      ),
    },
    { key: 'skus', label: 'SKUs', align: 'right', sortable: true, render: (row) => fmt.num(row.skus) },
    { key: 'units', label: 'Units', align: 'right', sortable: true, render: (row) => fmt.num(row.units) },
    { key: 'value', label: 'At cost', align: 'right', sortable: true, render: (row) => fmt.money(row.value) },
    { key: 'retail', label: 'At retail', align: 'right', sortable: true, render: (row) => fmt.money(row.retail) },
    {
      key: 'markup',
      label: 'Markup',
      align: 'right',
      sortable: true,
      sortValue: (row) => ratio(row.retail - row.value, row.value),
      render: (row) => fmt.pct(ratio(row.retail - row.value, row.value)),
    },
    {
      key: 'low',
      label: 'Low',
      align: 'right',
      sortable: true,
      render: (row) => (row.low ? <span className="text-warning">{fmt.num(row.low)}</span> : fmt.num(0)),
    },
    {
      key: 'out',
      label: 'Out',
      align: 'right',
      sortable: true,
      render: (row) => (row.out ? <span className="text-danger">{fmt.num(row.out)}</span> : fmt.num(0)),
    },
    { key: 'share', label: 'Share of value', align: 'right', sortable: true, render: (row) => fmt.pct(row.share) },
  ]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat
          icon={Warehouse}
          label="Inventory Valuation"
          value={fmt.money(totals.costValue)}
          note={`${fmt.money(totals.retailValue)} if sold at list`}
        />
        <MiniStat
          icon={Boxes}
          label="Products Tracked"
          value={fmt.num(totals.skus)}
          note={`${fmt.num(totals.units)} units across ${fmt.num(totals.categories)} categories`}
        />
        <MiniStat
          icon={AlertTriangle}
          label="Low Stock"
          value={fmt.num(totals.low)}
          note={`At or under a reorder point · ${fmt.money(totals.lowValue)} held`}
        />
        <MiniStat
          icon={PackageX}
          label="Out of Stock"
          value={fmt.num(totals.out)}
          note={`${fmt.num(totals.gap)} units short of reorder points (${fmt.money(totals.gapValue)})`}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <TreemapBlock
            nodes={inventory.treemap}
            currency={fmt.currency}
            locale={fmt.locale}
            note={`Areas are the cost value held in each category, so a category full of cheap units can rank below one with few expensive lines. ${
              totals.threshold
            } units is the reorder cut-off for products that never set their own.`}
          />
        </div>
        <CategoryDonut
          items={donut(
            inventory.tiers.map((tier) => ({ ...tier, name: tier.label })),
            (row) => row.count,
          )}
          total={totals.skus}
          totalLabel="SKUs"
          title="Stock Availability"
          subtitle="Products grouped by how much is on the shelf"
        />
      </div>

      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-2">
        <CategoryValueChart
          rows={inventory.byCategory}
          currency={fmt.currency}
          locale={fmt.locale}
        />
        <AvailabilityChart rows={inventory.byCategory} />
      </div>

      <RecordTable
        title="Inventory Distribution by Category"
        subtitle={`${fmt.num(inventory.byCategory.length)} categories holding ${fmt.num(totals.units)} units`}
        columns={categoryColumns}
        rows={inventory.byCategory.map((row) => ({ ...row, id: row.name }))}
        searchKeys={['name']}
        searchPlaceholder="Find a category…"
        pageSize={10}
        initialSort={{ key: 'value', dir: 'desc' }}
        emptyMessage="No products match the current filters."
      />

      {inventory.tiers.some((tier) => tier.count > 0) && (
        <ReportCard title="Shelf Depth" subtitle="How the catalogue is distributed by unit count" bodyClassName="p-3 sm:p-4">
          <ul className="space-y-3">
            {inventory.tiers.map((tier) => (
              <li key={tier.key}>
                <div className="flex items-baseline justify-between gap-3 text-xs">
                  <span className="flex items-center gap-2">
                    <span data-print-dot className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: tier.color }} />
                    <span className="text-ink/90">{tier.label}</span>
                  </span>
                  <span className="tabular-nums text-mute">
                    {fmt.num(tier.count)} SKUs · {fmt.num(tier.units)} units · {fmt.money(tier.value)}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.05]">
                  <div
                    className="h-full rounded-full transition-[width] duration-500"
                    style={{ width: `${tier.share ?? 0}%`, backgroundColor: tier.color }}
                  />
                </div>
              </li>
            ))}
          </ul>
          {totals.skus === 0 && <NothingMeasured>Nothing is on the shelves to band.</NothingMeasured>}
          <BasisNote>
            Bands are counted over the products the filters select. A product at zero units is
            out of stock whether or not anyone has ordered against it.
          </BasisNote>
        </ReportCard>
      )}
    </div>
  )
}
