import { forwardRef } from 'react'
import { Search, X } from 'lucide-react'

import { cn } from '@/utils/cn'


//  Search field used in every list toolbar. Pairs with `useDebounce` upstream.
 
export const SearchInput = forwardRef(function SearchInput(
  { value, onChange, onClear, placeholder = 'Search…', className, ...props },
  ref,
) {
  return (
    <div className={cn('relative min-w-[180px] flex-1 sm:max-w-xs', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" />
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className="h-9 w-full rounded-lg border border-edge bg-base pl-9 pr-9 text-sm text-ink transition-colors placeholder:text-mute/60 focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20 [&::-webkit-search-cancel-button]:hidden"
        {...props}
      />
      {value && onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-mute transition-colors hover:bg-white/5 hover:text-ink"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
})
