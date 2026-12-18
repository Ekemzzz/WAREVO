import { motion } from 'framer-motion'
import { Grid3X3 } from 'lucide-react'

import { EmptyState } from '@/components/common'
import { BasisNote, ReportCard, reportFormat } from './reportMeta'
import { cn } from '@/utils/cn'
import { formatNumber } from '@/utils/format'


//  The two ranking shapes the reference page is built from: a horizontal bar list with the
//  figure written inside the bar, and a squarified treemap of value by category.

//  Both are drawn in HTML rather than by a chart library on purpose. A bar whose label has to
//  wrap, sit inside a narrow track, and still be readable when the column is 280px wide is a
//  layout problem, not a data problem — and the treemap needs real text flow for the same
//  reason. The rectangles come from `utils/reports.treemap`, which is pure maths the CSV and
//  the screen can both trust.
 

/** One row of the ranked list: name, proportional bar, the figure inside it. */
export function RankBars({ title, subtitle, rows = [], value = (row) => row.value, hint = () => '', format = formatNumber, empty = 'Nothing to rank in this period.', limit }) {
  const shown = limit ? rows.slice(0, limit) : rows
  const top = Math.max(...shown.map(value), 0)

  return (
    <ReportCard
      title={title}
      subtitle={subtitle ?? `${formatNumber(shown.length)} listed · largest first`}
      bodyClassName="p-3 sm:p-4"
    >
      {shown.length === 0 || top <= 0 ? (
        <EmptyState icon={Grid3X3} title="Nothing to rank" description={empty} />
      ) : (
        <ul className="space-y-2.5">
          {shown.map((row, index) => {
            const amount = value(row)
            const width = top > 0 ? Math.max(2, (amount / top) * 100) : 0
            return (
              <li key={row.key ?? row.name ?? row.sku ?? index}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-xs font-medium text-ink/90">{row.name}</span>
                  <span className="shrink-0 text-[11px] text-mute/70">{hint(row)}</span>
                </div>
                <div className="mt-1 h-6 w-full overflow-hidden rounded-md bg-white/[0.04]">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${width}%` }}
                    transition={{ duration: 0.45, delay: index * 0.03, ease: 'easeOut' }}
                    className={cn(
                      'flex h-full min-w-[3px] items-center justify-end rounded-md px-2',
                      row.color ? '' : 'bg-teal/70',
                    )}
                    style={row.color ? { backgroundColor: `${row.color}cc` } : undefined}
                  >
                    <span className="truncate text-[11px] font-semibold text-[#04231a]">
                      {format(amount)}
                    </span>
                  </motion.div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </ReportCard>
  )
}

/**
 * Value by category as area. A cell only prints its label when the rectangle is wide and tall
 * enough to hold it, so the picture never hides a number behind another number.
 */
export function TreemapBlock({ nodes = [], title = 'Inventory Value by Category', subtitle, currency, locale, note }) {
  const fmt = reportFormat({ business: { currency, locale } })
  const total = nodes.reduce((sum, node) => sum + (node.value || 0), 0)

  return (
    <ReportCard
      title={title}
      subtitle={subtitle ?? `${formatNumber(nodes.length)} categories · ${fmt.money(total)} at cost`}
      bodyClassName="p-3 sm:p-4"
    >
      {nodes.length === 0 || total <= 0 ? (
        <EmptyState
          icon={Grid3X3}
          title="No stock value to lay out"
          description="Categories appear once products carrying a cost are held in them."
        />
      ) : (
        <>
          <div className="relative h-64 w-full overflow-hidden rounded-lg border border-edge bg-base/40">
            {nodes.map((node) => (
              <motion.div
                key={node.name}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.35 }}
                title={`${node.name} · ${fmt.money(node.value)} · ${node.share}% of value · ${formatNumber(node.units)} units`}
                className="group overflow-hidden border border-[#0d1b24]/60"
                style={{
                  position: 'absolute',
                  left: `${node.xp}%`,
                  top: `${node.yp}%`,
                  width: `${node.wp}%`,
                  height: `${node.hp}%`,
                  backgroundColor: node.color,
                }}
              >
                <div className="flex h-full w-full flex-col justify-between p-2 text-[#04231a]">
                  {node.wp > 14 && (
                    <p className="truncate text-[11px] font-semibold leading-tight">{node.name}</p>
                  )}
                  {node.hp > 18 && node.wp > 18 && (
                    <p className="text-[11px] font-bold leading-none tabular-nums">
                      {fmt.whole(node.value)}
                      <span className="ml-1 font-medium opacity-70">{node.share}%</span>
                    </p>
                  )}
                </div>
              </motion.div>
            ))}
          </div>

          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-mute">
            {nodes.map((node) => (
              <li key={node.name} className="flex items-center gap-1.5">
                <span data-print-dot className="h-2 w-2 rounded-full" style={{ backgroundColor: node.color }} />
                {node.name}
                <span className="text-mute/60">{node.share}%</span>
              </li>
            ))}
          </ul>
          {note && <BasisNote>{note}</BasisNote>}
        </>
      )}
    </ReportCard>
  )
}
