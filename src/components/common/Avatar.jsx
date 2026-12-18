import { thumbColors } from '@/data/mockData'
import { cn } from '@/utils/cn'

function toInitials(name = '') {
  return name
    .split(' ')
    .filter((word) => /^[A-Za-z0-9]/.test(word))
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

const avatarSizes = {
  sm: 'h-7 w-7 text-[10px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-11 w-11 text-sm',
}

const avatarTones = {
  accent: 'bg-accent/15 text-accent-soft',
  teal: 'bg-teal/15 text-teal-soft',
  sky: 'bg-sky-500/15 text-sky-400',
  violet: 'bg-violet-500/15 text-violet-400',
  amber: 'bg-warning/15 text-warning',
  rose: 'bg-danger/15 text-danger',
  neutral: 'bg-white/5 text-mute',
}

// Initials avatar for people (team members, staff, customers). 
export function Avatar({ name, initials, size = 'md', tone = 'teal', className }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-bold',
        avatarSizes[size],
        avatarTones[tone],
        className,
      )}
      aria-hidden={name ? undefined : true}
    >
      {initials ?? toInitials(name)}
    </span>
  )
}

const thumbSizes = {
  sm: 'h-8 w-8 rounded-lg text-[10px]',
  md: 'h-10 w-10 rounded-xl text-[11px]',
  lg: 'h-12 w-12 rounded-xl text-xs',
  xl: 'h-20 w-20 rounded-2xl text-lg',
}


//  Light product tile with category-tinted initials (reference image 3).
//  Shared by the inventory table, best sellers list and every product column.
//  Pass `src` (uploaded file or image URL) to show the real product image;
//  the initials tile stays as the fallback while a SKU has no image.
 
export function Thumb({ name, category, src, size = 'md', className }) {
  if (src) {
    return (
      <img
        src={src}
        alt={name ? `${name} product image` : 'Product image'}
        className={cn(
          'shrink-0 bg-[#e9eff2] object-cover',
          thumbSizes[size],
          className,
        )}
      />
    )
  }

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center bg-[#e9eff2] font-bold',
        thumbSizes[size],
        className,
      )}
      style={{ color: thumbColors[category] ?? '#0f766e' }}
    >
      {toInitials(name)}
    </span>
  )
}
