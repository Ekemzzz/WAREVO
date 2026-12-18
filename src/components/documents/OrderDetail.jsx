import { Thumb } from '@/components/common'
import { formatCurrency } from '@/utils/format'
import { cn } from '@/utils/cn'

const statusToBadge = {
  paid: { status: 'in', label: 'Paid' },
  received: { status: 'in', label: 'Received' },
  partial: { status: 'low', label: 'Partially Received' },
  low: { status: 'low', label: 'Partially Paid' },
  unpaid: { status: 'out', label: 'Unpaid' },
  cancelled: { status: 'out', label: 'Cancelled' },
  refunded: { status: 'pending', label: 'Refunded' },
  draft: { status: 'pending', label: 'Draft' },
  ordered: { status: 'pending', label: 'Ordered' },
}

/** Dot + pill status shared by sales invoices and purchase orders. */
export function DocumentStatus({ status, className }) {
  const config = statusToBadge[status] ?? { status: 'pending', label: status }
  const tone =
    config.status === 'in'
      ? 'bg-success/10 text-success'
      : config.status === 'low'
        ? 'bg-warning/10 text-warning'
        : config.status === 'out'
          ? 'bg-danger/10 text-danger'
          : 'bg-sky-500/10 text-sky-400'

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
        tone,
        className,
      )}
    >
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          config.status === 'in'
            ? 'bg-success'
            : config.status === 'low'
              ? 'bg-warning'
              : config.status === 'out'
                ? 'bg-danger'
                : 'bg-sky-400',
        )}
      />
      {config.label}
    </span>
  )
}

function MetaBlock({ label, value }) {
  return (
    <div className="rounded-lg border border-edge/60 bg-base/40 px-3 py-2.5">
      <p className="text-[11px] uppercase tracking-wider text-mute">{label}</p>
      <p className="mt-1 truncate text-sm font-medium text-ink">{value}</p>
    </div>
  )
}

//  Shared document body for a sales invoice or a purchase order: header meta
//  grid, line items and totals. `valueKey` picks price (sales) vs cost (purchases).
 
export function OrderDetail({ doc, meta = [], valueKey = 'price', valueLabel = 'Unit Price' }) {
  const lines = doc.lines ?? []
  const lineTotal = lines.reduce((sum, line) => sum + line.qty * (line[valueKey] ?? 0), 0)

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {meta.map((item) => (
          <MetaBlock key={item.label} label={item.label} value={item.value} />
        ))}
      </div>

      <h4 className="mt-6 text-xs font-semibold uppercase tracking-wider text-mute">Line items</h4>
      <div className="mt-2 overflow-x-auto rounded-lg border border-edge">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="bg-base/60 text-[11px] uppercase tracking-wider text-mute">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Item</th>
              <th className="px-4 py-2.5 text-right font-semibold">Qty</th>
              <th className="px-4 py-2.5 text-right font-semibold">{valueLabel}</th>
              <th className="px-4 py-2.5 text-right font-semibold">Line Total</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.sku + line.name} className="border-t border-edge/60">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <Thumb name={line.name} category={line.category} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{line.name}</p>
                      <p className="text-xs text-mute/70">{line.sku}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-right text-ink/85">{line.qty}</td>
                <td className="px-4 py-3 text-right text-mute">
                  {formatCurrency(line[valueKey] ?? 0)}
                </td>
                <td className="px-4 py-3 text-right font-medium text-ink/90">
                  {formatCurrency(line.qty * (line[valueKey] ?? 0))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex justify-end">
        <dl className="w-full max-w-xs space-y-2 text-sm">
          <div className="flex justify-between text-mute">
            <dt>Subtotal</dt>
            <dd>{formatCurrency(lineTotal)}</dd>
          </div>
          <div className="flex justify-between text-mute">
            <dt>Tax (0%)</dt>
            <dd>{formatCurrency(0)}</dd>
          </div>
          <div className="flex justify-between border-t border-edge pt-2 text-base font-semibold text-ink">
            <dt>Total</dt>
            <dd>{formatCurrency(doc.total)}</dd>
          </div>
          {doc.balance > 0 && (
            <div className="flex justify-between text-danger">
              <dt>Outstanding</dt>
              <dd className="font-medium">{formatCurrency(doc.balance)}</dd>
            </div>
          )}
        </dl>
      </div>
    </div>
  )
}
