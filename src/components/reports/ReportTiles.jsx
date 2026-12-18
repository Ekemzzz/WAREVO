import { motion } from 'framer-motion'

import { cn } from '@/utils/cn'
import { NOT_MEASURED } from '@/utils/reports'
import { reportFormat } from './reportMeta'


//  The metric tiles — the reference dashboard's left-hand column, widened to whatever the
//  snapshot measured.

//  These are deliberately plainer than the four headline cards above them: counts and money the
//  report can state, each with the one line that says what sits inside the number. The service
//  hands over `{ kind, value }` rather than a formatted string so the currency and locale stay
//  the page's business, and a figure the registers never produced prints the words, not a zero.
 

function Tile({ tile, fmt, index }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, delay: index * 0.035, ease: 'easeOut' }}
      className="rounded-xl border border-edge bg-base/40 px-3.5 py-3"
    >
      <p className="text-[10px] font-semibold uppercase tracking-wider text-mute">{tile.label}</p>
      <p className="mt-1 text-lg font-bold leading-tight tracking-tight text-ink tabular-nums">
        {tile.value == null
          ? NOT_MEASURED
          : tile.kind === 'money'
            ? fmt.whole(tile.value)
            : fmt.num(tile.value)}
      </p>
      {tile.sub && <p className="mt-0.5 text-[11px] leading-snug text-mute/70">{tile.sub}</p>}
    </motion.div>
  )
}

export function ReportTiles({ report, tiles, columns = 'sm:grid-cols-2', className }) {
  const fmt = reportFormat(report)
  const list = tiles ?? report.tiles ?? []
  if (list.length === 0) return null

  return (
    <div className={cn('grid grid-cols-2 gap-3', columns, className)}>
      {list.map((tile, index) => (
        <Tile key={tile.id} tile={tile} fmt={fmt} index={index} />
      ))}
    </div>
  )
}
