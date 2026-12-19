import { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  CalendarRange,
  Boxes,
  PackagePlus,
  ReceiptText,
  RefreshCw,
  ShoppingCart,
  SlidersHorizontal,
  WifiOff,
} from 'lucide-react'

import { BestSellersCard } from '@/components/dashboard/BestSellersCard'
import { CategoryDonut } from '@/components/dashboard/CategoryDonut'
import { DashboardSkeleton } from '@/components/dashboard/DashboardSkeleton'
import { InventoryTable } from '@/components/dashboard/InventoryTable'
import { LowStockProducts } from '@/components/dashboard/LowStockProducts'
import { RecentActivity } from '@/components/dashboard/RecentActivity'
import { RecentlyAddedProducts } from '@/components/dashboard/RecentlyAddedProducts'
import { SalesOverviewChart } from '@/components/dashboard/SalesOverviewChart'
import { StatCard } from '@/components/dashboard/StatCard'
import { StockLevelCard } from '@/components/dashboard/StockLevelCard'
import { StockTrendChart } from '@/components/dashboard/StockTrendChart'
import { Button, EmptyState, Tabs } from '@/components/common'
import PageHeader from '@/components/layout/PageHeader'
import { currentUser } from '@/data/mockData'
import { useDashboard } from '@/hooks/useDashboard'
import { dateRanges, resolveDateRange } from '@/services/dashboardService'
import { cn } from '@/utils/cn'
import {
  formatCurrencyWhole,
  formatDate,
  formatDelta,
  formatNumber,
  formatPercent,
} from '@/utils/format'

const ratio = (part, whole) => (whole ? part / whole : 0)


//  KPI definitions for the six statistic cards. Values are read straight off the
//  snapshot returned by dashboardService, nothing here is a fixed figure, so the
//  same cards render real Supabase aggregates without any change.
 
function buildStats(snapshot) {
  const { kpis, range } = snapshot
  const salesDelta = kpis.sales.delta
  const purchaseDelta = kpis.purchases.delta

  return [
    {
      id: 'total-products',
      label: 'Total Products',
      value: formatNumber(kpis.totalProducts),
      icon: 'layers',
      tone: 'accent',
      caption: `${formatNumber(kpis.productsAdded)} added · ${formatNumber(kpis.categories)} categories`,
    },
    {
      id: 'inventory-value',
      label: 'Total Inventory Value',
      value: formatCurrencyWhole(kpis.inventoryValue),
      icon: 'growth',
      tone: 'teal',
      caption: `${formatNumber(kpis.unitsOnHand)} units at cost · ${formatCurrencyWhole(
        kpis.retailValue,
      )} retail`,
    },
    {
      id: 'low-stock',
      label: 'Low Stock Items',
      value: formatNumber(kpis.lowStock),
      icon: 'cash-down',
      tone: 'warning',
      caption: `${formatPercent(ratio(kpis.lowStock, kpis.totalProducts))} of catalog at or under ${
        kpis.reorderPoint
      }`,
    },
    {
      id: 'out-of-stock',
      label: 'Out of Stock Items',
      value: formatNumber(kpis.outOfStock),
      icon: 'box-x',
      tone: 'danger',
      caption: `${formatPercent(ratio(kpis.outOfStock, kpis.totalProducts))} of catalog unavailable`,
    },
    {
      id: 'total-sales',
      label: 'Total Sales',
      value: formatCurrencyWhole(kpis.sales.total),
      icon: 'receipt-text',
      tone: 'accent',
      delta: salesDelta == null ? null : formatDelta(salesDelta),
      deltaDirection: salesDelta == null ? 'flat' : salesDelta >= 0 ? 'up' : 'down',
      deltaTone: salesDelta != null && salesDelta < 0 ? 'danger' : 'success',
      caption: `${formatNumber(kpis.sales.orders)} orders · ${formatNumber(
        kpis.sales.units,
      )} units in last ${range.label}`,
    },
    {
      id: 'total-purchases',
      label: 'Total Purchases',
      value: formatCurrencyWhole(kpis.purchases.total),
      icon: 'shopping-cart',
      tone: 'teal',
      delta: purchaseDelta == null ? null : formatDelta(purchaseDelta),
      deltaDirection: purchaseDelta == null ? 'flat' : purchaseDelta >= 0 ? 'up' : 'down',
      deltaTone: purchaseDelta != null && purchaseDelta < 0 ? 'danger' : 'success',
      caption: `${formatNumber(kpis.purchases.orders)} purchase orders · ${formatNumber(
        kpis.purchases.landed,
      )} units landed in last ${range.label}`,
    },
  ]
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()

  // The selected range lives in the URL so a filter survives a reload or a share.
  const range = resolveDateRange(params.get('range') ?? '30').value
  const { status, data, reload } = useDashboard(range)

  const selectRange = (value) => {
    const next = new URLSearchParams(params)
    next.set('range', value)
    setParams(next, { replace: true })
  }

  const stats = useMemo(() => (data ? buildStats(data) : []), [data])
  const rangeLabel = data?.range.label

  // Hands the reorder over to buying: the PO form opens with this SKU on line one, and the
  // supplier it last came from is read off the purchase register rather than guessed.
  const requestPo = (product) => navigate(`/purchases?buy=${encodeURIComponent(product.sku)}`)

  const toolbar = (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-panel/70 p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-mute">
          <CalendarRange className="h-4 w-4 text-teal-soft" />
          Date range
        </span>
        <Tabs
          size="sm"
          value={range}
          onChange={selectRange}
          items={dateRanges.map(({ value, label }) => ({ value, label }))}
        />
      </div>
      <div className="flex items-center gap-3">
        {status === 'ready' && (
          <span className="hidden text-xs text-mute sm:block">
            Snapshot {formatDate(data.generatedAt, { timeStyle: 'short' })} ·{' '}
            {data.granularity === 'daily' ? 'daily' : 'monthly'} buckets
          </span>
        )}
        <Button variant="outline" size="sm" onClick={reload} disabled={status === 'loading'}>
          <RefreshCw className={cn('h-3.5 w-3.5', status === 'loading' && 'animate-spin')} />
          Refresh
        </Button>
      </div>
    </div>
  )

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description={`Welcome back, ${currentUser.name.split(' ')[0]}, here's how your inventory looks today.`}
      >
        <Button size="md">
          <PackagePlus className="h-4 w-4" />
          Add Product
        </Button>
        <Button variant="secondary" size="md">
          <ReceiptText className="h-4 w-4" />
          Record Sale
        </Button>
        <Button variant="secondary" size="md">
          <ShoppingCart className="h-4 w-4" />
          New Purchase
        </Button>
        <Button variant="outline" size="md">
          <SlidersHorizontal className="h-4 w-4" />
          Adjust Stock
        </Button>
      </PageHeader>

      {toolbar}

      {status === 'loading' && <DashboardSkeleton />}

      {status === 'error' && (
        <EmptyState
          icon={WifiOff}
          title="Couldn't load the dashboard"
          description="The inventory snapshot didn't come back. Check the connection and try again."
        >
          <Button onClick={reload}>
            <RefreshCw className="h-4 w-4" />
            Try again
          </Button>
        </EmptyState>
      )}

      {status === 'ready' && data.kpis.totalProducts === 0 && (
        <EmptyState
          icon={Boxes}
          title="Your catalog is empty"
          description="Add your first product to start tracking stock, sales and purchases."
        >
          <Button>
            <PackagePlus className="h-4 w-4" />
            Add Product
          </Button>
        </EmptyState>
      )}

      {status === 'ready' && data.kpis.totalProducts > 0 && (
        <>
          {/* Statistics */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {stats.map((stat, index) => (
              <StatCard key={stat.id} {...stat} index={index} />
            ))}
          </section>

          {/* Every chart card is allowed to shrink: a Recharts svg is drawn at a fixed
              pixel width, and a grid item whose minimum width equals that drawing would
              otherwise pin the row at whatever width the chart first measured — which on
              a phone means the desktop figure, forever. */}
          {/* Sales overview + category distribution */}
          <section className="mt-6 grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <SalesOverviewChart
                data={data.salesSeries}
                granularity={data.granularity}
                rangeLabel={rangeLabel}
              />
            </div>
            <CategoryDonut
              items={data.categories}
              total={data.kpis.totalProducts}
              title="Category Distribution"
              subtitle="Share of SKUs per category"
            />
          </section>

          {/* Inventory movement + top movers */}
          <section className="mt-6 grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <StockTrendChart
                data={data.movementSeries}
                granularity={data.granularity}
                rangeLabel={rangeLabel}
              />
            </div>
            <BestSellersCard items={data.bestSellers} rangeLabel={rangeLabel} />
          </section>

          {/* Stock health + reorder queue */}
          <section className="mt-6 grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <StockLevelCard
                tiers={data.stockTiers}
                total={data.kpis.totalProducts}
                caption={`Products graded against a reorder point of ${data.kpis.reorderPoint}`}
              />
            </div>
            <LowStockProducts
              items={data.lowStock}
              threshold={data.kpis.reorderPoint}
              onRequestPo={requestPo}
            />
          </section>

          {/* New catalog lines + activity feed */}
          <section className="mt-6 grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <RecentlyAddedProducts items={data.recentlyAdded} rangeLabel={rangeLabel} />
            </div>
            <RecentActivity items={data.activity} rangeLabel={rangeLabel} />
          </section>

          {/* Inventory table */}
          <section className="mt-6">
            <InventoryTable items={data.catalog} />
          </section>
        </>
      )}
    </div>
  )
}
