import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  Boxes,
  Download,
  LayoutGrid,
  Printer,
  RefreshCw,
  Scale,
  ScrollText,
  ShoppingCart,
  TriangleAlert,
  TrendingUp,
  Warehouse,
  WifiOff,
} from 'lucide-react'

import { Button, Card, EmptyState, Tabs } from '@/components/common'
import PageHeader from '@/components/layout/PageHeader'
import {
  InventorySection,
  MovementSection,
  OverviewSection,
  ProductPerformance,
  ProfitabilitySection,
  PurchasesSection,
  ReportControls,
  ReportDocument,
  ReportSkeleton,
  SalesSection,
  SummaryCards,
} from '@/components/reports'
import { useReports } from '@/hooks/useReports'
import { useToast } from '@/context/ToastContext'
import { buildReportCsv } from '@/services/reportsService'
import { chipWindow } from '@/utils/date'
import { REPORT_PERIODS, reportFileName } from '@/utils/reports'
import { formatNumber } from '@/utils/format'

// Reports & Analytics.

//  One read, many views. The page holds a single query object — the window, the granularity and
//  the four facet filters — and hands it to `useReports`, which asks the service for one snapshot
//  of the registers. Every tab, tile, dial, chart, CSV row and printed page is drawn from that
//  same snapshot, so a figure cannot disagree with the tab beside it, and the exported or printed
//  copy carries the filters that produced it.
 
//  The page owns side effects only: the CSV download, the print call and the document title the
// paper header shows. It counts nothing.
 

const TABS = [
  { value: 'overview', label: 'Overview', icon: LayoutGrid },
  { value: 'sales', label: 'Sales', icon: TrendingUp },
  { value: 'purchases', label: 'Purchases', icon: ShoppingCart },
  { value: 'inventory', label: 'Inventory', icon: Warehouse },
  { value: 'products', label: 'Products', icon: Boxes },
  { value: 'movements', label: 'Movements', icon: ScrollText },
  { value: 'profitability', label: 'Profitability', icon: Scale },
]

// The report opens on the year running, which is the span the registers can actually compare. 
const DEFAULT_WINDOW = chipWindow(REPORT_PERIODS.find((item) => item.value === 'this-year'))

const DEFAULT_QUERY = {
  window: DEFAULT_WINDOW,
  granularity: 'auto',
  sku: '',
  category: '',
  supplier: '',
  type: '',
}

const SECTIONS = {
  overview: OverviewSection,
  sales: SalesSection,
  purchases: PurchasesSection,
  inventory: InventorySection,
  products: ProductPerformance,
  movements: MovementSection,
  profitability: ProfitabilitySection,
}

export default function ReportsPage() {
  const { push } = useToast()
  const [query, setQuery] = useState(DEFAULT_QUERY)
  const [tab, setTab] = useState('overview')
  const { status, data: report, error, reload } = useReports(query)

  const patch = (next) => setQuery((current) => ({ ...current, ...next }))
  const reset = () => setQuery(DEFAULT_QUERY)

  const exportCsv = () => {
    if (!report) return
    const csv = buildReportCsv(report)
    // A byte-order mark so a spreadsheet reads the file as UTF-8 rather than guessing.
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const name = reportFileName({ business: report.business.name })
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = name
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    // Released on the next tick so the navigation has the URL while it needs it.
    setTimeout(() => URL.revokeObjectURL(url), 0)
    push({
      title: 'Report exported',
      description: `${name}, ${report.period.label}, ${report.filters.any ? report.filters.active.join('; ') : 'no filters'}.`,
      tone: 'success',
    })
  }

  const printReport = () => {
    if (!report) return
    // Browsers print the document title in the page header, so the paper says which report it is.
    const previous = document.title
    document.title = `Warevo Report, ${report.business.name ?? 'Inventory'}, ${report.window.from} to ${report.window.to}`
    window.print()
    document.title = previous
  }

  const Section = SECTIONS[tab] ?? OverviewSection

  return (
    <div>
      <PageHeader
        title="Reports & Analytics"
        description="Sales, purchases, stock, products and profitability, measured from your own records for the period you choose."
      >
        <div data-print-actions className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={reload} disabled={status === 'loading'}>
            <RefreshCw className={status === 'loading' ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
            Refresh
          </Button>
          <Button variant="outline" onClick={exportCsv} disabled={status !== 'ready'}>
            <Download className="h-4 w-4" />
            Export Report
          </Button>
          <Button onClick={printReport} disabled={status !== 'ready'}>
            <Printer className="h-4 w-4" />
            Print Report
          </Button>
        </div>
      </PageHeader>

      <div data-print-actions>
        <ReportControls
          report={report}
          query={query}
          onChange={patch}
          onReset={reset}
          loading={status === 'loading'}
        />
      </div>

      {status === 'loading' && (
        <div className="mt-6">
          <ReportSkeleton />
        </div>
      )}

      {status === 'error' && (
        <div className="mt-6">
          {/* No figures, no zeros: a failed read reports that it failed. */}
          <EmptyState
            icon={WifiOff}
            title="The report could not be read"
            description={
              error?.message ??
              'The registers did not return. Nothing below has been estimated in their place.'
            }
          >
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button onClick={reload}>
                <RefreshCw className="h-4 w-4" />
                Try again
              </Button>
              <Button variant="ghost" onClick={reset}>
                Reset the period
              </Button>
            </div>
          </EmptyState>
        </div>
      )}

      {status === 'ready' && report && (
        <>
          <div className="mt-6">
            <SummaryCards report={report} />
          </div>

          {report.empty.anything && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4">
              <TriangleAlert className="h-4 w-4 shrink-0 text-warning" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">
                  No sale, purchase order or stock movement falls inside this window
                </p>
                <p className="mt-0.5 text-xs text-mute">
                  {report.business.name ?? 'This business'} holds {formatNumber(report.coverage.salesRows)} sales,{' '}
                  {formatNumber(report.coverage.purchaseRows)} purchase orders and{' '}
                  {formatNumber(report.coverage.ledgerRows)} ledger entries in all. The figures below are
                  empty because nothing is dated in this range, not because nothing happened.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={reset}>
                Show this year
              </Button>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <Tabs items={TABS} value={tab} onChange={setTab} />
            <p className="text-[11px] text-mute/70">
              {report.period.label} · {report.window.from} to {report.window.to}
              {report.filters.any && ` · ${report.filters.active.length} filter${report.filters.active.length === 1 ? '' : 's'} applied`}
            </p>
          </div>

          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
            className="mt-4"
          >
            <Section report={report} onJump={setTab} />
          </motion.div>

          {report.limits.length > 0 && (
            <Card
              title="What this report cannot answer"
              subtitle={`${report.limits.length} note${report.limits.length === 1 ? '' : 's'} about the data behind these figures`}
              bodyClassName="p-4 sm:p-5"
              className="mt-6"
            >
              <ol className="grid gap-2 text-[11px] leading-relaxed text-mute lg:grid-cols-2">
                {report.limits.map((line) => (
                  <li key={line} className="flex items-start gap-2 rounded-lg bg-base/40 px-3 py-2">
                    <span className="mt-px text-[10px] font-bold text-teal-soft">›</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-[11px] text-mute/70">
                These notes print with the report and appear at the foot of the CSV, so a figure never
                travels without them.
              </p>
            </Card>
          )}
        </>
      )}

      {/* Paper gets its own document: the whole snapshot, unpaginated, with its own masthead. */}
      {status === 'ready' && report && (
        <div data-print-report>
          <ReportDocument report={report} />
        </div>
      )}
    </div>
  )
}
