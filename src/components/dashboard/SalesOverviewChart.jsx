import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { TrendingUp } from 'lucide-react'

import { Badge, Card, EmptyState } from '@/components/common'
import { ChartLegend, axisTick, chartColors, gridStroke, tooltipStyle } from './chartTheme'
import { formatCompactCurrency, formatCurrencyWhole, formatNumber } from '@/utils/format'

const isEmpty = (rows) => rows.length === 0 || rows.every((row) => !row.revenue && !row.orders)


//  Sales overview: revenue per bucket as bars, order count on a secondary axis.
//  Purely presentational — the series and the totals come from the caller.

export function SalesOverviewChart({ data = [], rangeLabel, granularity = 'monthly', averageValue }) {
  const revenue = data.reduce((total, point) => total + (point.revenue ?? 0), 0)
  const orders = data.reduce((total, point) => total + (point.orders ?? 0), 0)
  const units = data.reduce((total, point) => total + (point.units ?? point.issued ?? 0), 0)
  const average = averageValue ?? (orders ? revenue / orders : 0)

  return (
    <Card
      title="Sales Overview"
      subtitle={`Revenue and orders, ${granularity === 'daily' ? 'by day' : 'by month'}, last ${rangeLabel}`}
      bodyClassName="px-2 py-2"
      action={
        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-mute sm:block">
            Avg order <span className="font-semibold text-ink">{formatCurrencyWhole(average)}</span>
          </span>
          <Badge tone="accent">{formatCurrencyWhole(revenue)}</Badge>
        </div>
      }
    >
      {isEmpty(data) ? (
        <div className="px-3 py-3">
          <EmptyState
            icon={TrendingUp}
            title="No sales in this range"
            description="Widen the date range, or orders will appear here as soon as they are recorded."
          />
        </div>
      ) : (
        <>
          <div className="h-64 w-full sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
                <defs>
                  <linearGradient id="warevo-revenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={chartColors.primary} stopOpacity={0.95} />
                    <stop offset="100%" stopColor={chartColors.secondary} stopOpacity={0.55} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={axisTick}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                  minTickGap={12}
                />
                <YAxis
                  yAxisId="revenue"
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                  width={56}
                  tickFormatter={(value) => formatCompactCurrency(value)}
                />
                <YAxis
                  yAxisId="orders"
                  orientation="right"
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                  width={34}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  cursor={{ fill: 'rgba(20, 184, 166, 0.06)' }}
                  formatter={(value, name) =>
                    name === 'Revenue'
                      ? [formatCurrencyWhole(value), 'Revenue']
                      : [formatNumber(value), 'Orders']
                  }
                />
                <Bar
                  yAxisId="revenue"
                  dataKey="revenue"
                  name="Revenue"
                  fill="url(#warevo-revenue)"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={44}
                />
                <Line
                  yAxisId="orders"
                  type="monotone"
                  dataKey="orders"
                  name="Orders"
                  stroke={chartColors.tertiary}
                  strokeWidth={2}
                  dot={{ fill: chartColors.tertiary, r: 2.5 }}
                  activeDot={{ r: 4 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-3 pb-1 pt-3 text-xs text-mute">
            <span>
              <span className="font-semibold text-ink">{formatNumber(orders)}</span> orders ·{' '}
              <span className="font-semibold text-ink">{formatNumber(units)}</span> units sold
            </span>
            <ChartLegend
              items={[
                { label: 'Revenue', color: chartColors.primary },
                { label: 'Orders', color: chartColors.tertiary },
              ]}
            />
          </div>
        </>
      )}
    </Card>
  )
}
