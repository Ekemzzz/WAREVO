import { motion } from 'framer-motion'

import { ReportCard } from './reportMeta'
import { chartColors } from '@/components/dashboard/chartTheme'
import { cn } from '@/utils/cn'
import { NOT_MEASURED } from '@/utils/reports'

const CX = 60
const CY = 58
const R = 44
const BANDS = [chartColors.danger, chartColors.warn, chartColors.primary]

const pointAt = (degrees, radius = R) => {
  const rad = (degrees * Math.PI) / 180
  return [CX + radius * Math.cos(rad), CY - radius * Math.sin(rad)]
}

/** Half-circle sweep, left to right, in the direction SVG considers positive. */
const arc = (from, to, radius = R) => {
  const [x1, y1] = pointAt(from, radius)
  const [x2, y2] = pointAt(to, radius)
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
}

export function Gauge({ label, value, unit = '%', ratio: fill, tone = 'neutral', measured = true, hint, invert = false }) {
  const share = Math.max(0, Math.min(100, fill ?? 0)) / 100
  const angle = 180 - share * 180
  const [nx, ny] = pointAt(angle, R - 9)
  const band = tone === 'success' ? chartColors.primary : tone === 'warning' ? chartColors.warn : tone === 'danger' ? chartColors.danger : '#64748b'

  return (
    <div className="flex flex-col items-center rounded-xl border border-edge bg-base/40 px-3 py-4">
      <svg viewBox="0 0 120 74" className="w-full max-w-[168px]" role="img" aria-label={`${label}: ${measured ? `${value}${unit}` : NOT_MEASURED}`}>
        {[0, 1, 2].map((index) => {
          const from = 180 - index * 60
          const to = from - 60
          const color = invert ? BANDS[2 - index] : BANDS[index]
          return (
            <path
              key={index}
              d={arc(from, to)}
              stroke={color}
              strokeOpacity={measured ? 0.5 : 0.16}
              strokeWidth={9}
              strokeLinecap="butt"
              fill="none"
            />
          )
        })}
        {measured && (
          <>
            <motion.line
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.35 }}
              x1={CX}
              y1={CY}
              x2={nx}
              y2={ny}
              stroke={band}
              strokeWidth={2.5}
              strokeLinecap="round"
            />
            <circle cx={CX} cy={CY} r={3.4} fill={band} />
          </>
        )}
      </svg>

      <p
        className={cn(
          'mt-1 text-xl font-bold leading-none tracking-tight tabular-nums',
          measured ? 'text-ink' : 'text-mute/70',
        )}
      >
        {measured ? `${value}${unit}` : NOT_MEASURED}
      </p>
      <p className="mt-1.5 text-center text-[11px] font-medium uppercase tracking-wider text-mute">{label}</p>
      {hint && <p className="mt-1 text-center text-[10px] leading-snug text-mute/60">{hint}</p>}
    </div>
  )
}

/** Two-up on a phone, four across on a wide screen — the reference's gauge block. */
export function GaugeCluster({ gauges = [] }) {
  if (gauges.length === 0) return null
  const measured = gauges.filter((gauge) => gauge.measured).length

  return (
    <ReportCard
      title="Operating Rates"
      subtitle={`${measured} of ${gauges.length} measurable from the records in this window`}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {gauges.map((gauge, index) => (
          <motion.div
            key={gauge.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: index * 0.04, ease: 'easeOut' }}
          >
            <Gauge {...gauge} />
          </motion.div>
        ))}
      </div>
    </ReportCard>
  )
}
