import { Input, Select, Textarea, Toggle } from '@/components/common'
import { PaymentStatusBadge } from './saleMeta'
import { cn } from '@/utils/cn'
import { formatCurrency, formatNumber } from '@/utils/format'
import { PAYMENT_METHOD_LIST, balanceOf, statusOf } from '@/utils/sales'


export function PaymentForm({
  formId = 'payment-form',
  row,
  values,
  errors = {},
  onChange,
  onSubmit,
  busy = false,
}) {
  if (!row) return null
  const amount = Number(values.amount) || 0
  const after = balanceOf({ total: row.total, amountPaid: row.amountPaid + amount })
  const nextStatus = statusOf({ total: row.total, amountPaid: row.amountPaid + amount })

  return (
    <form id={formId} onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-3 gap-3 rounded-xl border border-edge bg-base/40 p-3 text-sm">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-mute">Total</p>
          <p className="mt-0.5 font-medium text-ink">{formatCurrency(row.total)}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-mute">Collected</p>
          <p className="mt-0.5 font-medium text-success">{formatCurrency(row.amountPaid)}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-mute">Outstanding</p>
          <p className="mt-0.5 font-medium text-danger">{formatCurrency(row.balance)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Amount received"
          type="number"
          min="0.01"
          max={row.balance}
          step="0.01"
          value={values.amount}
          onChange={(event) => onChange('amount', event.target.value)}
          error={errors.amount}
          placeholder={formatCurrency(row.balance)}
          hint={`Cannot exceed the ${formatCurrency(row.balance)} still owed`}
          disabled={busy}
        />
        <Select
          label="How it arrived"
          value={values.method}
          onChange={(event) => onChange('method', event.target.value)}
          error={errors.method}
          hint="Recorded for the books, no payment is processed"
          disabled={busy}
        >
          {PAYMENT_METHOD_LIST.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </div>

      <Textarea
        label="Note"
        value={values.note}
        onChange={(event) => onChange('note', event.target.value)}
        error={errors.note}
        rows={2}
        placeholder="Bank reference, who handed it over…"
        disabled={busy}
      />

      <div className="flex items-center justify-between gap-3 rounded-xl border border-edge bg-base/40 px-3 py-2.5">
        <p className="text-xs text-mute">
          {amount > 0
            ? `After this payment, ${formatCurrency(after)} remains outstanding.`
            : 'Enter what arrived to see the invoice move.'}
        </p>
        <PaymentStatusBadge status={nextStatus} />
      </div>
    </form>
  )
}


//  Cancelling an invoice. The reason is mandatory, a refund without one is not an
//  audit trail — and the dialog states what the refund will do before it happens: how
//  much goes back, how much is written off because it never arrived, and how many
//  units the ledger will take back onto the shelf.
 
export function RefundForm({
  formId = 'refund-form',
  row,
  values,
  errors = {},
  onChange,
  skipped = 0,
  onSubmit,
  busy = false,
}) {
  if (!row) return null
  const restock = values.restock !== false

  return (
    <form id={formId} onSubmit={onSubmit} className="space-y-4">
      <p className="rounded-xl border border-danger/40 bg-danger/5 px-3 py-2.5 text-xs leading-5 text-ink/85">
        {row.invoice} is not edited or deleted. It keeps its lines and its original stock
        movements, and is marked refunded; the units come back as new return entries.
      </p>

      <dl className="space-y-1.5 rounded-xl border border-edge bg-base/40 p-3 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-mute">Returned to the customer</dt>
          <dd className="font-medium text-danger">{formatCurrency(row.amountPaid)}</dd>
        </div>
        {row.balance > 0 && (
          <div className="flex justify-between gap-4">
            <dt className="text-mute">Written off, never collected</dt>
            <dd className="font-medium text-warning">{formatCurrency(row.balance)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-4">
          <dt className="text-mute">Units back on the shelf</dt>
          <dd className={cn('font-medium', restock ? 'text-success' : 'text-mute/60')}>
            {restock ? formatNumber(row.units) : '0, staying issued'}
          </dd>
        </div>
        {restock && skipped > 0 && (
          <p className="pt-1 text-[11px] leading-4 text-warning/90">
            {formatNumber(skipped)} line{skipped === 1 ? '' : 's'} name a product that is no
            longer in the catalog, so those units cannot be returned to a shelf. The refund
            still records the money and the invoice.
          </p>
        )}
      </dl>

      <Toggle
        label="Return the units to stock"
        description="Posts a 'Returned Stock' movement per line, referencing this invoice."
        checked={restock}
        onChange={(next) => onChange('restock', next)}
        disabled={busy}
      />

      <Textarea
        label="Reason"
        value={values.reason}
        onChange={(event) => onChange('reason', event.target.value)}
        error={errors.reason}
        rows={2}
        placeholder="Goods damaged in delivery, wrong item dispatched, customer changed mind…"
        disabled={busy}
      />
    </form>
  )
}
