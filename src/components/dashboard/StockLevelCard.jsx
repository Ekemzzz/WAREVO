import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { Layers } from 'lucide-react'

import { Card, EmptyState } from '@/components/common'
import { tooltipStyle } from './chartTheme'
import { formatNumber } from '@/utils/format'


//  Stock level overview (Step 3): tier donut with center total on the left,
//  progress bars per stock tier on the right. `tiers` and `total` are derived.
 
export function StockLevelCard({ tiers = [], total = 0, caption }) {
  return (
    <Card
      title="Stock Level"
      subtitle={caption ?? 'Products grouped by stock health'}
      bodyClassName="p-5"
    >
      {tiers.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No products to grade"
          description="Stock health appears once products are in the catalog."
        />
      ) : (
        <div className="grid items-center gap-6 md:grid-cols-[210px_1fr]">
          <div className="relative mx-auto h-44 w-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value, name) => [`${formatNumber(value)} products`, name]}
                />
                <Pie
                  data={tiers}
                  dataKey="count"
                  nameKey="label"
                  innerRadius={62}
                  outerRadius={84}
                  paddingAngle={3}
                  cornerRadius={6}
                  strokeWidth={0}
                  startAngle={90}
                  endAngle={-270}
                >
                  {tiers.map((tier) => (
                    <Cell key={tier.key} fill={tier.color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <p className="text-2xl font-bold tracking-tight text-ink">{formatNumber(total)}</p>
              <p className="text-[10px] uppercase tracking-wider text-mute">Total Products</p>
            </div>
          </div>

          <ul className="space-y-4">
            {tiers.map((tier) => (
              <li key={tier.key}>
                <p className="text-[11px] font-medium uppercase tracking-wider text-mute">
                  {tier.label}
                </p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/5">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${tier.barPct}%`, backgroundColor: tier.color }}
                  />
                </div>
                <p className="mt-1 text-sm font-semibold text-ink">
                  {formatNumber(tier.count)}{' '}
                  <span className="font-normal text-mute">products</span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}
