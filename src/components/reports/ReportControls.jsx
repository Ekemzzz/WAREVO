import { motion } from 'framer-motion'
import { Filter, RotateCcw } from 'lucide-react'

import { Button, DateRangeFilter, Select, Tabs } from '@/components/common'
import { GRANULARITIES, REPORT_PERIODS } from '@/utils/reports'


//  The report bar: which window, how finely it is chopped, and what inside it to count.
//  Every control here writes into the same query object the page holds, and the page hands
//  that query to the service — so there is exactly one place a figure is decided and the
//  screen, the CSV and the printed page can never disagree about what was filtered.
//  The option lists come from the snapshot's facets, which are built over the whole register
//  rather than over the current selection, so applying a filter can never empty the list it
//  was picked from. The bar itself carries no print weight — the printed heading restates the
//  window and the filters in words, so the page hides this control on paper.
 

const FIELDS = [
  { key: 'sku', label: 'Product', all: 'All products' },
  { key: 'category', label: 'Category', all: 'All categories' },
  { key: 'supplier', label: 'Supplier', all: 'All suppliers' },
  { key: 'type', label: 'Transaction type', all: 'All movement types' },
]

export function ReportControls({ report, query, onChange, onReset, loading = false }) {
  const facets = report?.facets ?? {}
  const options = {
    sku: facets.products ?? [],
    category: facets.categories ?? [],
    supplier: facets.suppliers ?? [],
    type: facets.types ?? [],
  }
  const active = report?.filters?.active ?? []

  return (
    <div className="space-y-3 rounded-xl border border-edge bg-card/60 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-mute">
          <Filter className="h-3.5 w-3.5" />
          Report
        </span>
        <DateRangeFilter
          value={{ from: query.window?.from ?? '', to: query.window?.to ?? '' }}
          onChange={(window) => onChange({ window })}
          ranges={REPORT_PERIODS}
          label="the report"
          className="flex-1"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {FIELDS.map((field) => (
          <Select
            key={field.key}
            aria-label={field.label}
            value={query[field.key] ?? ''}
            onChange={(event) => onChange({ [field.key]: event.target.value })}
            disabled={!report}
            wrapperClassName="w-full sm:w-52"
            className="h-8 text-xs"
          >
            <option value="">{field.all}</option>
            {options[field.key].map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        ))}

        <div className="ml-auto flex items-center gap-2">
          <Tabs
            size="sm"
            items={GRANULARITIES}
            value={query.granularity ?? 'auto'}
            onChange={(granularity) => onChange({ granularity })}
          />
          {(query.sku || query.category || query.supplier || query.type || query.window?.from || query.window?.to) && (
            <Button variant="ghost" size="sm" onClick={onReset} data-print-actions>
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* Filters are part of the figure's definition, so they state themselves with the figures. */}
      {active.length > 0 && (
        <motion.p
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="overflow-hidden text-[11px] text-mute"
        >
          <span className="font-semibold text-teal-soft">Filtered by</span> {active.join(' · ')}
          {report?.sales?.basis === 'lines' &&
            ', money is added up from the matching order lines, so invoice-level discount and tax are not apportioned.'}
        </motion.p>
      )}
      {report && report.granularityRequested === 'auto' && (
        <p className="text-[11px] text-mute/70">
          Trends are grouped {report.granularity} because the window spans {report.period.days ?? 'the whole register'} days.
        </p>
      )}

      {!report && (
        <p className="text-[11px] text-mute/70">
          {loading
            ? 'Loading analytics, the period chips work, the facet lists arrive with the records.'
            : 'Pick a period to build the report.'}
        </p>
      )}
    </div>
  )
}
