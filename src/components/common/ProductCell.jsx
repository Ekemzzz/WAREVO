import { Thumb } from './Avatar'
import { cn } from '@/utils/cn'

//  Teal "N variants" pill used wherever a product is listed. 
export function VariantTag({ count, className }) {
  if (!count) return null
  return (
    <span
      className={cn(
        'shrink-0 rounded-full bg-teal/15 px-1.5 py-0.5 text-[10px] font-medium text-teal-soft',
        className,
      )}
    >
      {count} variants
    </span>
  )
}


//  Canonical product cell: light thumbnail + name + variant/secondary line.
//   Used by the dashboard table, Products, Movements and Reports.
 
export function ProductCell({
  name,
  category,
  sku,
  variant,
  variants,
  image,
  size = 'md',
  showSku = false,
  className,
}) {
  return (
    <div className={cn('flex min-w-0 items-center gap-3', className)}>
      <Thumb name={name} category={category} src={image} size={size} />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-ink">{name}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-mute/70">
          <VariantTag count={variants} />
          {showSku && sku && <span className="font-medium text-ink/60">{sku}</span>}
          {variant && <span className="truncate">{variant}</span>}
          {!variant && !showSku && category && <span className="truncate">{category}</span>}
        </div>
      </div>
    </div>
  )
}
