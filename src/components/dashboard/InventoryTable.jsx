import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Search, SlidersHorizontal, Trash2 } from 'lucide-react'

import {
  Button,
  Card,
  ConfirmDialog,
  IconButton,
  Select,
  StatusBadge,
  Thumb,
  Tooltip,
} from '@/components/common'
import { DataTable } from '@/components/table/DataTable'
import { formatCurrency } from '@/utils/format'

const PAGE_SIZE = 8

const statusOptions = [
  { value: 'all', label: 'All Statuses' },
  { value: 'in', label: 'In Stock' },
  { value: 'low', label: 'Low Stock' },
  { value: 'out', label: 'Out of Stock' },
]

// The dashboard's inventory data table, search, category/status filters,
// row selection with bulk delete confirmation, and pagination.
// The catalog is passed in as `items`; filters are built from it.
 
export function InventoryTable({ items = [] }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All Categories')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(new Set())
  const [confirmOpen, setConfirmOpen] = useState(false)

  const categoryOptions = useMemo(
    () => ['All Categories', ...new Set(items.map((product) => product.category))],
    [items],
  )

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return items.filter((product) => {
      const matchesQuery =
        !needle ||
        product.name.toLowerCase().includes(needle) ||
        product.sku.toLowerCase().includes(needle)
      const matchesCategory = category === 'All Categories' || product.category === category
      const matchesStatus = status === 'all' || product.status === status
      return matchesQuery && matchesCategory && matchesStatus
    })
  }, [items, query, category, status])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))

  // Reset to first page whenever the result set changes.
  useEffect(() => {
    setPage(1)
  }, [query, category, status])

  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  const columns = [
    {
      key: 'sku',
      label: 'SKU',
      render: (row) => <span className="font-medium text-ink/80">{row.sku}</span>,
    },
    {
      key: 'image',
      label: 'Image',
      render: (row) => <Thumb name={row.name} category={row.category} />,
    },
    {
      key: 'name',
      label: 'Product',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-ink">{row.name}</p>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-mute/70">
            {row.variants > 0 && (
              <span className="shrink-0 rounded-full bg-teal/15 px-1.5 py-0.5 text-[10px] font-medium text-teal-soft">
                {row.variants} variants
              </span>
            )}
            <span className="truncate">{row.variant}</span>
          </div>
        </div>
      ),
    },
    { key: 'category', label: 'Category' },
    {
      key: 'quantity',
      label: 'Qty',
      align: 'right',
      render: (row) => (
        <span className="inline-flex items-center justify-end gap-1.5">
          <span
            className={row.quantity === 0 ? 'font-semibold text-danger' : 'font-semibold text-ink'}
          >
            {row.quantity}
          </span>
          {row.status === 'low' && (
            <span className="text-[10px] font-semibold text-danger">low</span>
          )}
        </span>
      ),
    },
    { key: 'warehouse', label: 'Warehouse' },
    {
      key: 'costPrice',
      label: 'Cost',
      align: 'right',
      render: (row) => formatCurrency(row.costPrice),
    },
    {
      key: 'sellingPrice',
      label: 'Price',
      align: 'right',
      render: (row) => (
        <span className="font-medium text-ink/90">{formatCurrency(row.sellingPrice)}</span>
      ),
    },
    {
      key: 'modified',
      label: 'Last Modified',
      render: (row) => (
        <div>
          <p className="text-ink/80">{row.modifiedTime}</p>
          <p className="text-xs text-mute/70">{row.modifiedDate}</p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      label: '',
      align: 'right',
      render: () => (
        <div className="flex justify-end gap-1">
          <Tooltip label="Edit product">
            <IconButton aria-label="Edit product">
              <Pencil className="h-4 w-4" />
            </IconButton>
          </Tooltip>
          <Tooltip label="Delete product">
            <IconButton aria-label="Delete product" className="hover:text-danger">
              <Trash2 className="h-4 w-4" />
            </IconButton>
          </Tooltip>
        </div>
      ),
    },
  ]

  return (
    <Card
      title="Inventory"
      subtitle={`${filtered.length} products`}
      bodyClassName="p-0"
      action={
        <div className="flex items-center gap-2">
          {selected.size > 0 ? (
            <>
              <span className="text-xs text-teal-soft">{selected.size} selected</span>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirmOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </Button>
            </>
          ) : (
            <>
              <IconButton aria-label="Filters" className="hidden sm:flex">
                <SlidersHorizontal className="h-4 w-4" />
              </IconButton>
              <Link
                to="/products"
                className="inline-flex h-8 items-center justify-center gap-2 rounded-lg border border-edge bg-card px-3 text-xs text-ink transition-colors hover:border-teal/50 hover:bg-white/5"
              >
                View All
              </Link>
            </>
          )}
        </div>
      }
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-edge px-4 py-3">
        <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name or SKU…"
            className="h-9 w-full rounded-lg border border-edge bg-base pl-9 pr-3 text-sm text-ink placeholder:text-mute/60 transition-colors focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20"
          />
        </div>
        <Select
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          aria-label="Filter by category"
          wrapperClassName="w-40"
        >
          {categoryOptions.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
        <Select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          aria-label="Filter by stock status"
          wrapperClassName="w-36"
        >
          {statusOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        selectable
        selected={selected}
        onSelectedChange={setSelected}
        pagination={{
          page,
          pageCount,
          onPageChange: setPage,
          summary: `Showing ${filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–${Math.min(
            page * PAGE_SIZE,
            filtered.length,
          )} of ${filtered.length} items`,
        }}
      />

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Delete selected products?"
        message={`${selected.size} item(s) will be removed from the catalog. This demo action does not change data yet, real deletion arrives with the Supabase step.`}
        confirmLabel="Delete"
        onConfirm={() => setSelected(new Set())}
      />
    </Card>
  )
}
