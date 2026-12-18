import { motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowRightLeft,
  ArrowUpRight,
  Banknote,
  Boxes,
  CalendarClock,
  Minus,
  Package,
  PackageX,
  Receipt,
  ReceiptText,
  ShoppingCart,
  TrendingUp,
  Truck,
  Users,
  Warehouse,
} from 'lucide-react'

import { Card } from '@/components/common'
import { cn } from '@/utils/cn'

const rasterIcon = (src, { invert = false, mask = false, size = 'h-5.5 w-5.5' } = {}) =>
  function RasterIcon() {
    if (mask) {
      return (
        <span
          aria-hidden="true"
          className={cn('bg-current', size)}
          style={{
            maskImage: `url("${src}")`,
            WebkitMaskImage: `url("${src}")`,
            maskSize: 'contain',
            maskPosition: 'center',
            maskRepeat: 'no-repeat',
          }}
        />
      )
    }
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        draggable={false}
        className={cn(
          'object-contain',
          size,
          invert ? 'mix-blend-screen invert contrast-200' : 'mix-blend-multiply',
        )}
      />
    )
  }

const GrowthIcon = rasterIcon('/icons/stock-value-growth.jpg')
const LayersIcon = rasterIcon('/icons/total-skus-layers.jpg')
const CashDownIcon = rasterIcon('/icons/low-stock-cash-down.jpg')
const BoxXIcon = rasterIcon('/icons/out-of-stock-box-x.jpg', { invert: true })
const GridIcon = rasterIcon('/icons/categories-grid.jpg')
const BagPinIcon = rasterIcon('/icons/products-mapped-bag-pin.jpg')
// Only ~48% of this mark's square is ink, so it needs a wider box than the
// default to carry the same visual weight as the other rasters.
const OpenBoxIcon = rasterIcon('/icons/unfiled-box.png', { mask: true, size: 'h-7 w-7' })

// String keys keep mock data serialisable; a component may also be passed.
const iconMap = {
  package: Package,
  boxes: Boxes,
  banknote: Banknote,
  growth: GrowthIcon,
  layers: LayersIcon,
  'cash-down': CashDownIcon,
  'box-x': BoxXIcon,
  grid: GridIcon,
  'bag-pin': BagPinIcon,
  'open-box': OpenBoxIcon,
  alert: AlertTriangle,
  'package-x': PackageX,
  'arrow-left-right': ArrowLeftRight,
  'arrow-right-left': ArrowRightLeft,
  receipt: Receipt,
  'receipt-text': ReceiptText,
  'shopping-cart': ShoppingCart,
  truck: Truck,
  users: Users,
  warehouse: Warehouse,
  'calendar-clock': CalendarClock,
  'trending-up': TrendingUp,
}

const toneClasses = {
  accent: 'bg-accent text-[#04231a]',
  teal: 'bg-teal text-[#04231a]',
  warning: 'bg-warning text-[#271a03]',
  danger: 'bg-danger text-white',
}

const deltaClasses = {
  success: 'bg-success/15 text-success',
  danger: 'bg-danger/15 text-danger',
}


//   KPI card (Step 3): icon tile, delta pill and a prominent figure — understated
//  per the reference direction. Every figure is passed in already formatted; this
//  card owns no data.
 
export function StatCard({
  label,
  value,
  icon,
  tone = 'accent',
  delta,
  deltaDirection = 'up',
  deltaTone = 'success',
  caption,
  index = 0,
}) {
  // A lucide icon is a forwardRef object, not a function, so only string keys go
  // through the map; anything else is already an element type.
  const Icon = typeof icon === 'string' ? (iconMap[icon] ?? Package) : (icon ?? Package)
  const DeltaIcon =
    deltaDirection === 'up' ? ArrowUpRight : deltaDirection === 'down' ? ArrowDownRight : Minus

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: index * 0.06, ease: 'easeOut' }}
    >
      <Card className="h-full overflow-hidden">
        <div className="flex items-center justify-between">
          <span
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-lg isolate text-sm',
              toneClasses[tone],
            )}
          >
            <Icon className="h-4.5 w-4.5" />
          </span>
          {delta && (
            <span
              className={cn(
                'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                deltaClasses[deltaTone],
              )}
            >
              <DeltaIcon className="h-3 w-3" />
              {delta}
            </span>
          )}
        </div>
        <p className="mt-4 text-[26px] font-bold leading-none tracking-tight text-ink">{value}</p>
        <p className="mt-2 text-[11px] font-medium uppercase tracking-wider text-mute">{label}</p>
        {caption && <p className="mt-1 text-[11px] text-mute/70">{caption}</p>}
      </Card>
    </motion.div>
  )
}
