import { PackageX, ReceiptText, ShoppingCart, TrendingUp, Warehouse } from 'lucide-react'

import { StatCard } from '@/components/dashboard/StatCard'
import { reportFormat } from './reportMeta'


//  The four headline figures §4 asks for.

//  A comparison is only drawn when the register can date one: `summary.*.comparable` says
//  whether an equally long window before this one actually exists, and a card without it
//  simply prints no pill. Inventory is the standing exception — a balance as of today has no
//  previous period to sit against unless the business kept dated valuations, which this
//  register does not — so its card explains that instead of inventing a delta.
 

const EMPTY = '—'

export function SummaryCards({ report }) {
  const fmt = reportFormat(report)
  const { summary, sales, purchases, profitability } = report
  const nothing = (counted) => counted === 0

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        index={0}
        label="Total Sales Revenue"
        icon={ReceiptText}
        tone="accent"
        value={nothing(sales.counted) ? EMPTY : fmt.money(summary.revenue.value)}
        delta={summary.revenue.delta == null ? null : fmt.signed(summary.revenue.delta)}
        deltaDirection={summary.revenue.delta > 0 ? 'up' : summary.revenue.delta < 0 ? 'down' : 'flat'}
        deltaTone="success"
        caption={
          nothing(sales.counted)
            ? 'No invoices dated inside this window'
            : `${fmt.num(sales.counted)} invoices · average ${fmt.money(sales.average)}`
        }
      />
      <StatCard
        index={1}
        label="Total Purchases"
        icon={ShoppingCart}
        tone="teal"
        value={nothing(purchases.counted) ? EMPTY : fmt.money(summary.purchases.value)}
        delta={summary.purchases.delta == null ? null : fmt.signed(summary.purchases.delta)}
        deltaDirection={summary.purchases.delta > 0 ? 'up' : summary.purchases.delta < 0 ? 'down' : 'flat'}
        deltaTone="danger"
        caption={
          nothing(purchases.counted)
            ? 'No purchase orders dated inside this window'
            : `${fmt.num(purchases.counted)} orders · what was ordered, not what was sold`
        }
      />
      <StatCard
        index={2}
        label="Inventory Value"
        icon={Warehouse}
        tone="accent"
        value={summary.inventory.empty ? EMPTY : fmt.money(summary.inventory.value)}
        caption={
          summary.inventory.empty
            ? summary.inventory.reason
            : `${fmt.num(report.inventory.totals.skus)} SKUs at cost · ${fmt.money(summary.inventory.retail)} at retail`
        }
      />
      <StatCard
        index={3}
        label="Estimated Gross Profit"
        icon={profitability.complete ? TrendingUp : PackageX}
        tone={profitability.grossProfit < 0 ? 'danger' : 'accent'}
        value={nothing(sales.counted) ? EMPTY : fmt.money(summary.grossProfit.value)}
        delta={summary.grossProfit.delta == null ? null : fmt.signed(summary.grossProfit.delta)}
        deltaDirection={summary.grossProfit.delta > 0 ? 'up' : summary.grossProfit.delta < 0 ? 'down' : 'flat'}
        deltaTone="success"
        caption={
          profitability.complete
            ? `Revenue less cost of goods sold · ${fmt.pct(summary.grossProfit.margin)} margin`
            : `Incomplete, ${fmt.num(profitability.basis.uncosted)} sold line${
                profitability.basis.uncosted === 1 ? '' : 's'
              } carry no cost`
        }
      />
    </div>
  )
}
