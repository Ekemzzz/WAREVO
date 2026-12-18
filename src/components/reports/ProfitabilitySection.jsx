import { CircleDollarSign, Scale, TriangleAlert } from 'lucide-react'

import { Badge } from '@/components/common'
import { ProfitTrendChart } from './ReportCharts'
import { BasisNote, DeltaPill, FigureRow, MeterBar, NothingMeasured, ReportCard, reportFormat, toneSurface } from './reportMeta'
import { cn } from '@/utils/cn'
import { NOT_MEASURED } from '@/utils/reports'


//  The six figures, each with the sentence that says what it is. 
function figures(fmt, p) {
  return [
    {
      key: 'revenue',
      label: 'Sales Revenue',
      value: fmt.money(p.revenue),
      is: 'Invoices raised in the window, refunds excluded.',
      tone: 'neutral',
    },
    {
      key: 'cogs',
      label: 'Cost Of Goods Sold',
      value: fmt.money(p.cogs),
      is: 'What the stock those invoices actually shipped cost at the time it was sold.',
      tone: 'neutral',
    },
    {
      key: 'grossProfit',
      label: 'Estimated Gross Profit',
      value: fmt.money(p.grossProfit),
      is: 'Revenue minus cost of goods sold. Not a net profit, overheads are nowhere in it.',
      tone: p.grossProfit >= 0 ? 'success' : 'danger',
    },
    {
      key: 'margin',
      label: 'Gross Margin',
      value: fmt.pct(p.margin),
      is: 'Gross profit as a share of revenue.',
      tone: 'neutral',
      bar: p.margin,
    },
    {
      key: 'purchases',
      label: 'Purchase Expenditure',
      value: fmt.money(p.purchases),
      is: 'What was ordered in the window. A different question from cost of sale, and never added to it.',
      tone: 'neutral',
    },
    {
      key: 'inventory',
      label: 'Inventory Valuation',
      value: fmt.money(p.inventory),
      is: 'Cost value of stock on the shelf today, a balance as of now, not an expense.',
      tone: 'neutral',
    },
  ]
}

export function ProfitabilitySection({ report }) {
  const fmt = reportFormat(report)
  const p = report.profitability
  const { basis } = p
  const dio = report.gauges.find((gauge) => gauge.id === 'dio')
  const marginGauge = report.gauges.find((gauge) => gauge.id === 'margin')

  // The subtraction, written out, so nobody has to trust that the total matches.
  const bridge = [
    { label: 'Sales revenue', value: fmt.money(p.revenue), sign: '' },
    { label: 'Less cost of goods sold', value: fmt.money(p.cogs), sign: '−' },
  ]

  return (
    <div className="space-y-4">
      {!p.complete && (
        <div className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div>
            <p className="text-sm font-semibold text-ink">
              This profit figure is incomplete, {fmt.num(basis.uncosted)} sold{' '}
              {basis.uncosted === 1 ? 'line carries' : 'lines carry'} no cost on file
            </p>
            <p className="mt-1 text-xs leading-relaxed text-mute">
              {fmt.num(basis.uncostedUnits)} units sold for {fmt.money(basis.uncostedRevenue)} were priced at nothing,
              so the gross profit below is short by up to that amount. The figure is left as it
              measures rather than filled in with an assumed cost.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <ReportCard
          title="Gross Profit, Written Out"
          subtitle={`${report.period.label}${report.prior ? ` · against ${report.prior.from} to ${report.prior.to}` : ''}`}
          action={
            p.prior ? (
              <DeltaPill value={p.delta} label="gross profit" />
            ) : (
              <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-mute">No comparison</span>
            )
          }
        >
          <ul className="space-y-1 text-sm">
            {bridge.map((line) => (
              <li key={line.label} className="flex items-baseline justify-between gap-3">
                <span className="text-mute">{line.label}</span>
                <span className="tabular-nums text-ink/90">
                  {line.sign}
                  {line.value}
                </span>
              </li>
            ))}
            <li className="mt-1 flex items-baseline justify-between gap-3 border-t border-edge pt-2">
              <span className="font-semibold text-ink">Estimated gross profit</span>
              <span
                className={cn(
                  'text-lg font-bold tabular-nums',
                  p.grossProfit >= 0 ? 'text-success' : 'text-danger',
                )}
              >
                {fmt.money(p.grossProfit)}
              </span>
            </li>
          </ul>

          <div className="mt-3">
            <div className="flex items-baseline justify-between text-[11px] text-mute">
              <span>Gross margin</span>
              <span className="font-semibold text-ink/90">{fmt.pct(p.margin)}</span>
            </div>
            <MeterBar className="mt-1.5" pct={p.margin} tone={marginGauge?.tone ?? 'success'} />
            <p className="mt-1 text-[11px] text-mute/70">
              Every {fmt.money(1)} of revenue kept {fmt.money((p.margin ?? 0) / 100)} before overheads.
            </p>
          </div>

          <BasisNote>
            {p.prior
              ? `The comparison window holds ${fmt.num(p.prior.revenue)} of revenue against ${fmt.money(p.prior.cogs)} of cost, for ${fmt.money(p.prior.grossProfit)} of gross profit.`
              : `Nothing is dated before ${report.window.from} with a cost attached, so this window has no equal span to sit against.`}
          </BasisNote>
        </ReportCard>

        <div className="grid gap-3 sm:grid-cols-2 lg:col-span-2">
          {figures(fmt, p).map((figure) => (
            <div key={figure.key} className="rounded-xl border border-edge bg-base/40 px-3.5 py-3">
              <p className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-mute">
                {figure.label}
                {figure.tone !== 'neutral' && (
                  <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-semibold', toneSurface[figure.tone])}>
                    {figure.tone === 'success' ? 'positive' : 'negative'}
                  </span>
                )}
              </p>
              <p
                className={cn(
                  'mt-1 text-xl font-bold leading-tight tracking-tight tabular-nums',
                  figure.tone === 'success' ? 'text-success' : figure.tone === 'danger' ? 'text-danger' : 'text-ink',
                )}
              >
                {figure.value}
              </p>
              <p className="mt-1 text-[11px] leading-snug text-mute/70">{figure.is}</p>
            </div>
          ))}
        </div>
      </div>

      <ProfitTrendChart report={report} />

      <div className="grid gap-4 xl:grid-cols-3">
        <ReportCard title="What the Cost Figure Is Built From" subtitle="Line by line, not averaged" bodyClassName="p-3 sm:p-4">
          <div className="space-y-0.5">
            <FigureRow label="Sold lines priced" value={fmt.num(basis.lines)} />
            <FigureRow
              label="Sold lines with no cost"
              value={fmt.num(basis.uncosted)}
              tone={basis.uncosted > 0 ? 'warning' : 'neutral'}
            />
            <FigureRow label="Uncosted units" value={fmt.num(basis.uncostedUnits)} />
            <FigureRow
              label="Revenue on uncosted lines"
              value={basis.uncosted > 0 ? fmt.money(basis.uncostedRevenue) : NOT_MEASURED}
              note={basis.uncosted > 0 ? 'At most this much profit is missing from the figure' : 'Nothing to add back'}
            />
            <FigureRow
              label="Invoices not yet audited"
              value={fmt.num(basis.unaudited)}
              tone={basis.unaudited > 0 ? 'warning' : 'neutral'}
              note={basis.unaudited > 0 ? 'Counted as revenue; their cost is the catalogue\'s current one' : undefined}
            />
          </div>
          <BasisNote>
            Cost of goods sold reads the cost each sale line carries. When a line has none, the
            product has left the catalogue, or the row predates costing, the report leaves the
            gap visible instead of pricing the stock at zero.
          </BasisNote>
        </ReportCard>

        <ReportCard title="Purchases Are Not a Cost of Sale" subtitle="Why the two figures sit apart" bodyClassName="p-3 sm:p-4">
          <div className="flex items-start gap-2.5 rounded-lg bg-teal/10 p-3">
            <Scale className="mt-0.5 h-4 w-4 shrink-0 text-teal-soft" />
            <p className="text-[11px] leading-relaxed text-ink/85">
              {fmt.money(p.purchases)} was ordered this window; {fmt.money(p.cogs)} worth of stock left
              the building. The difference is not profit and not waste, it is stock that is still
              owned, and it shows up in the {fmt.money(p.inventory)} valuation instead.
            </p>
          </div>

          <div className="mt-3 space-y-0.5">
            <FigureRow label="Ordered in the window" value={fmt.money(p.purchases)} />
            <FigureRow label="Sold out of the window" value={fmt.money(p.cogs)} />
            <FigureRow
              label="Difference"
              value={fmt.money(p.purchases - p.cogs)}
              note="Still owned at the end of it, or paid for early"
            />
            <FigureRow label="Held on the shelf today" value={fmt.money(p.inventory)} />
          </div>

          <BasisNote>
            {report.purchases.orders} purchase order{report.purchases.orders === 1 ? '' : 's'} in this window
            cover {fmt.num(report.purchases.summary.landedUnits)} landed units of{' '}
            {fmt.num(report.purchases.summary.orderedUnits)} ordered. Unlanded stock is money committed, not
            cost incurred.
          </BasisNote>
        </ReportCard>

        <ReportCard title="How Long the Shelf Lasts" subtitle="Burn rate the records support" bodyClassName="p-3 sm:p-4">
          <div className="flex items-center gap-3 rounded-lg border border-edge bg-base/50 p-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/15 text-accent">
              <CircleDollarSign className="h-4.5 w-4.5" />
            </span>
            <div>
              <p className="text-xl font-bold leading-none tracking-tight text-ink">
                {dio?.measured ? `${fmt.num(dio.value)} days` : NOT_MEASURED}
              </p>
              <p className="mt-1 text-[11px] text-mute">of stock at the window's burn rate</p>
            </div>
          </div>

          <div className="mt-3 space-y-0.5">
            <FigureRow
              label="Cost of goods sold per day"
              value={p.cogsPerDay ? fmt.money(p.cogsPerDay) : NOT_MEASURED}
              note={`${fmt.num(report.period.days ?? 0)} days in ${report.period.label.toLowerCase()}`}
            />
            <FigureRow label="Stock held, at cost" value={fmt.money(p.inventory)} />
            <FigureRow
              label="Retail value of the same stock"
              value={fmt.money(report.inventory.totals.retailValue)}
              note="What it would bring at list price, unsold"
            />
          </div>

          {dio?.measured && (
            <div className="mt-3">
              <MeterBar pct={dio.ratio} tone={dio.tone === 'success' ? 'success' : dio.tone === 'warning' ? 'warning' : 'danger'} />
              <p className="mt-1.5 text-[11px] leading-relaxed text-mute/70">{dio.hint}</p>
            </div>
          )}
          <BasisNote>
            A long cover is not automatically good news: {fmt.num(report.products.slowMoving.length)} product
            {report.products.slowMoving.length === 1 ? '' : 's'} in this window still hold{report.products.slowMoving.length === 1 ? 's' : ''} stock
            that sold nothing at all.
          </BasisNote>
        </ReportCard>
      </div>

      <ReportCard title="What This Tab Does Not Claim" subtitle="Stated so the figures can be argued with">
        <ul className="grid gap-2 text-[11px] leading-relaxed text-mute sm:grid-cols-2">
          {[
            'Gross profit only, rent, wages and the cost of running the shop are not in it.',
            'Cost comes from what each sale line recorded, or from the catalogue where a line carries none, so a cost change after the sale is not restated.',
            'Purchase expenditure counts orders raised in the window, whether or not the goods arrived or were paid for.',
            'Inventory valuation is the position as of today; the register keeps no dated history to compare it against.',
            'Refunded invoices are excluded from revenue and from cost, so the two always describe the same population.',
            'Uncosted sold lines reduce the profit figure rather than being priced at zero.',
          ].map((line) => (
            <li key={line} className="flex items-start gap-2">
              <Badge tone="neutral" className="mt-px shrink-0">not claimed</Badge>
              <span>{line}</span>
            </li>
          ))}
        </ul>
        {report.empty.sales && (
          <NothingMeasured>No invoice falls inside this window, so there is no profit to estimate.</NothingMeasured>
        )}
      </ReportCard>
    </div>
  )
}
