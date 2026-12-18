import {
  CircleDollarSign,
  PackageCheck,
  PencilLine,
  Printer,
  ShieldExclamationPoint,
  CircleX,
} from 'lucide-react'

import { Button, Thumb } from '@/components/common'
import { GoodsStatusBadge, MoneyStatusBadge, ReceiptBar } from './purchaseMeta'
import { Link } from 'react-router-dom'
import { cn } from '@/utils/cn'
import { formatCurrency, formatDate, formatNumber } from '@/utils/format'
import { lineValue } from '@/utils/purchases'
import { addressHead, statusLabelSp } from '@/utils/suppliers'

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
        : tone === 'warning'
          ? 'text-warning'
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


//  The purchase order as a document. It renders exactly what `buildPurchaseDocument` assembled,
//  no figure is worked out here, so this screen, a print and a later PDF export cannot disagree. 
//  Both clocks appear side by side because a buyer and an accountant read different ones, and where 
//  the history has a gapM units that arrived with no line record, money that predates the register, 
//  a total that does not match its own lines — the gap is printed rather than smoothed over.

export function PurchaseOrder({
  doc,
  onReceive,
  onPay,
  onEdit,
  onCancel,
  onViewMovements,
  busy = false,
}) {
  if (!doc) return null
  const lines = doc.lines ?? []
  const receipts = doc.receipts ?? []
  const payments = doc.payments ?? []
  const supplier = doc.supplier ?? {}
  const stopped = doc.status === 'cancelled'

  return (
    <div data-print-receipt className="space-y-5 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-edge bg-base/40 px-4 py-3">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-mute">Purchase order</p>
          <h3 className="mt-0.5 text-lg font-semibold text-ink">{doc.po}</h3>
          <p className="text-xs text-mute">
            {doc.business ?? 'WAREVO demo business'}
            {doc.reference ? ` · Ref ${doc.reference}` : ''}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <GoodsStatusBadge status={doc.status} />
          <MoneyStatusBadge status={doc.paymentStatus} />
          <ReceiptBar row={doc} className="w-44" />
        </div>
      </div>

      {doc.statusRestated && (
        <p className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/5 px-3 py-2.5 text-xs leading-5 text-warning">
          <ShieldExclamationPoint className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            The history that brought this order called it {doc.claimedStatusLabel}.{' '}
            {formatNumber(doc.receivedUnits)} of {formatNumber(doc.units)} units are counted as
            received, so the register reads <strong>{doc.statusLabel}</strong>, the number wins
            over the word, and the original label is kept rather than overwritten.
          </span>
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Supplier">
          <Link
            to={`/suppliers?supplier=${encodeURIComponent(supplier.name ?? doc.supplier)}`}
            title="Open this supplier's record"
            className="rounded text-ink/90 transition-colors hover:text-teal-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
          >
            {supplier.name ?? doc.supplier}
          </Link>
          {supplier.status && supplier.status !== 'active' && (
            <span className="ml-1 text-[11px] text-warning">
              ({statusLabelSp(supplier.status).toLowerCase()})
            </span>
          )}
        </Field>
        <Field label="Contact">
          {supplier.contact ? `${supplier.contact} · ${supplier.email || 'no email'}` : NOT_RECORDED}
        </Field>
        <Field label="Lead time">
          {supplier.leadTimeDays == null
            ? NOT_RECORDED
            : `${supplier.leadTimeDays} day${supplier.leadTimeDays === 1 ? '' : 's'}`}
        </Field>
        <Field label="Where they are">{addressHead(supplier.address) || NOT_RECORDED}</Field>
        <Field label="Ordered">{doc.date || 'Not dated'}</Field>
        <Field label="Expected">{doc.expected || 'No delivery date'}</Field>
        <Field label="Placed by">{doc.buyer || NOT_RECORDED}</Field>
        <Field label="Recorded by">{doc.recordedBy || NOT_RECORDED}</Field>
        <Field label="Units">{formatNumber(doc.units)}</Field>
        <Field label="Lines">{formatNumber(lines.length)}</Field>
        <Field label="Received">{formatNumber(doc.receivedUnits)}</Field>
        <Field label="Still expected">
          {doc.outstandingUnits > 0 ? formatNumber(doc.outstandingUnits) : 'Nothing'}
        </Field>
      </div>

      <section>
        <h4 className="text-xs font-semibold uppercase tracking-wider text-mute">What was bought</h4>
        <div className="mt-2 overflow-x-auto rounded-lg border border-edge">
          <table className="w-full min-w-[560px] text-left">
            <thead className="bg-base/60 text-[11px] uppercase tracking-wider text-mute">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Item</th>
                <th className="px-4 py-2.5 text-right font-semibold">Qty</th>
                <th className="px-4 py-2.5 text-right font-semibold">Unit cost</th>
                <th className="px-4 py-2.5 text-right font-semibold">Line total</th>
                <th className="px-4 py-2.5 text-right font-semibold">Booked in</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.key ?? `${line.sku}-${line.qty}`} className="border-t border-edge/60">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Thumb name={line.name} category={line.category} src={line.image} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{line.name || line.sku}</p>
                        <p className="text-xs text-mute/70">{line.sku}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right text-ink/85">{formatNumber(line.qty)}</td>
                  <td className="px-4 py-3 text-right text-mute">{formatCurrency(line.cost)}</td>
                  <td className="px-4 py-3 text-right font-medium text-ink/90">
                    {formatCurrency(lineValue(line))}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span
                      className={cn(
                        'font-medium',
                        line.received >= line.qty ? 'text-success' : 'text-ink/80',
                      )}
                    >
                      {formatNumber(line.received)}
                    </span>
                    {line.outstanding > 0 && (
                      <span className="block text-[11px] text-mute/70">
                        {formatNumber(line.outstanding)} short
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {doc.carriedReceived > 0 && (
          <p className="mt-1.5 text-[11px] leading-4 text-mute/70">
            The figures above count only what this register booked line by line.{' '}
            {formatNumber(doc.carriedReceived)} further unit
            {doc.carriedReceived === 1 ? '' : 's'} arrived with no line record, so they are
            counted on the order rather than spread over lines that may never have received
            them.
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <dl className="space-y-1.5 rounded-xl border border-edge bg-base/40 p-3">
          <Money label="Goods" value={doc.subtotal} />
          {doc.discount > 0 && <Money label="Discount" value={-doc.discount} />}
          {doc.freight > 0 && <Money label="Freight" value={doc.freight} />}
          {doc.taxRate > 0 && <Money label={`Tax · ${doc.taxRate}%`} value={doc.tax} />}
          <Money label="Total billed" value={doc.total} strong />
          <Money label="Paid to supplier" value={doc.amountPaid} tone="success" />
          {doc.balance > 0 && (
            <Money
              label={doc.moneyUnrecorded ? 'Balance, money not on file' : 'Owed to supplier'}
              value={doc.balance}
              tone={doc.moneyUnrecorded ? 'warning' : 'danger'}
            />
          )}
          {doc.methodLabel && (
            <p className="pt-1 text-[11px] leading-4 text-mute/70">
              Last payment came by {doc.methodLabel.toLowerCase()}.
            </p>
          )}
          {Math.abs(Number(doc.unreconciled) || 0) > 0.005 && (
            <p className="pt-1 text-[11px] leading-4 text-warning/90">
              The order states {formatCurrency(doc.total)}, its lines add up to a different
              figure, a gap of {formatCurrency(doc.unreconciled)} inherited with the record. The
              billed total is kept.
            </p>
          )}
        </dl>

        <div className="space-y-3">
          <section className="rounded-xl border border-edge bg-base/40 p-3">
            <h4 className="text-[11px] uppercase tracking-wider text-mute">Deliveries booked</h4>
            {receipts.length === 0 ? (
              doc.carriedReceived > 0 ? (
                <p className="mt-1.5 text-xs leading-5 text-warning/90">
                  {formatNumber(doc.carriedReceived)} units are counted as received on this order
                  with no goods-receipt note behind them, they came with the existing history.
                  Deliveries booked here are listed with their own note and movements.
                </p>
              ) : (
                <p className="mt-1.5 text-xs leading-5 text-mute/70">
                  Nothing has been booked in against this order yet.
                </p>
              )
            ) : (
              <ul className="mt-2 space-y-2.5">
                {receipts.map((event) => (
                  <li key={event.id} className="rounded-lg border border-edge/60 bg-card/60 px-3 py-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink/90">
                          {event.grn}
                          <span className="ml-1 font-normal text-mute/70">
                            · {event.date || formatDate(event.at, { dateStyle: 'medium' })}
                          </span>
                        </p>
                        <p className="text-[11px] leading-4 text-mute/70">
                          {(event.lines ?? [])
                            .map((entry) => `${formatNumber(entry.units)} × ${entry.sku}`)
                            .join(', ')}
                          {event.user ? ` · booked by ${event.user}` : ''}
                        </p>
                        {event.note && (
                          <p className="mt-1 text-[11px] leading-4 text-mute/80">{event.note}</p>
                        )}
                      </div>
                      <span className="shrink-0 font-medium text-success">
                        +{formatNumber(event.units)}
                      </span>
                    </div>
                    {(event.refs ?? []).length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {event.refs.map((ref) => (
                          <button
                            key={ref}
                            type="button"
                            onClick={() => onViewMovements?.(ref)}
                            title={`Find ${ref} in the movement ledger`}
                            className="rounded-md border border-edge bg-card px-2 py-0.5 font-mono text-[11px] text-teal-soft transition-colors hover:border-teal/50"
                          >
                            {ref}
                          </button>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-edge bg-base/40 p-3">
            <h4 className="text-[11px] uppercase tracking-wider text-mute">Stock trail</h4>
            {doc.audited ? (
              doc.movements.length > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {doc.movements.map((ref) => (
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
                    One inbound movement per line received, the on-hand figures moved with them.
                  </p>
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-mute/70">
                  No stock has been booked in on this order, so there are no movements yet.
                </p>
              )
            ) : (
              <p className="mt-1.5 text-xs leading-5 text-warning/90">
                These units were counted into stock before the movement ledger existed, so there
                is no audit row to point at. Deliveries booked from here on are tied to their
                movements.
              </p>
            )}
          </section>

          <section className="rounded-xl border border-edge bg-base/40 p-3">
            <h4 className="text-[11px] uppercase tracking-wider text-mute">Payments recorded</h4>
            {payments.length === 0 ? (
              <p className="mt-1.5 text-xs leading-5 text-mute/70">
                {doc.amountPaid > 0
                  ? `${formatCurrency(doc.amountPaid)} is carried from before this module recorded it, with no payment entry behind it.`
                  : doc.moneyUnrecorded
                    ? 'Nothing is on file about what was paid on this order, the money history predates this register.'
                    : 'No payment has been booked against this order.'}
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
                        {entry.method ? ` · ${entry.method}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 font-medium text-success">
                      {formatCurrency(entry.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {stopped && (
            <section className="rounded-xl border border-danger/40 bg-danger/5 p-3">
              <h4 className="text-[11px] uppercase tracking-wider text-danger">Cancelled</h4>
              <p className="mt-1.5 text-xs leading-5 text-ink/85">
                {doc.cancelledAt
                  ? `${formatDate(doc.cancelledAt, { dateStyle: 'medium', timeStyle: 'short' })}, `
                  : ''}
                {doc.cancelReason || 'No reason was recorded on the existing history.'}
              </p>
            </section>
          )}

          {doc.note && (
            <section className="rounded-xl border border-edge bg-base/40 p-3">
              <h4 className="text-[11px] uppercase tracking-wider text-mute">Note</h4>
              <p className="mt-1.5 text-xs leading-5 text-ink/85">{doc.note}</p>
            </section>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-edge pt-3">
        <p className="flex items-center gap-2 text-xs leading-5 text-mute/70">
          <CircleDollarSign className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {doc.footer}
        </p>
        <div data-print-actions className="flex flex-wrap items-center gap-2">
          {doc.canReceive && (
            <Button size="sm" onClick={() => onReceive?.()} disabled={busy}>
              <PackageCheck className="h-3.5 w-3.5" />
              Book delivery
            </Button>
          )}
          {doc.balance > 0 && !stopped && (
            <Button variant="secondary" size="sm" onClick={() => onPay?.()} disabled={busy}>
              <CircleDollarSign className="h-3.5 w-3.5" />
              Record payment
            </Button>
          )}
          {!stopped && doc.receivedUnits <= 0 && (
            <Button variant="outline" size="sm" onClick={() => onEdit?.()} disabled={busy}>
              <PencilLine className="h-3.5 w-3.5" />
              Edit lines
            </Button>
          )}
          {!stopped && doc.status !== 'received' && (
            <Button variant="ghost" size="sm" onClick={() => onCancel?.()} disabled={busy}>
              <CircleX className="h-3.5 w-3.5" />
              Cancel order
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
