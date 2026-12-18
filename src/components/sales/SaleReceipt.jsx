import { CircleDollarSign, Printer, RotateCcw } from 'lucide-react'

import { Button, Thumb } from '@/components/common'
import { ChannelTag, MethodTag, PaymentStatusBadge } from './saleMeta'
import { cn } from '@/utils/cn'
import { formatCurrency, formatDate, formatNumber } from '@/utils/format'
import { lineTotal, paymentLabel } from '@/utils/sales'

const NOT_RECORDED = 'Not recorded'

function Field({ label, children, className }) {
  return (
    <div className={cn('rounded-lg border border-edge/60 bg-base/40 px-3 py-2.5', className)}>
      <p className="text-[11px] uppercase tracking-wider text-mute">{label}</p>
      <div className="mt-1 truncate text-sm text-ink/90">{children}</div>
    </div>
  )
}

function Money({ label, value, tone, strong }) {
  const toneClass =
    tone === 'danger'
      ? 'text-danger'
      : tone === 'success'
        ? 'text-success'
        : tone === 'teal'
          ? 'text-teal-soft'
          : 'text-ink/90'
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-6',
        strong && 'border-t border-edge pt-2 text-base font-semibold',
      )}
    >
      <dt className={cn(strong ? 'text-ink' : 'text-mute')}>{label}</dt>
      <dd className={cn(strong ? 'text-ink' : toneClass)}>{formatCurrency(value)}</dd>
    </div>
  )
}


//  The document a sale produces.
 
//  It renders exactly what `buildReceipt` assembled — the page passes that object in
//  and no figure is worked out here, so a printed copy, a CSV export and this screen
//  can never disagree. Where the history has a gap (an invoice from before this
//  module, a seed with no method), the gap is printed rather than filled with a
//  plausible guess. The header mark is the workspace logo when one is set, which is
//  the reason the Settings page keeps an image on the profile row at all.
 
export function SaleReceipt({
  receipt,
  onCollect,
  onRefund,
  onViewMovements,
  busy = false,
}) {
  if (!receipt) return null
  const lines = receipt.lines ?? []
  const payments = receipt.payments ?? []
  const movements = receipt.movements ?? []
  const refunded = receipt.status === 'refunded'

  return (
    <div data-print-receipt className="space-y-5 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-edge bg-base/40 px-4 py-3">
        <div className="flex min-w-0 items-start gap-3">
          {/* The mark the workspace set on the Settings page. Absent rather than guessed at. */}
          {receipt.logo && (
            <img
              src={receipt.logo}
              alt={`${receipt.business ?? 'Business'} logo`}
              className="h-11 w-11 shrink-0 rounded-lg border border-edge/60 bg-base object-contain p-1"
            />
          )}
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider text-mute">Sales receipt</p>
            <h3 className="mt-0.5 text-lg font-semibold text-ink">{receipt.invoice}</h3>
            <p className="text-xs text-mute">
              {receipt.business ?? 'WAREVO demo business'}
              {receipt.reference ? ` · Ref ${receipt.reference}` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <PaymentStatusBadge status={receipt.status} />
          {receipt.method ? (
            <MethodTag method={receipt.method} />
          ) : (
            <span className="text-xs text-mute/60">Method not recorded</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Customer">{receipt.customer}</Field>
        <Field label="Contact">{receipt.contact || NOT_RECORDED}</Field>
        <Field label="Channel">
          <ChannelTag channel={receipt.channel} />
        </Field>
        <Field label="Issued">
          {formatDate(receipt.issuedAt, { dateStyle: 'medium', timeStyle: 'short' })}
        </Field>
        <Field label="Sold by">{receipt.seller || NOT_RECORDED}</Field>
        <Field label="Recorded by">{receipt.recordedBy || NOT_RECORDED}</Field>
        <Field label="Units">{formatNumber(receipt.units)}</Field>
        <Field label="Lines">{formatNumber(lines.length)}</Field>
      </div>

      <section>
        <h4 className="text-xs font-semibold uppercase tracking-wider text-mute">Line items</h4>
        <div className="mt-2 overflow-x-auto rounded-lg border border-edge">
          <table className="w-full min-w-[520px] text-left">
            <thead className="bg-base/60 text-[11px] uppercase tracking-wider text-mute">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Item</th>
                <th className="px-4 py-2.5 text-right font-semibold">Qty</th>
                <th className="px-4 py-2.5 text-right font-semibold">Unit price</th>
                <th className="px-4 py-2.5 text-right font-semibold">Line total</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.key ?? `${line.sku}-${line.name}`} className="border-t border-edge/60">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Thumb name={line.name} category={line.category} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{line.name}</p>
                        <p className="text-xs text-mute/70">{line.sku}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right text-ink/85">{formatNumber(line.qty)}</td>
                  <td className="px-4 py-3 text-right text-mute">{formatCurrency(line.price)}</td>
                  <td className="px-4 py-3 text-right font-medium text-ink/90">
                    {formatCurrency(lineTotal(line))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <dl className="space-y-1.5 rounded-xl border border-edge bg-base/40 p-3">
          <Money label="Subtotal" value={receipt.subtotal} />
          {receipt.discount > 0 && <Money label="Discount" value={-receipt.discount} />}
          <Money label={`Tax · ${receipt.taxRate}%`} value={receipt.tax} />
          <Money label="Total" value={receipt.total} strong />
          <Money label="Tendered" value={receipt.tendered} />
          {receipt.change > 0 && <Money label="Change given" value={receipt.change} tone="teal" />}
          <Money label="Collected" value={receipt.amountPaid} tone="success" />
          {receipt.balance > 0 && <Money label="Outstanding" value={receipt.balance} tone="danger" />}
          {receipt.returned > 0 && <Money label="Refunded out" value={receipt.returned} tone="danger" />}
          {receipt.writtenOff > 0 && (
            <Money label="Written off (never collected)" value={receipt.writtenOff} tone="danger" />
          )}
        </dl>

        <div className="space-y-3">
          <section className="rounded-xl border border-edge bg-base/40 p-3">
            <h4 className="text-[11px] uppercase tracking-wider text-mute">Payments recorded</h4>
            {payments.length === 0 ? (
              <p className="mt-1.5 text-xs leading-5 text-mute/70">
                No payment entries sit on this invoice{receipt.returned > 0 ? ', and the money it took was later returned' : ''}.
                {receipt.amountPaid > 0 ? ` ${formatCurrency(receipt.amountPaid)} is carried from before this module recorded it.` : ''}
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {payments.map((entry) => (
                  <li key={entry.id} className="flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="truncate text-ink/85">
                        {entry.note || 'Payment'}
                        {entry.user ? ` · ${entry.user}` : ''}
                      </p>
                      <p className="text-mute/70">
                        {formatDate(entry.at, { dateStyle: 'medium', timeStyle: 'short' })}
                        {entry.method ? ` · ${paymentLabel(entry.method)}` : ''}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 font-medium',
                        Number(entry.amount) < 0 ? 'text-danger' : 'text-success',
                      )}
                    >
                      {formatCurrency(entry.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-edge bg-base/40 p-3">
            <h4 className="text-[11px] uppercase tracking-wider text-mute">Stock trail</h4>
            {receipt.audited ? (
              movements.length > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {movements.map((ref) => (
                    <button
                      key={ref}
                      type="button"
                      onClick={() => onViewMovements?.(ref)}
                      title={`Find ${ref} in the movement ledger`}
                      className="rounded-md border border-edge bg-card px-2 py-1 font-mono text-[11px] text-teal-soft transition-colors hover:border-teal/50"
                    >
                      {ref}
                    </button>
                  ))}
                  <p className="w-full pt-1 text-[11px] leading-4 text-mute/70">
                    One outbound movement per line, the on-hand figures moved with them.
                  </p>
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-mute/70">
                  This invoice carries no movement references.
                </p>
              )
            ) : (
              <p className="mt-1.5 text-xs leading-5 text-warning/90">
                These units left stock before the movement ledger existed, so there is no
                audit row to point at. Sales recorded from here on are tied to their
                movements.
              </p>
            )}
            {Math.abs(Number(receipt.unreconciled) || 0) > 0.005 && (
              <p className="mt-2 text-[11px] leading-4 text-warning/90">
                The invoice states {formatCurrency(receipt.total)}, its lines add up to a
                different figure, a gap of {formatCurrency(receipt.unreconciled)} inherited
                with the record. The invoiced total is kept.
              </p>
            )}
          </section>

          {receipt.refundedAt && (
            <section className="rounded-xl border border-danger/40 bg-danger/5 p-3">
              <h4 className="text-[11px] uppercase tracking-wider text-danger">Refunded</h4>
              <p className="mt-1.5 text-xs leading-5 text-ink/85">
                {formatDate(receipt.refundedAt, { dateStyle: 'medium', timeStyle: 'short' })},{' '}
                {receipt.refundReason}
              </p>
            </section>
          )}

          {!receipt.refundedAt && refunded && (
            <section className="rounded-xl border border-danger/40 bg-danger/5 p-3">
              <h4 className="text-[11px] uppercase tracking-wider text-danger">Refunded</h4>
              <p className="mt-1.5 text-xs leading-5 text-ink/85">
                Marked refunded, with no date or reason on the record, it arrived with the
                existing history.
              </p>
            </section>
          )}

          {receipt.note && (
            <section className="rounded-xl border border-edge bg-base/40 p-3">
              <h4 className="text-[11px] uppercase tracking-wider text-mute">Note</h4>
              <p className="mt-1.5 text-xs leading-5 text-ink/85">{receipt.note}</p>
            </section>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-edge pt-3">
        <p className="flex items-center gap-2 text-xs leading-5 text-mute/70">
          <CircleDollarSign className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {receipt.footer}
        </p>
        <div data-print-actions className="flex flex-wrap items-center gap-2">
          {receipt.balance > 0 && !refunded && (
            <Button variant="secondary" size="sm" onClick={() => onCollect?.()} disabled={busy}>
              <CircleDollarSign className="h-3.5 w-3.5" />
              Record payment
            </Button>
          )}
          {!refunded && (
            <Button variant="outline" size="sm" onClick={() => onRefund?.()} disabled={busy}>
              <RotateCcw className="h-3.5 w-3.5" />
              Refund
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => window.print()} disabled={busy}>
            <Printer className="h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      </div>
    </div>
  )
}
