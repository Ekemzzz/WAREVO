import { Archive, Eye, MoreVertical, PackageX, Pencil, RotateCcw, Trash2 } from 'lucide-react'

import { Badge, Card, Dropdown, DropdownItem } from '@/components/common'
import { formatCurrency, formatNumber } from '@/utils/format'


export function CategoryCard({
  category,
  onViewProducts,
  onEdit,
  onToggleArchive,
  onDelete,
}) {
  const archived = category.status === 'archived'

  return (
    <Card bodyClassName="p-5" className="overflow-hidden">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl text-[11px] font-bold"
            style={{ backgroundColor: `${category.color}1f`, color: category.color }}
          >
            {category.image ? (
              <img
                src={category.image}
                alt=""
                aria-hidden="true"
                draggable={false}
                className="h-full w-full object-cover"
              />
            ) : (
              category.code
            )}
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-ink">{category.name}</h3>
            <p className="mt-0.5 text-xs text-mute">
              {formatNumber(category.productCount)} products ·{' '}
              {category.subCategories.length} sub-categories
            </p>
          </div>
        </div>

        <Dropdown
          trigger={({ toggle }) => (
            <button
              onClick={toggle}
              aria-label={`Actions for ${category.name}`}
              className="rounded-lg p-1.5 text-mute transition-colors hover:bg-white/5 hover:text-ink"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
          )}
          panelClassName="w-52 p-1.5"
        >
          {({ close }) => (
            <>
              <DropdownItem
                icon={Eye}
                label="View products"
                description={`${category.productCount} in this category`}
                onClick={() => {
                  onViewProducts?.(category)
                  close()
                }}
              />
              <DropdownItem
                icon={Pencil}
                label="Edit category"
                onClick={() => {
                  onEdit?.(category)
                  close()
                }}
              />
              <DropdownItem
                icon={archived ? RotateCcw : Archive}
                label={archived ? 'Restore category' : 'Archive category'}
                onClick={() => {
                  onToggleArchive?.(category)
                  close()
                }}
              />
              <DropdownItem
                icon={Trash2}
                label="Delete category"
                danger
                onClick={() => {
                  onDelete?.(category)
                  close()
                }}
              />
            </>
          )}
        </Dropdown>
      </div>

      {category.description && (
        <p className="mt-3 line-clamp-2 text-xs leading-5 text-mute/80">{category.description}</p>
      )}

      <div className="mt-4 flex flex-wrap gap-1.5">
        {category.subCategories.slice(0, 4).map((sub) => (
          <Badge key={sub} tone="neutral">
            {sub}
          </Badge>
        ))}
        {category.subCategories.length > 4 && (
          <Badge tone="teal">+{category.subCategories.length - 4}</Badge>
        )}
        {category.subCategories.length === 0 && (
          <span className="text-xs text-mute/60">No sub-categories yet</span>
        )}
      </div>

      <div className="mt-4 flex items-end justify-between gap-3 border-t border-edge pt-4">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-mute/70">Stock value</p>
          <p className="text-sm font-semibold text-ink">{formatCurrency(category.stockValue)}</p>
          {(category.low > 0 || category.out > 0) && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {category.low > 0 && (
                <Badge tone="warning">{formatNumber(category.low)} low</Badge>
              )}
              {category.out > 0 && (
                <Badge tone="danger">
                  <PackageX className="h-3 w-3" />
                  {formatNumber(category.out)} out
                </Badge>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <Badge tone={archived ? 'neutral' : 'success'}>
            {archived ? 'Archived' : 'Active'}
          </Badge>
          <button
            type="button"
            onClick={() => onViewProducts?.(category)}
            aria-label={`View products in ${category.name}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-edge px-2.5 py-1 text-xs font-medium text-mute transition-colors hover:border-teal/50 hover:bg-white/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
          >
            <Eye className="h-3.5 w-3.5" />
            {category.productCount > 0 ? 'View products' : 'No products'}
          </button>
        </div>
      </div>
    </Card>
  )
}
