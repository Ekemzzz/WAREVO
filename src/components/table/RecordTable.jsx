import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Trash2 } from 'lucide-react'

import { Button, Card, SearchInput, Select } from '@/components/common'
import { DataTable } from '@/components/table/DataTable'
import { useDebounce } from '@/hooks/useDebounce'

// Default row matcher: case-insensitive substring across `searchKeys`. 
function matchesSearch(row, needle, keys) {
  if (!needle) return true
  return keys.some((key) => String(row[key] ?? '').toLowerCase().includes(needle))
}

// Order a fresh sort starts in; columns may ask for the big numbers first. 
function firstDir(column) {
  return column.defaultDir ?? 'asc'
}

//  Ascending comparator; blanks always land at the bottom. 
function compare(a, b) {
  if (a == null && b == null) return 0
  if (a == null) return 1
  if (b == null) return -1
  if (typeof a === 'number' || typeof b === 'number') return Number(a) - Number(b)
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })
}

export function RecordTable({
  title,
  subtitle,
  actions,
  columns,
  rows,
  getId = (row) => row.id,
  searchPlaceholder = 'Search…',
  searchKeys = [],
  filters = [],
  match,
  selectable = false,
  pageSize = 10,
  pageSizeOptions = [],
  initialSort = null,
  bulkActions,
  emptyMessage = 'No records match the current filters.',
  toolbarExtra,
}) {
  // `?q=` keeps the toolbar deep-linkable: global search lands here filtered.
  const [searchParams, setSearchParams] = useSearchParams()
  const urlQuery = searchParams.get('q') ?? ''
  const [query, setQuery] = useState(urlQuery)
  const [filterValues, setFilterValues] = useState(() =>
    filters.reduce((acc, filter) => ({ ...acc, [filter.key]: '' }), {}),
  )
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(pageSize)
  const [sort, setSort] = useState(initialSort)
  const [selected, setSelected] = useState(new Set())
  const debouncedQuery = useDebounce(query, 250)

  const filtered = useMemo(() => {
    const needle = debouncedQuery.trim().toLowerCase()
    return rows.filter((row) => {
      if (!matchesSearch(row, needle, searchKeys)) return false
      const filtersOk = filters.every((filter) => {
        const value = filterValues[filter.key]
        if (!value) return true
        return filter.match ? filter.match(row, value) : row[filter.key] === value
      })
      if (!filtersOk) return false
      return match ? match(row, { query: needle, ...filterValues }) : true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, debouncedQuery, filterValues])

  const sorted = useMemo(() => {
    if (!sort?.key) return filtered
    const column = columns.find((item) => item.key === sort.key)
    if (!column) return filtered
    const read = column.sortValue ?? ((row) => row[column.key])
    const order = sort.dir === 'asc' ? 1 : -1
    return [...filtered].sort((a, b) => compare(read(a), read(b)) * order)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, sort])

  const pageCount = Math.max(1, Math.ceil(sorted.length / size))

  // Back to page 1 whenever the result set changes.
  useEffect(() => {
    setPage(1)
  }, [debouncedQuery, filterValues, sort, size])

  // Adopt a term that arrives from outside (header search, browser back).
  useEffect(() => {
    setQuery((current) => (urlQuery === current ? current : urlQuery))
  }, [urlQuery])

  // Mirror the debounced term into the URL without stacking history entries.
  useEffect(() => {
    const next = debouncedQuery.trim()
    if (next === (searchParams.get('q') ?? '')) return
    const params = new URLSearchParams(searchParams)
    if (next) params.set('q', next)
    else params.delete('q')
    setSearchParams(params, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery])

  const visible = sorted.slice((page - 1) * size, page * size)
  const activeFilterCount = Object.values(filterValues).filter(Boolean).length

  const toggleSort = (key) =>
    setSort((current) => {
      if (current?.key !== key) return { key, dir: firstDir(columns.find((c) => c.key === key) ?? {}) }
      return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
    })

  const setFilter = (key, value) =>
    setFilterValues((current) => ({ ...current, [key]: value || '' }))

  const clearAll = () => {
    setQuery('')
    setFilterValues(filters.reduce((acc, f) => ({ ...acc, [f.key]: '' }), {}))
  }

  const firstIndex = sorted.length === 0 ? 0 : (page - 1) * size + 1
  const lastIndex = Math.min(page * size, sorted.length)

  return (
    <Card
      title={title}
      subtitle={subtitle ?? `${filtered.length} records`}
      bodyClassName="p-0"
      action={
        <div className="flex items-center gap-2">
          {selectable && selected.size > 0 ? (
            <>
              <span className="text-xs text-teal-soft">{selected.size} selected</span>
              {bulkActions ? (
                bulkActions(selected, () => setSelected(new Set()))
              ) : (
                <Button variant="danger" size="sm" onClick={() => setSelected(new Set())}>
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                Clear
              </Button>
            </>
          ) : (
            actions
          )}
        </div>
      }
    >
      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-edge px-4 py-3">
        {searchKeys.length > 0 && (
          <SearchInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onClear={() => setQuery('')}
            placeholder={searchPlaceholder}
          />
        )}

        {filters.map((filter) => (
          <Select
            key={filter.key}
            value={filterValues[filter.key]}
            onChange={(event) => setFilter(filter.key, event.target.value)}
            aria-label={filter.ariaLabel ?? filter.allLabel}
            wrapperClassName={filter.width ?? 'w-40'}
          >
            <option value="">{filter.allLabel}</option>
            {filter.options.map((option) => {
              const value = typeof option === 'string' ? option : option.value
              const label = typeof option === 'string' ? option : option.label
              return (
                <option key={value} value={value}>
                  {label}
                </option>
              )
            })}
          </Select>
        ))}

        {activeFilterCount > 0 && (
          <Button variant="ghost" size="sm" onClick={clearAll}>
            Reset
          </Button>
        )}

        {toolbarExtra}
      </div>

      <DataTable
        columns={columns}
        rows={visible}
        getId={getId}
        selectable={selectable}
        selected={selected}
        onSelectedChange={setSelected}
        sort={sort}
        onSortChange={toggleSort}
        emptyMessage={emptyMessage}
        pagination={{
          page,
          pageCount,
          onPageChange: setPage,
          size,
          sizeOptions: pageSizeOptions,
          onSizeChange: setSize,
          summary: `Showing ${firstIndex}–${lastIndex} of ${sorted.length} items`,
        }}
      />
    </Card>
  )
}
