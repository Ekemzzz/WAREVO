import { Eye, Pencil, Trash2 } from 'lucide-react'

import { IconButton, ProductCell, StatusBadge, Tooltip } from '@/components/common'
import { parseDate } from '@/utils/date'
import { formatCurrency } from '@/utils/format'

// Lowest stock first, so a sort on Status surfaces the SKUs that need a PO.
const statusRank = { out: 0, low: 1, in: 2 }

const marginOf = (row) =>
  row.sellingPrice > 0 ? ((row.sellingPrice - row.costPrice) / row.sellingPrice) * 100 : null


//  The product table columns, built once and reused by any page that lists SKUs.
export function buildProductColumns({ onView, onEdit, onDelete }) {
  return [
    {
      key: 'name',
      label: 'Product',
      sortable: true,
      sortValue: (row) => row.name,
      render: (row) => (
        <button
          type="button"
          onClick={() => onView?.(row)}
          title={`View ${row.name}`}
          className="min-w-0 rounded-lg text-left transition-colors hover:text-teal-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
        >
          <ProductCell
            name={row.name}
            category={row.category}
            variant={row.variant}
            variants={row.variants}
            image={row.image}
          />
        </button>
      ),
    },
    {
      key: 'sku',
      label: 'SKU',
      sortable: true,
      sortValue: (row) => row.sku,
      render: (row) => <span className="font-medium text-ink/80">{row.sku}</span>,
    },
    { key: 'category', label: 'Category', sortable: true },
    {
      key: 'costPrice',
      label: 'Cost Price',
      align: 'right',
      sortable: true,
      defaultDir: 'desc',
      render: (row) => formatCurrency(row.costPrice),
    },
    {
      key: 'sellingPrice',
      label: 'Selling Price',
      align: 'right',
      sortable: true,
      defaultDir: 'desc',
      render: (row) => (
        <span className="font-medium text-ink/90">{formatCurrency(row.sellingPrice)}</span>
      ),
    },
    {
      key: 'margin',
      label: 'Margin',
      align: 'right',
      sortable: true,
      defaultDir: 'desc',
      sortValue: marginOf,
      render: (row) => {
        const margin = marginOf(row)
        if (margin == null) return <span className="text-mute">—</span>
        return (
          <span className={margin >= 50 ? 'font-medium text-accent' : 'text-mute'}>
            {margin.toFixed(0)}%
          </span>
        )
      },
    },
    {
      key: 'quantity',
      label: 'Available',
      align: 'right',
      sortable: true,
      defaultDir: 'desc',
      render: (row) => (
        <span className="inline-flex items-center justify-end gap-1.5">
          <span
            className={
              row.quantity === 0 ? 'font-semibold text-danger' : 'font-semibold text-ink'
            }
          >
            {row.quantity}
          </span>
          {row.status === 'low' && (
            <span className="text-[10px] font-semibold text-danger">low</span>
          )}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Stock Status',
      sortable: true,
      sortValue: (row) => statusRank[row.status] ?? 9,
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'modified',
      label: 'Last Modified',
      sortable: true,
      defaultDir: 'desc',
      sortValue: (row) => parseDate(row.modifiedDate)?.getTime() ?? null,
      render: (row) => (
        <div>
          <p className="text-ink/80">{row.modifiedTime}</p>
          <p className="text-xs text-mute/70">{row.modifiedDate}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="flex justify-end gap-1">
          <Tooltip label="View details">
            <IconButton aria-label="View details" onClick={() => onView?.(row)}>
              <Eye className="h-4 w-4" />
            </IconButton>
          </Tooltip>
          <Tooltip label="Edit product">
            <IconButton aria-label="Edit product" onClick={() => onEdit?.(row)}>
              <Pencil className="h-4 w-4" />
            </IconButton>
          </Tooltip>
          <Tooltip label="Delete product">
            <IconButton
              aria-label="Delete product"
              className="hover:text-danger"
              onClick={() => onDelete?.([row.id], row)}
            >
              <Trash2 className="h-4 w-4" />
            </IconButton>
          </Tooltip>
        </div>
      ),
    },
  ]
}
