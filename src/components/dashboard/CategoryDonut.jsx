import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { ChartPie } from 'lucide-react'

import { Card, EmptyState } from '@/components/common'
import { tooltipStyle } from './chartTheme'
import { formatNumber } from '@/utils/format'
 
export function CategoryDonut({
  items = [],
  total = 0,
  totalLabel = 'Total SKUs',
  title = 'Stock by Category',
  subtitle = 'Share of total SKUs',
}) {
  return (
    <Card title={title} subtitle={subtitle} bodyClassName="p-4">
      {items.length === 0 ? (
        <EmptyState
          icon={ChartPie}
          title="No categories yet"
          description="Assign a category to your products and the split appears here."
        />
      ) : (
        <>
          <div className="relative h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value, name) => [`${value}%`, name]}
                />
                <Pie
                  data={items}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={58}
                  outerRadius={82}
                  paddingAngle={3}
                  strokeWidth={0}
                >
                  {items.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <p className="text-xl font-bold text-ink">{formatNumber(total)}</p>
              <p className="text-[10px] uppercase tracking-wider text-mute">{totalLabel}</p>
            </div>
          </div>

          <ul className="mt-3 space-y-1.5">
            {items.map((entry) => (
              <li key={entry.name} className="flex items-center gap-2 text-xs">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: entry.color }}
                />
                <span className="flex-1 truncate text-mute">{entry.name}</span>
                <span className="text-mute/60">{formatNumber(entry.count)}</span>
                <span className="w-11 text-right font-semibold text-ink">{entry.value}%</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}
