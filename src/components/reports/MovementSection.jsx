import { motion } from 'framer-motion'
import { Activity, ArrowDownLeft, ArrowUpRight, ScrollText, Users } from 'lucide-react'

import { RecordTable } from '@/components/table/RecordTable'
import {
  BalanceShift,
  MovementQuantity,
  MovementTypeBadge,
  movementDate,
  movementIcon,
  movementLocationLabel,
  movementMeta,
  movementTime,
} from '@/components/movements'
import { MiniStat } from './SalesSection'
import { MovementTrendChart } from './ReportCharts'
import { BasisNote, NothingMeasured, ReportCard, reportFormat } from './reportMeta'
import { MOVEMENT_TYPE_LIST } from '@/utils/movements'
import { cn } from '@/utils/cn'
import { formatDate } from '@/utils/format'


// What each ledger type means in the business's own words, alongside its posted figures. 
const SENSE = {
  in: 'Goods booked into stock, mostly from purchase receipts.',
  out: 'Units handed over the counter or withdrawn from the shelf.',
  adjust: 'Cycle counts and corrections, a count can move either way.',
  damage: 'Written off. The units leave and their cost leaves with them.',
  return: 'Stock coming back in, from a customer or a delivery.',
  transfer: 'Units changing location. Handled in full, net effect nil.',
}

function TypeTile({ spec, stats, fmt, index }) {
  const Icon = movementIcon(spec.value)
  const meta = movementMeta[spec.value]
  const posted = stats.count > 0
  const neutral = stats.delta === 0 && posted

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, delay: index * 0.035, ease: 'easeOut' }}
      className="rounded-xl border border-edge bg-base/40 p-3.5"
    >
      <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-mute">
        <span className={cn('flex h-6 w-6 items-center justify-center rounded-md', meta?.pill)}>
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        {spec.label}
      </p>

      <p className="mt-2 flex items-baseline gap-1.5">
        <span className={cn('text-xl font-bold leading-none tracking-tight tabular-nums', posted ? 'text-ink' : 'text-mute/60')}>
          {fmt.num(stats.units)}
        </span>
        <span className="text-[11px] text-mute">units handled</span>
      </p>

      <p className="mt-1.5 flex items-baseline justify-between gap-2 text-[11px]">
        <span className="text-mute">{fmt.num(stats.count)} {stats.count === 1 ? 'entry' : 'entries'}</span>
        <span
          className={cn(
            'font-semibold tabular-nums',
            !posted || neutral ? 'text-mute' : stats.delta > 0 ? 'text-success' : 'text-danger',
          )}
          title="Net effect on the on-hand balance"
        >
          {posted ? `${stats.delta > 0 ? '+' : ''}${fmt.num(stats.delta)} net` : 'nothing posted'}
        </span>
      </p>

      <p className="mt-1.5 text-[10px] leading-snug text-mute/60">{SENSE[spec.value]}</p>
    </motion.div>
  )
}

export function MovementSection({ report }) {
  const fmt = reportFormat(report)
  const { movements, movementsPrior } = report
  const rows = movements.entries
  const net = movements.unitsIn - movements.unitsOut

  // The filter lists are built from the window's own rows, so a type nobody posted this
  // period never offers an empty choice.
  const typeOptions = MOVEMENT_TYPE_LIST.filter((spec) => (movements.byType[spec.value]?.count ?? 0) > 0).map(
    (spec) => ({ value: spec.value, label: `${spec.label} (${movements.byType[spec.value].count})` }),
  )
  const productOptions = [...new Map(rows.map((row) => [row.sku, row])).values()]
    .map((row) => ({ value: row.sku, label: `${row.sku}, ${row.product}` }))
    .sort((a, b) => a.label.localeCompare(b.label))
  const personOptions = movements.users.map((name) => ({ value: name, label: name }))

  const reversals = rows.filter((row) => row.reverses).length
  const transfers = movements.byType.transfer ?? { count: 0, units: 0, delta: 0 }

  const columns = [
    {
      key: 'ref',
      label: 'Reference',
      sortable: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-ink/85">{row.ref ?? '—'}</p>
          <p className="text-xs text-mute/70">
            {row.system ? 'System entry' : row.reverses ? `Reverses ${row.reverses}` : 'Manual entry'}
          </p>
        </div>
      ),
    },
    { key: 'type', label: 'Type', sortable: true, render: (row) => <MovementTypeBadge type={row.type} /> },
    {
      key: 'product',
      label: 'Product',
      sortable: true,
      render: (row) => (
        <div className="min-w-[150px]">
          <p className="text-ink/85">{row.product}</p>
          <p className="text-xs text-mute/70">{row.sku}</p>
        </div>
      ),
    },
    {
      key: 'quantity',
      label: 'Qty',
      align: 'right',
      sortable: true,
      defaultDir: 'desc',
      render: (row) => <MovementQuantity row={row} />,
    },
    {
      key: 'balance',
      label: 'Balance',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.newQuantity,
      render: (row) => <BalanceShift row={row} />,
    },
    {
      key: 'location',
      label: 'Location',
      sortable: true,
      sortValue: (row) => movementLocationLabel(row),
      render: (row) => <span className="text-ink/80">{movementLocationLabel(row)}</span>,
    },
    { key: 'user', label: 'Responsible', sortable: true, render: (row) => <span className="text-ink/85">{row.user || '—'}</span> },
    {
      key: 'reason',
      label: 'Reason',
      render: (row) => <span className="line-clamp-2 max-w-[220px] text-xs text-mute/80">{row.reason || '—'}</span>,
    },
    {
      key: 'at',
      label: 'Posted',
      align: 'right',
      sortable: true,
      defaultDir: 'desc',
      sortValue: (row) => (row.at ? new Date(row.at).getTime() : null),
      render: (row) => (
        <div>
          <p className="text-ink/80">{movementDate(row)}</p>
          <p className="text-xs text-mute/70">{movementTime(row)}</p>
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat
          icon={ScrollText}
          label="Ledger Entries"
          value={fmt.num(rows.length)}
          note={`${fmt.num(movements.skus)} SKUs touched · ${fmt.num(movements.users.length)} people`}
        />
        <MiniStat
          icon={ArrowDownLeft}
          label="Stock Received"
          value={fmt.num(movements.unitsIn)}
          note="Units added across every upward entry"
        />
        <MiniStat
          icon={ArrowUpRight}
          label="Stock Issued"
          value={fmt.num(movements.unitsOut)}
          note="Units removed across every downward entry"
        />
        <MiniStat
          icon={Activity}
          label="Net Stock Effect"
          value={`${net > 0 ? '+' : ''}${fmt.num(net)}`}
          note={transfers.units > 0 ? `Excludes ${fmt.num(transfers.units)} units moved between locations` : 'Transfers carry no net effect'}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {MOVEMENT_TYPE_LIST.map((spec, index) => (
          <TypeTile
            key={spec.value}
            spec={spec}
            stats={movements.byType[spec.value] ?? { count: 0, units: 0, delta: 0 }}
            fmt={fmt}
            index={index}
          />
        ))}
      </div>

      <MovementTrendChart report={report} />

      <div className="grid gap-4 xl:grid-cols-3">
        <ReportCard title="Against the Previous Window" subtitle={`${report.prior ? `${report.prior.from} to ${report.prior.to}` : 'No earlier window to compare'}`}>
          {report.prior ? (
            <ul className="space-y-2 text-xs">
              {[
                ['Ledger entries', fmt.num(movementsPrior.entries), fmt.num(rows.length)],
                ['Units in', fmt.num(movementsPrior.unitsIn), fmt.num(movements.unitsIn)],
                ['Units out', fmt.num(movementsPrior.unitsOut), fmt.num(movements.unitsOut)],
              ].map(([label, before, after]) => (
                <li key={label} className="flex items-baseline justify-between gap-3 border-b border-edge/60 pb-2 last:border-0">
                  <span className="text-mute">{label}</span>
                  <span className="tabular-nums">
                    <span className="text-mute/70">{before}</span>
                    <span className="mx-1.5 text-mute/40">→</span>
                    <span className="font-semibold text-ink/90">{after}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <NothingMeasured>
              Nothing is dated before {report.window.from}, so this window has no equal span to sit against.
            </NothingMeasured>
          )}
          <BasisNote>
            The comparison window is the same length as this one, ending the day before it
            {report.period.custom ? ', a range you typed, so the ledger simply has no earlier entries' : ''}.
          </BasisNote>
        </ReportCard>

        <ReportCard title="Who Moved Stock" subtitle={`${fmt.num(movements.users.length)} named on ${fmt.num(rows.length)} entries`} bodyClassName="p-3 sm:p-4">
          {movements.users.length === 0 ? (
            <NothingMeasured>No entry in this window names a person.</NothingMeasured>
          ) : (
            <ul className="space-y-2 text-xs">
              {movements.users.map((name) => {
                const mine = rows.filter((row) => row.user === name)
                const units = mine.reduce((sum, row) => sum + Math.abs(row.delta), 0)
                return (
                  <li key={name} className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-teal/10 text-teal-soft">
                      <Users className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-ink/90">{name}</span>
                    <span className="shrink-0 tabular-nums text-mute">
                      {fmt.num(mine.length)} {mine.length === 1 ? 'entry' : 'entries'} · {fmt.num(units)} units
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
          <BasisNote>
            {fmt.num(movements.systemRows)} {movements.systemRows === 1 ? 'entry was' : 'entries were'} written by the
            system rather than a person{reversals > 0 ? `, and ${fmt.num(reversals)} correct${reversals === 1 ? 's a' : 'ed a'} earlier entry` : ''}.
          </BasisNote>
        </ReportCard>

        <ReportCard title="Reading the Ledger" subtitle="Why these figures and the stock on hand agree" bodyClassName="p-3 sm:p-4">
          <ul className="space-y-2 text-[11px] leading-relaxed text-mute">
            <li>
              The ledger is append-only: a wrong entry is cancelled by the opposite one, never
              edited. Both rows stay visible, so a reversal counts twice here and once in the net.
            </li>
            <li>
              Units handled and net effect are different figures on purpose.{' '}
              {fmt.num(transfers.count)} transfer{transfers.count === 1 ? '' : 's'} moved{' '}
              {fmt.num(transfers.units)} units and changed the balance by {fmt.num(transfers.delta)}.
            </li>
            <li>
              This table covers {formatDate(report.window.from, { dateStyle: 'medium' })} to{' '}
              {formatDate(report.window.to, { dateStyle: 'medium' })}, the date range set at the top of
              the page is what filters it, alongside the product and category filters.
            </li>
          </ul>
        </ReportCard>
      </div>

      <RecordTable
        title="Historical Stock Movement Records"
        subtitle={`${fmt.num(rows.length)} entries · ${report.period.label}`}
        columns={columns}
        rows={rows}
        searchKeys={['ref', 'sku', 'product', 'reason', 'user', 'typeLabel']}
        searchPlaceholder="Find a reference, product or reason…"
        filters={[
          { key: 'type', allLabel: 'All movement types', options: typeOptions, width: 'w-44' },
          { key: 'sku', allLabel: 'All products', options: productOptions, width: 'w-48' },
          { key: 'user', allLabel: 'Anyone', options: personOptions },
        ]}
        pageSize={10}
        pageSizeOptions={[10, 25, 50]}
        initialSort={{ key: 'at', dir: 'desc' }}
        emptyMessage="No ledger entry in this window matches the search and filters above."
      />
    </div>
  )
}
