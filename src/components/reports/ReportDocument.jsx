import { formatDate, formatNumber } from '@/utils/format'
import { reportFormat } from './reportMeta'
import { NOT_MEASURED } from '@/utils/reports'


//  The printed report.

//   The screen shows one tab at a time with tables cut into pages; paper cannot do either of
//  those things usefully, so the print path renders the whole snapshot as a document instead —
//   masthead, summary statistics, then every table the tabs hold, unpaginated. It reads the same
//   snapshot object the screen does, which is what makes the printed figures and the on-screen
//   figures the same figures, and it carries the filters and the record counts on the front page
//  so nobody has to ask later what a printed number was measured over.
 
//  Colours here are explicit hex rather than theme tokens: the app is dark navy, a report is
//  read on white paper.


const INK = '#0f172a'
const LINE = '#cbd5e1'

function Head({ report }) {
  return (
    <header className="border-b-2 pb-3" style={{ borderColor: INK }}>
      <div className="flex items-end justify-between gap-6">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#475569]">
            Warevo · Reports &amp; Analytics
          </p>
          <h1 className="mt-1 text-[22px] font-bold leading-tight">{report.business.name ?? 'Inventory report'}</h1>
        </div>
        <p className="text-right text-[11px] leading-snug text-[#475569]">
          Generated {formatDate(report.generatedAt)}
          <br />
          Money in {report.business.currency ?? NOT_MEASURED} ({report.business.currencySource ?? 'source not stated'})
        </p>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1 text-[11px]">
        {[
          ['Reporting period', `${report.period.label} · ${report.window.from} to ${report.window.to}${report.period.days ? ` (${report.period.days} days)` : ''}`],
          ['Compared with', report.prior ? `${report.prior.from} to ${report.prior.to}` : 'No equally long earlier window in the records'],
          ['Chart grouping', `${report.granularity} (${report.buckets.length} periods)`],
          ['Filters applied', report.filters.any ? report.filters.active.join('; ') : 'None, the whole register for this window'],
          [
            'Records counted',
            `${formatNumber(report.coverage.salesInWindow)} sales, ${formatNumber(report.coverage.purchasesInWindow)} purchase orders, ${formatNumber(report.coverage.movementsInWindow)} ledger entries, ${formatNumber(report.coverage.catalogRows)} products`,
          ],
          [
            'Register totals',
            `${formatNumber(report.coverage.salesRows)} sales, ${formatNumber(report.coverage.purchaseRows)} orders and ${formatNumber(report.coverage.ledgerRows)} ledger entries exist in all`,
          ],
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 border-b py-1" style={{ borderColor: LINE }}>
            <dt className="shrink-0 font-semibold text-[#475569]">{label}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>
    </header>
  )
}

function Section({ title, note, children }) {
  return (
    <section className="mt-5">
      <h2 className="text-[12px] font-bold uppercase tracking-wider text-[#0f766e]">{title}</h2>
      {note && <p className="mt-0.5 text-[10px] leading-snug text-[#475569]">{note}</p>}
      <div className="mt-2">{children}</div>
    </section>
  )
}

/**
 * A plain table. `cols` declare the header, the alignment and the field to read, so no
 * presentation logic leaks into the data.
 */
function Table({ cols, rows, empty = 'No records fall inside this window.' }) {
  if (!rows.length) return <p className="text-[11px] italic text-[#475569]">{empty}</p>
  return (
    <table className="w-full text-[11px]" style={{ borderCollapse: 'collapse' }}>
      <thead>
        <tr className="border-b" style={{ borderColor: '#94a3b8' }}>
          {cols.map((col) => (
            <th
              key={col.label}
              className={`py-1 font-semibold text-[#475569] ${col.align === 'right' ? 'text-right' : 'text-left'} ${col.narrow ? 'whitespace-nowrap' : ''}`}
            >
              {col.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index} className="border-b" style={{ borderColor: LINE }}>
            {cols.map((col) => (
              <td
                key={col.label}
                className={`py-1 ${col.align === 'right' ? 'text-right tabular-nums' : 'text-left'} ${col.strong ? 'font-semibold' : ''}`}
              >
                {col.get(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const pair = (rows) => rows.map(([label, value]) => ({ label, value }))

export function ReportDocument({ report }) {
  const fmt = reportFormat(report)
  const { sales, purchases, inventory, movements, profitability, summary } = report

  const change = (value) => (value == null ? NOT_MEASURED : `${value > 0 ? '+' : ''}${value.toFixed(1)}%`)

  return (
    <div className="text-[13px] leading-normal" style={{ color: INK }}>
      <Head report={report} />

      <Section title="Summary" note="Figures the selected window and filters produce. A metric with no previous window reports “not measured” rather than a change.">
        <Table
          cols={[
            { label: 'Metric', get: (row) => row.metric, strong: true },
            { label: 'This period', align: 'right', get: (row) => row.value, strong: true },
            { label: 'Previous period', align: 'right', get: (row) => row.prior },
            { label: 'Change', align: 'right', get: (row) => row.delta },
            { label: 'Basis', get: (row) => row.note },
          ]}
          rows={[
            {
              metric: 'Total sales revenue',
              value: fmt.money(summary.revenue.value),
              prior: summary.revenue.prior == null ? NOT_MEASURED : fmt.money(summary.revenue.prior),
              delta: change(summary.revenue.delta),
              note: `${fmt.num(sales.counted)} invoices counted, ${fmt.num(sales.refunded)} refunded excluded`,
            },
            {
              metric: 'Total purchases',
              value: fmt.money(summary.purchases.value),
              prior: summary.purchases.prior == null ? NOT_MEASURED : fmt.money(summary.purchases.prior),
              delta: change(summary.purchases.delta),
              // `purchases.orders` still counts cancellations; the money behind this figure
              // does not, so the note quotes the population the sum was actually taken from.
              note: `${fmt.num(purchases.counted)} orders counted, ${fmt.num(purchases.orders - purchases.counted)} cancelled excluded · what was ordered, not what was sold`,
            },
            {
              metric: 'Inventory value',
              value: fmt.money(summary.inventory.value),
              prior: 'n/a',
              delta: 'n/a',
              note: `${fmt.num(inventory.totals.skus)} products at cost; ${fmt.money(inventory.totals.retailValue)} at retail`,
            },
            {
              metric: 'Estimated gross profit',
              value: fmt.money(summary.grossProfit.value),
              prior: summary.grossProfit.prior == null ? NOT_MEASURED : fmt.money(summary.grossProfit.prior),
              delta: change(summary.grossProfit.delta),
              note: `Revenue less cost of goods sold · ${fmt.pct(profitability.margin)} margin${
                profitability.complete ? '' : ` · incomplete, ${fmt.num(profitability.basis.uncosted)} uncosted sold lines`
              }`,
            },
          ].map((row, index) => ({ ...row, id: index }))}
        />
      </Section>

      <Section title="Sales performance" note={`${fmt.money(sales.revenue)} over ${fmt.num(sales.transactions)} transactions · average sale ${fmt.money(sales.average)} · ${fmt.num(sales.units)} units · ${fmt.num(sales.customers)} customers billed`}>
        <Table
          cols={[
            { label: 'Period', get: (row) => row.label },
            { label: 'Revenue', align: 'right', get: (row) => fmt.money(row.revenue) },
            { label: 'Cost of goods sold', align: 'right', get: (row) => fmt.money(row.cost) },
            { label: 'Transactions', align: 'right', get: (row) => fmt.num(row.orders) },
            { label: 'Units', align: 'right', get: (row) => fmt.num(row.units) },
          ]}
          rows={sales.series}
          empty="Nothing was sold in this window."
        />
        {/* Stacks on a phone: two three-column tables squeezed into one row would
            wrap every cell into vertical ribbons of text. */}
        <div className="mt-3 grid grid-cols-1 gap-6 md:grid-cols-2">
          <Table
            cols={[
              { label: 'Channel', get: (row) => row.name },
              { label: 'Invoices', align: 'right', get: (row) => fmt.num(row.count) },
              { label: 'Revenue', align: 'right', get: (row) => fmt.money(row.value) },
            ]}
            rows={sales.byChannel}
          />
          <Table
            cols={[
              { label: 'Invoice state', get: (row) => row.label },
              { label: 'Invoices', align: 'right', get: (row) => fmt.num(row.count) },
              { label: 'Value', align: 'right', get: (row) => fmt.money(row.value) },
            ]}
            rows={sales.byStatus}
          />
        </div>
        <p className="mt-2 text-[10px] text-[#475569]">
          Collected {fmt.money(sales.collected)} · outstanding {fmt.money(sales.outstanding)} · largest single
          invoice {fmt.money(sales.largest)}
        </p>
      </Section>

      <Section title="Purchase analytics" note={`${fmt.money(purchases.spend)} across ${fmt.num(purchases.orders)} orders · ${fmt.num(purchases.summary.orderedUnits)} units ordered, ${fmt.num(purchases.summary.landedUnits)} landed · average order ${fmt.money(purchases.summary.average)}`}>
        <Table
          cols={[
            { label: 'Supplier', get: (row) => row.supplier, strong: true },
            { label: 'Orders', align: 'right', get: (row) => fmt.num(row.orders) },
            { label: 'Value', align: 'right', get: (row) => fmt.money(row.value) },
            { label: 'Units awaiting', align: 'right', get: (row) => fmt.num(row.awaitingUnits) },
            { label: 'Units landed', align: 'right', get: (row) => fmt.num(row.landedUnits) },
            { label: 'Owed', align: 'right', get: (row) => fmt.money(row.owed) },
          ]}
          rows={purchases.bySupplier}
          empty="No purchase order falls inside this window."
        />
        <div className="mt-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#475569]">Purchase history</p>
          <Table
            cols={[
              { label: 'PO', get: (row) => row.po, narrow: true },
              { label: 'Supplier', get: (row) => row.supplier },
              { label: 'Ordered', get: (row) => row.orderedLabel ?? 'no date', narrow: true },
              { label: 'Status', get: (row) => row.statusLabel ?? row.status, narrow: true },
              { label: 'Units', align: 'right', get: (row) => fmt.num(row.units) },
              { label: 'Received', align: 'right', get: (row) => fmt.num(row.receivedUnits) },
              { label: 'Total', align: 'right', get: (row) => fmt.money(row.total) },
              { label: 'Balance', align: 'right', get: (row) => fmt.money(row.balance) },
            ]}
            rows={purchases.history}
          />
        </div>
      </Section>

      <Section title="Inventory" note={`${fmt.money(inventory.totals.costValue)} at cost · ${fmt.num(inventory.totals.skus)} products · ${fmt.num(inventory.totals.units)} units · ${fmt.num(inventory.totals.low)} low · ${fmt.num(inventory.totals.out)} out of stock`}>
        <Table
          cols={[
            { label: 'Category', get: (row) => row.name, strong: true },
            { label: 'SKUs', align: 'right', get: (row) => fmt.num(row.skus) },
            { label: 'Units', align: 'right', get: (row) => fmt.num(row.units) },
            { label: 'At cost', align: 'right', get: (row) => fmt.money(row.value) },
            { label: 'At retail', align: 'right', get: (row) => fmt.money(row.retail) },
            { label: 'Low', align: 'right', get: (row) => fmt.num(row.low) },
            { label: 'Out', align: 'right', get: (row) => fmt.num(row.out) },
            { label: 'Share', align: 'right', get: (row) => fmt.pct(row.share) },
          ]}
          rows={inventory.byCategory}
          empty="No product matches the current filters."
        />
      </Section>

      <Section title="Product performance" note={`Best sellers by units, slow movers by what is held, and every product at or under its reorder point. ${fmt.num(report.products.counted)} products sold at all in this window.`}>
        {[
          ['Best-selling products', report.products.bestSelling, true],
          ['Slow-moving products', report.products.slowMoving, false],
          ['Low stock', report.products.lowStock, false],
        ].map(([title, rows, sold]) => (
          <div key={title} className="mt-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#475569]">{title}</p>
            <Table
              cols={[
                { label: 'SKU', get: (row) => row.sku, narrow: true },
                { label: 'Product', get: (row) => row.name },
                { label: 'Category', get: (row) => row.category },
                { label: 'Units sold', align: 'right', get: (row) => fmt.num(row.units) },
                ...(sold
                  ? [
                      { label: 'Revenue', align: 'right', get: (row) => fmt.money(row.revenue) },
                      { label: 'Gross profit', align: 'right', get: (row) => fmt.money(row.profit) },
                    ]
                  : []),
                { label: 'On hand', align: 'right', get: (row) => fmt.num(row.held) },
                { label: 'Value held', align: 'right', get: (row) => fmt.money(row.heldValue) },
                { label: 'Last sold', get: (row) => row.lastSold ?? 'never', narrow: true },
              ]}
              rows={rows}
              empty={`No product falls into ${String(title).toLowerCase()} in this window.`}
            />
          </div>
        ))}
      </Section>

      <Section title="Stock movements" note={`${fmt.num(movements.entries.length)} ledger entries · ${fmt.num(movements.unitsIn)} units in, ${fmt.num(movements.unitsOut)} units out · ${fmt.num(movements.skus)} products touched`}>
        <Table
          cols={[
            { label: 'Movement type', get: (row) => row.label, strong: true },
            { label: 'Entries', align: 'right', get: (row) => fmt.num(row.count) },
            { label: 'Units handled', align: 'right', get: (row) => fmt.num(row.units) },
            { label: 'Net stock effect', align: 'right', get: (row) => `${row.delta > 0 ? '+' : ''}${fmt.num(row.delta)}` },
          ]}
          rows={Object.values(movements.byType)}
        />
        <div className="mt-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#475569]">Movement records</p>
          <Table
            cols={[
              { label: 'Reference', get: (row) => row.ref ?? '—', narrow: true },
              { label: 'Type', get: (row) => row.typeLabel, narrow: true },
              { label: 'Product', get: (row) => `${row.product} (${row.sku})` },
              { label: 'Qty', align: 'right', get: (row) => fmt.num(row.quantity) },
              { label: 'Effect', align: 'right', get: (row) => `${row.delta > 0 ? '+' : ''}${fmt.num(row.delta)}` },
              {
                label: 'Balance',
                align: 'right',
                // An entry whose opening balance the ledger never recorded prints a bare
                // arrow rather than a 0 nobody stated.
                get: (row) =>
                  row.previousQuantity == null
                    ? `→ ${fmt.num(row.newQuantity)}`
                    : `${fmt.num(row.previousQuantity)} → ${fmt.num(row.newQuantity)}`,
              },
              { label: 'Reason', get: (row) => row.reason ?? '—' },
              { label: 'By', get: (row) => row.user ?? '—', narrow: true },
              { label: 'Date', get: (row) => (row.at ? formatDate(row.at, { dateStyle: 'medium' }) : '—'), narrow: true },
            ]}
            rows={movements.entries}
            empty="No stock movement was posted in this window."
          />
        </div>
      </Section>

      <Section title="Profitability" note="Gross profit is sales revenue minus the cost of the stock that was sold. Purchase expenditure and inventory valuation are listed alongside it because they answer different questions.">
        <Table
          cols={[
            { label: 'Figure', get: (row) => row[0], strong: true },
            { label: 'Amount', align: 'right', get: (row) => row[1] },
            { label: 'What it is', get: (row) => row[2] },
          ]}
          rows={pair([
            ['Sales revenue', fmt.money(profitability.revenue), 'Invoices raised in the window, refunds excluded'],
            ['Cost of goods sold', fmt.money(profitability.cogs), 'Cost of the stock those invoices shipped'],
            ['Estimated gross profit', fmt.money(profitability.grossProfit), 'Revenue minus cost of goods sold'],
            ['Gross margin', fmt.pct(profitability.margin), 'Gross profit as a share of revenue'],
            ['Purchase expenditure', fmt.money(profitability.purchases), 'What was ordered, not a cost of sale'],
            ['Inventory valuation', fmt.money(profitability.inventory), 'Cost value held today, a balance, not an expense'],
            ['Cost of goods sold per day', profitability.cogsPerDay ? fmt.money(profitability.cogsPerDay) : NOT_MEASURED, 'Burn rate the days-of-stock figure uses'],
            [
              'Sold lines with no cost',
              fmt.num(profitability.basis.uncosted),
              profitability.complete
                ? 'Every sold line was priced, so the profit figure is complete'
                : `Incomplete by up to ${fmt.money(profitability.basis.uncostedRevenue)} of revenue`,
            ],
          ])}
        />
      </Section>

      {report.limits.length > 0 && (
        <Section title="What this report cannot answer" note="Stated with the figures, so a printed copy carries its own caveats.">
          <ol className="list-decimal space-y-1 pl-5 text-[11px]">
            {report.limits.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
        </Section>
      )}

      <footer className="mt-6 border-t pt-2 text-[10px] text-[#475569]" style={{ borderColor: LINE }}>
        {report.business.name ?? 'Warevo'} · {report.period.label} ({report.window.from} to {report.window.to})
        {report.filters.any ? ` · filtered by ${report.filters.active.join('; ')}` : ' · no filters'} ·{' '}
        {fmt.num(report.coverage.salesInWindow)} sales, {fmt.num(report.coverage.purchasesInWindow)} purchase
        orders, {fmt.num(report.coverage.ledgerRows)} ledger entries read from this business&apos;s records.
      </footer>
    </div>
  )
}
