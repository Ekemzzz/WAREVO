import { useState } from 'react'
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { PackageOpen } from 'lucide-react'

import { EmptyState } from '@/components/common'
import { ChartLegend, axisTick, chartColors, gridStroke, tooltipStyle } from '@/components/dashboard/chartTheme'
import { BasisNote, ReportCard, reportFormat } from './reportMeta'
import { formatCompactCurrency, formatNumber } from '@/utils/format'


//  The report's Recharts blocks.
//  Each one takes a series the service already counted and adds nothing to it — no smoothed
//  averages, no filled-in gaps, no axis that quietly starts at a number the data never reached.
//  Where a chart can be read two ways, the switch sits on the card and changes which measured
//  column is drawn, never how much of it there is.
 

const flat = (rows, keys) => rows.every((row) => keys.every((key) => !row[key]))
const fmtUnits = (value) => formatNumber(value)

function ChartFrame({ empty, emptyTitle, emptyBody, children, height = 'h-64' }) {
  if (empty) {
    return (
      <EmptyState icon={PackageOpen} title={emptyTitle} description={emptyBody} />
    )
  }
  return <div className={`${height} w-full`}>{children}</div>
}

/** Currency on the money axis, plain numbers everywhere else. */
const moneyTick = (fmt) => (value) => formatCompactCurrency(value, fmt.currency, fmt.locale)

// ---- Sales trend --------------------------------------------------------

const SALES_MEASURES = [
  { value: 'revenue', label: 'Revenue', kind: 'money' },
  { value: 'orders', label: 'Transactions', kind: 'count' },
  { value: 'units', label: 'Units sold', kind: 'count' },
  { value: 'average', label: 'Average sale', kind: 'money' },
]

/**
 * Revenue over the window, with cost of goods sold drawn underneath it so a period that sold
 * a lot at no margin cannot read as a good period. Switching the measure re-reads a column the
 * snapshot already holds; it never recomputes anything.
 */
export function SalesTrendChart({ report }) {
  const fmt = reportFormat(report)
  const [measure, setMeasure] = useState('revenue')
  const rows = report.sales.series.map((row) => ({
    ...row,
    average: row.orders ? Number((row.revenue / row.orders).toFixed(2)) : 0,
  }))
  const active = SALES_MEASURES.find((item) => item.value === measure) ?? SALES_MEASURES[0]
  const period = report.granularity === 'daily' ? 'day' : report.granularity === 'weekly' ? 'week' : 'month'

  return (
    <ReportCard
      title="Sales Performance"
      subtitle={`${active.label} by ${period} · ${report.period.label}`}
      action={
        <div className="flex flex-wrap items-center gap-1" data-print-actions>
          {SALES_MEASURES.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={item.value === measure}
              onClick={() => setMeasure(item.value)}
              className={
                item.value === measure
                  ? 'rounded-full border border-teal/60 bg-teal/10 px-2.5 py-1 text-[11px] font-medium text-teal-soft'
                  : 'rounded-full border border-edge px-2.5 py-1 text-[11px] text-mute transition-colors hover:text-ink'
              }
            >
              {item.label}
            </button>
          ))}
        </div>
      }
      bodyClassName="p-2 sm:p-3"
    >
      <ChartFrame
        empty={flat(rows, ['revenue'])}
        emptyTitle="No sales in this period"
        emptyBody="Invoices dated inside the window appear here once they are recorded."
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 10, right: 12, left: -6, bottom: 0 }}>
            <defs>
              <linearGradient id="warevo-report-revenue" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={chartColors.primary} stopOpacity={0.32} />
                <stop offset="95%" stopColor={chartColors.primary} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} minTickGap={14} />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={62}
              tick={axisTick}
              tickFormatter={active.kind === 'money' ? moneyTick(fmt) : undefined}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ stroke: gridStroke }}
              formatter={(value, name) => [
                name === 'Cost of goods' || name === 'Revenue' || name === 'Average sale'
                  ? fmt.money(value)
                  : fmt.num(value),
                name,
              ]}
              labelStyle={{ color: '#f1f5f9' }}
            />
            <Area
              type="monotone"
              dataKey="revenue"
              name="Revenue"
              stroke={chartColors.primary}
              strokeWidth={2}
              fill="url(#warevo-report-revenue)"
            />
            {measure === 'revenue' && (
              <Line
                type="monotone"
                dataKey="cost"
                name="Cost of goods"
                stroke={chartColors.warn}
                strokeWidth={2}
                dot={false}
              />
            )}
            {measure !== 'revenue' && (
              <Bar
                dataKey={active.value}
                name={active.label}
                fill={chartColors.secondary}
                radius={[4, 4, 0, 0]}
                maxBarSize={42}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </ChartFrame>

      <div className="flex flex-wrap items-center justify-between gap-3 px-2 pt-2 text-xs text-mute">
        <ChartLegend
          items={[
            { label: 'Revenue', color: chartColors.primary },
            { label: 'Cost of goods sold', color: chartColors.warn },
          ]}
        />
        <span>
          {fmt.num(report.sales.counted)} invoices · average {fmt.money(report.sales.average)}
        </span>
      </div>
      <BasisNote>
        Refunds are excluded from revenue and counted separately, so a returned sale never
        inflates a bar.
      </BasisNote>
    </ReportCard>
  )
}

// ---- Purchase trend -----------------------------------------------------

/**
 * Spend by bucket, with the order count on its own axis. Two different units on one chart is
 * only honest with two scales and a legend that names them, which is what this draws.
 */
export function PurchaseTrendChart({ report }) {
  const fmt = reportFormat(report)
  const rows = report.purchases.series
  const period = report.granularity === 'daily' ? 'day' : report.granularity === 'weekly' ? 'week' : 'month'

  return (
    <ReportCard
      title="Purchase Expenditure"
      subtitle={`Order value by ${period} · ${report.period.label}`}
      action={
        <ChartLegend
          items={[
            { label: 'Spend', color: chartColors.tertiary },
            { label: 'Orders', color: chartColors.info },
          ]}
        />
      }
      bodyClassName="p-2 sm:p-3"
    >
      <ChartFrame
        empty={flat(rows, ['spend'])}
        emptyTitle="No purchase orders in this period"
        emptyBody="Orders dated inside the window appear here once they are raised."
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 10, right: 8, left: -6, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} minTickGap={14} />
            <YAxis
              yAxisId="money"
              tickLine={false}
              axisLine={false}
              width={62}
              tick={axisTick}
              tickFormatter={moneyTick(fmt)}
            />
            <YAxis
              yAxisId="count"
              orientation="right"
              tickLine={false}
              axisLine={false}
              width={34}
              tick={axisTick}
              allowDecimals={false}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ stroke: gridStroke }}
              formatter={(value, name) => [name === 'Spend' ? fmt.money(value) : fmt.num(value), name]}
              labelStyle={{ color: '#f1f5f9' }}
            />
            <Bar
              yAxisId="money"
              dataKey="spend"
              name="Spend"
              fill={chartColors.tertiary}
              radius={[4, 4, 0, 0]}
              maxBarSize={42}
            />
            <Line
              yAxisId="count"
              type="monotone"
              dataKey="orders"
              name="Orders"
              stroke={chartColors.info}
              strokeWidth={2}
              dot={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartFrame>
      <BasisNote>
        Order value on the day the order was raised. This is what was bought, not what was sold,
        cost of goods sold is a separate figure and appears under Profitability.
      </BasisNote>
    </ReportCard>
  )
}

// ---- Category charts ----------------------------------------------------

/** Vertical bars, longest name first — the reference's category value block. */
export function CategoryValueChart({ rows = [], currency, locale, title = 'Inventory Value by Category' }) {
  const fmt = reportFormat({ business: { currency, locale } })
  const data = rows.map((row) => ({ name: row.name, value: row.value, color: row.color }))

  return (
    <ReportCard
      title={title}
      subtitle={`Cost value held on the shelf · ${fmt.num(rows.length)} categories`}
      bodyClassName="p-2 sm:p-3"
    >
      <ChartFrame
        height="h-72"
        empty={flat(data, ['value'])}
        emptyTitle="Nothing to value"
        emptyBody="Categories appear once products with a cost on file are held in them."
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
            <XAxis
              type="number"
              tickLine={false}
              axisLine={false}
              tick={axisTick}
              tickFormatter={moneyTick(fmt)}
            />
            <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} tick={axisTick} width={110} />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ fill: 'rgba(255,255,255,0.04)' }}
              formatter={(value, name) => [fmt.money(value), name === 'value' ? 'Cost value' : name]}
              labelStyle={{ color: '#f1f5f9' }}
            />
            <Bar dataKey="value" name="Cost value" radius={[0, 6, 6, 0]} maxBarSize={26}>
              {data.map((row) => (
                <Cell key={row.name} fill={row.color} />
              ))}
            </Bar>
          </ComposedChart>
        </ResponsiveContainer>
      </ChartFrame>
    </ReportCard>
  )
}

/**
 * Units held against how exposed the category is — bars on the left axis, a rate on the
 * right. The rate is (low stock + out of stock) SKUs over SKUs in the category.
 */
export function AvailabilityChart({ rows = [] }) {
  const data = rows.map((row) => ({
    name: row.name,
    units: row.units,
    exposure: row.skus ? Number((((row.low + row.out) / row.skus) * 100).toFixed(1)) : 0,
    skus: row.skus,
  }))

  return (
    <ReportCard
      title="Stock Cover and Availability Risk"
      subtitle="Units held against the share of SKUs that are low or out"
      action={
        <ChartLegend
          items={[
            { label: 'Units held', color: chartColors.secondary },
            { label: 'At-risk SKUs %', color: chartColors.danger },
          ]}
        />
      }
      bodyClassName="p-2 sm:p-3"
    >
      <ChartFrame
        height="h-72"
        empty={flat(data, ['units'])}
        emptyTitle="No stock on the shelves"
        emptyBody="Categories appear once products are held in them."
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 10, right: 8, left: -6, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axisTick} interval={0} angle={-14} dy={10} textAnchor="end" height={54} />
            <YAxis tickLine={false} axisLine={false} width={52} tick={axisTick} />
            <YAxis
              yAxisId="risk"
              orientation="right"
              tickLine={false}
              axisLine={false}
              width={38}
              tick={axisTick}
              tickFormatter={(value) => `${value}%`}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ stroke: gridStroke }}
              formatter={(value, name) => [name === 'At-risk SKUs %' ? `${value}%` : fmtUnits(value), name]}
              labelStyle={{ color: '#f1f5f9' }}
            />
            <Bar dataKey="units" name="Units held" fill={chartColors.secondary} radius={[4, 4, 0, 0]} maxBarSize={40} />
            <Line
              yAxisId="risk"
              type="monotone"
              dataKey="exposure"
              name="At-risk SKUs %"
              stroke={chartColors.danger}
              strokeWidth={2}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartFrame>
    </ReportCard>
  )
}

// ---- Movement trend -----------------------------------------------------

/** Units moving in against units moving out, the ledger's own two directions. */
export function MovementTrendChart({ report }) {
  const rows = report.movements.series
  const period = report.granularity === 'daily' ? 'day' : report.granularity === 'weekly' ? 'week' : 'month'

  return (
    <ReportCard
      title="Stock Movement Over Time"
      subtitle={`Units in against units out, by ${period}`}
      action={
        <ChartLegend
          items={[
            { label: 'In', color: chartColors.primary },
            { label: 'Out', color: chartColors.warn },
          ]}
        />
      }
      bodyClassName="p-2 sm:p-3"
    >
      <ChartFrame
        empty={flat(rows, ['received', 'issued'])}
        emptyTitle="No stock moved in this period"
        emptyBody="Receipts, issues, adjustments, damage, returns and transfers appear here once they are posted."
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 10, right: 8, left: -8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} minTickGap={14} />
            <YAxis tickLine={false} axisLine={false} width={52} tick={axisTick} allowDecimals={false} />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ stroke: gridStroke }}
              formatter={(value, name) => [fmtUnits(value), name]}
              labelStyle={{ color: '#f1f5f9' }}
            />
            <Bar dataKey="received" name="Units in" fill={chartColors.primary} radius={[4, 4, 0, 0]} maxBarSize={34} />
            <Bar dataKey="issued" name="Units out" fill={chartColors.warn} radius={[4, 4, 0, 0]} maxBarSize={34} />
            <Line
              type="monotone"
              dataKey="entries"
              name="Ledger entries"
              stroke={chartColors.info}
              strokeWidth={2}
              dot={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartFrame>
      <BasisNote>
        Only what was posted to the ledger is counted here. {report.movements.systemRows} of{' '}
        {report.movements.entries.length} entries were written by the system rather than a person.
      </BasisNote>
    </ReportCard>
  )
}

// ---- Profit trend -------------------------------------------------------

/** Revenue against cost of goods sold per bucket, so margin can be seen moving. */
export function ProfitTrendChart({ report }) {
  const fmt = reportFormat(report)
  const rows = report.sales.series
  const period = report.granularity === 'daily' ? 'day' : report.granularity === 'weekly' ? 'week' : 'month'

  return (
    <ReportCard
      title="Revenue Against Cost of Goods Sold"
      subtitle={`By ${period} · the gap between the two is gross profit`}
      action={
        <ChartLegend
          items={[
            { label: 'Revenue', color: chartColors.primary },
            { label: 'Cost of goods sold', color: chartColors.danger },
          ]}
        />
      }
      bodyClassName="p-2 sm:p-3"
    >
      <ChartFrame
        empty={flat(rows, ['revenue'])}
        emptyTitle="Nothing sold in this period"
        emptyBody="Gross profit needs invoices to price. Record a sale and the series fills in."
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 10, right: 8, left: -6, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} minTickGap={14} />
            <YAxis tickLine={false} axisLine={false} width={62} tick={axisTick} tickFormatter={moneyTick(fmt)} />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ stroke: gridStroke }}
              formatter={(value, name) => [fmt.money(value), name]}
              labelStyle={{ color: '#f1f5f9' }}
            />
            <Bar dataKey="revenue" name="Revenue" fill={chartColors.primary} radius={[4, 4, 0, 0]} maxBarSize={34} />
            <Bar dataKey="cost" name="Cost of goods sold" fill={chartColors.danger} radius={[4, 4, 0, 0]} maxBarSize={34} />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartFrame>
    </ReportCard>
  )
}
