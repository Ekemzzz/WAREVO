import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { PackageOpen } from 'lucide-react'

import { Card, EmptyState } from '@/components/common'
import { ChartLegend, axisTick, chartColors, gridStroke, tooltipStyle } from './chartTheme'
import { formatNumber } from '@/utils/format'

const isFlat = (rows) => rows.every((row) => !row.received && !row.issued)

export function StockTrendChart({
  data = [],
  granularity = 'monthly',
  rangeLabel,
  title = 'Inventory Movement',
}) {
  const received = data.reduce((total, row) => total + (row.received ?? 0), 0)
  const issued = data.reduce((total, row) => total + (row.issued ?? 0), 0)
  const net = received - issued
  const period = granularity === 'daily' ? 'by day' : 'by month'

  return (
    <Card
      title={title}
      subtitle={`Units received vs issued, ${period}${rangeLabel ? `, last ${rangeLabel}` : ''}`}
      bodyClassName="px-2 py-2"
      action={
        <ChartLegend
          items={[
            { label: 'Received', color: chartColors.primary },
            { label: 'Issued', color: chartColors.secondary },
          ]}
        />
      }
    >
      {data.length === 0 || isFlat(data) ? (
        <div className="px-3 py-3">
          <EmptyState
            icon={PackageOpen}
            title="No stock movement in this range"
            description="Receipts and issues appear here once there is activity to record."
          />
        </div>
      ) : (
        <>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="warevo-received" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={chartColors.primary} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={chartColors.primary} stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="warevo-issued" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={chartColors.secondary} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={chartColors.secondary} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={axisTick}
                  minTickGap={12}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tick={axisTick}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  cursor={{ stroke: gridStroke }}
                  formatter={(value, name) => [formatNumber(value), name]}
                />
                <Area
                  type="monotone"
                  dataKey="received"
                  name="Received"
                  stroke={chartColors.primary}
                  strokeWidth={2}
                  fill="url(#warevo-received)"
                />
                <Area
                  type="monotone"
                  dataKey="issued"
                  name="Issued"
                  stroke={chartColors.secondary}
                  strokeWidth={2}
                  fill="url(#warevo-issued)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-3 pb-1 pt-3 text-xs text-mute">
            <span>
              <span className="font-semibold text-ink">{formatNumber(received)}</span> received ·{' '}
              <span className="font-semibold text-ink">{formatNumber(issued)}</span> issued
            </span>
            <span className={net >= 0 ? 'font-semibold text-accent' : 'font-semibold text-danger'}>
              Net {net >= 0 ? '+' : '−'}
              {formatNumber(Math.abs(net))} units
            </span>
          </div>
        </>
      )}
    </Card>
  )
}
