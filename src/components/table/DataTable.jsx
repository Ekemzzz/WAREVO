import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown } from 'lucide-react'

import { Checkbox, IconButton, Select } from '@/components/common'
import { cn } from '@/utils/cn'


//  Presentational data table for the dark theme.

//  columns: [{ key, label, align?, className?, cellClassName?, render?, sortable? }]
//  Owns nothing but rendering — filters/pagination state lives in the caller;
//  pass `pagination={{ page, pageCount, onPageChange, summary }}` for the footer
//  and `sort={{ key, dir }}` + `onSortChange` to make `sortable` headers clickable.
 
export function DataTable({
  columns,
  rows,
  getId = (row) => row.id,
  selectable = false,
  selected,
  onSelectedChange,
  pagination,
  sort,
  onSortChange,
  emptyMessage = 'No records match the current filters.',
}) {
  const selectedSet = selected ?? new Set()
  const allChecked = rows.length > 0 && rows.every((row) => selectedSet.has(getId(row)))

  const toggleAll = () => {
    if (!onSelectedChange) return
    const next = new Set(selectedSet)
    rows.forEach((row) => (allChecked ? next.delete(getId(row)) : next.add(getId(row))))
    onSelectedChange(next)
  }

  const toggleRow = (id) => {
    if (!onSelectedChange) return
    const next = new Set(selectedSet)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onSelectedChange(next)
  }

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-edge text-[11px] uppercase tracking-wider text-mute">
              {selectable && (
                <th className="w-10 px-3 py-3">
                  <Checkbox checked={allChecked} onChange={toggleAll} aria-label="Select all rows" />
                </th>
              )}
              {columns.map((column) => {
                const active = sort?.key === column.key
                const canSort = column.sortable && onSortChange
                return (
                  <th
                    key={column.key}
                    aria-sort={
                      active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined
                    }
                    className={cn(
                      'px-4 py-3 font-semibold',
                      column.align === 'right' && 'text-right',
                      column.align === 'center' && 'text-center',
                      column.className,
                    )}
                  >
                    {canSort ? (
                      <button
                        type="button"
                        onClick={() => onSortChange(column.key)}
                        title={`Sort by ${column.label}`}
                        className={cn(
                          'group inline-flex items-center gap-1 transition-colors hover:text-ink',
                          active && 'text-teal-soft',
                          column.align === 'right' && 'w-full justify-end',
                        )}
                      >
                        {column.label}
                        {active ? (
                          sort.dir === 'asc' ? (
                            <ArrowUp className="h-3 w-3" />
                          ) : (
                            <ArrowDown className="h-3 w-3" />
                          )
                        ) : (
                          <ChevronsUpDown className="h-3 w-3 opacity-30 transition-opacity group-hover:opacity-70" />
                        )}
                      </button>
                    ) : (
                      column.label
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>

          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (selectable ? 1 : 0)}
                  className="px-4 py-12 text-center text-sm text-mute"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const id = getId(row)
                const isSelected = selectedSet.has(id)
                return (
                  <tr
                    key={id}
                    className={cn(
                      'border-b border-edge/60 transition-colors last:border-b-0 hover:bg-white/[0.03]',
                      isSelected && 'bg-accent/[0.05]',
                    )}
                  >
                    {selectable && (
                      <td className="px-3 py-3">
                        <Checkbox
                          checked={isSelected}
                          onChange={() => toggleRow(id)}
                          aria-label={`Select row ${id}`}
                        />
                      </td>
                    )}
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={cn(
                          'px-4 py-3 align-middle text-mute',
                          column.align === 'right' && 'text-right',
                          column.align === 'center' && 'text-center',
                          column.cellClassName,
                        )}
                      >
                        {column.render ? column.render(row) : row[column.key]}
                      </td>
                    ))}
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {pagination && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-edge px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xs text-mute">{pagination.summary}</p>
            {pagination.sizeOptions?.length > 1 && (
              <Select
                value={String(pagination.size)}
                onChange={(event) => pagination.onSizeChange(Number(event.target.value))}
                aria-label="Rows per page"
                wrapperClassName="w-32"
                className="h-8 text-xs"
              >
                {pagination.sizeOptions.map((option) => (
                  <option key={option} value={option}>
                    {option} per page
                  </option>
                ))}
              </Select>
            )}
          </div>
          {/* Wraps so a register with many pages cannot push the footer wider than a phone. */}
          <div className="flex flex-wrap items-center gap-1">
            <IconButton
              onClick={() => pagination.onPageChange(pagination.page - 1)}
              disabled={pagination.page <= 1}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </IconButton>
            {Array.from({ length: pagination.pageCount }, (_, index) => index + 1).map((page) => (
              <button
                key={page}
                onClick={() => pagination.onPageChange(page)}
                className={cn(
                  'h-8 min-w-8 rounded-lg px-2 text-xs font-medium transition-colors',
                  page === pagination.page
                    ? 'bg-teal/15 text-teal-soft'
                    : 'text-mute hover:bg-white/5 hover:text-ink',
                )}
              >
                {page}
              </button>
            ))}
            <IconButton
              onClick={() => pagination.onPageChange(pagination.page + 1)}
              disabled={pagination.page >= pagination.pageCount}
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </IconButton>
          </div>
        </div>
      )}
    </div>
  )
}
