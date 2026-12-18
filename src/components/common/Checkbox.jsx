import { cn } from '@/utils/cn'

// Accent-colored checkbox used in tables and forms. 
export function Checkbox({ className, ...props }) {
  return (
    <input
      type="checkbox"
      style={{ accentColor: '#10b981' }}
      className={cn(
        'h-4 w-4 cursor-pointer rounded border-edge bg-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40',
        className,
      )}
      {...props}
    />
  )
}
