import { Input, Select, Textarea } from '@/components/common'
import { MoneyStatusBadge } from './purchaseMeta'
import { formatCurrency, formatNumber } from '@/utils/format'
import { PAYMENT_METHOD_LIST, paymentLabel } from '@/utils/sales'
import { moneyState } from '@/utils/purchases'


//  Paying the supplier.

//  The amount arrives pre-filled with what the register believes is owed, because that is
//  nearly always the answer. The status beside it is derived from the arithmetic rather than
//  chosen, so an order settles the moment the instalments cover the total and there is no
//  Paid' checkbox for someone to tick early. Nothing here talks to a payment provider — this
//  writes down what the business says it paid.
export function PaySupplierForm({
  formId = 'pay-form',
  row,
  values,
  errors = {},
  onChange,
  onSubmit,
  busy = false,
}) {
  if (!row) return null
  const amount = Number(values.amount) || 0
  const after = moneyState({
    total: row.total,
    amountPaid: row.amountPaid + amount,
    baseline: row.moneyBaseline ?? 'recorded',
  })

  return (
    <form id={formId} onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-3 gap-3 rounded-xl border border-edge bg-base/40 p-3 text-sm">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-mute">Billed</p>
          <p className="mt-0.5 font-medium text-ink">{formatCurrency(row.total)}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-mute">Paid on file</p>
          <p className="mt-0.5 font-medium text-success">{formatCurrency(row.amountPaid)}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-mute">Outstanding</p>
          <p className="mt-0.5 font-medium text-danger">{formatCurrency(row.balance)}</p>
        </div>
      </div>

      {row.paymentStatus === 'unrecorded' && (
        <p className="rounded-xl border border-warning/40 bg-warning/5 px-3 py-2.5 text-xs leading-5 text-warning">
          The history that brought {row.po} states a total and nothing about payments, so the
          money position is not on file rather than unpaid. Book what the supplier has actually
          been paid; once the whole {formatCurrency(row.total)} is on the record, this order
          reads as settled normally.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Amount paid"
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
          label="How it was paid"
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
        <Input
          label="Supplier invoice reference"
          value={values.reference}
          onChange={(event) => onChange('reference', event.target.value.toUpperCase())}
          error={errors.reference}
          placeholder="Optional"
          hint="Must not repeat a reference already on another order"
          disabled={busy}
        />
        <div className="flex items-end">
          <p className="text-xs leading-5 text-mute/70">
            {row.method
              ? `Last payment on this order came by ${paymentLabel(row.method)}.`
              : 'No method has been recorded on this order yet.'}
          </p>
        </div>
      </div>

      <Textarea
        label="Note"
        value={values.note}
        onChange={(event) => onChange('note', event.target.value)}
        error={errors.note}
        rows={2}
        placeholder="Bank transfer id, who authorised it…"
        disabled={busy}
      />

      <div className="flex items-center justify-between gap-3 rounded-xl border border-edge bg-base/40 px-3 py-2.5">
        <p className="text-xs text-mute">
          {amount > 0
            ? `After this payment, ${formatCurrency(after.balance)} remains owed on ${row.po}.`
            : 'Enter what was paid to see the order move.'}
        </p>
        <MoneyStatusBadge status={amount > 0 ? after.status : row.paymentStatus} />
      </div>
    </form>
  )
}

/**
 * Stopping an order, with a reason.
 *
 * The reason is mandatory — a cancellation without one is not an audit trail — and the sheet
 * states what the cancel will and will not do before it happens: units that have already
 * landed stay on the shelf and in the ledger (reversing stock that is physically in the
 * building would make the on-hand figure a lie), the rest stops being expected, and the debt
 * for what did arrive stands until it is paid.
 */
export function CancelOrderForm({
  formId = 'cancel-form',
  row,
  values,
  errors = {},
  onChange,
  onSubmit,
  busy = false,
}) {
  if (!row) return null
  const landed = Math.trunc(Number(row.receivedUnits) || 0)
  const expected = Math.trunc(Number(row.outstandingUnits) || 0)

  return (
    <form id={formId} onSubmit={onSubmit} className="space-y-4">
      <p className="rounded-xl border border-danger/40 bg-danger/5 px-3 py-2.5 text-xs leading-5 text-ink/85">
        {row.po} is not deleted. The lines, the receipts and the movements behind them stay
        exactly as they were posted, and the order is marked cancelled.
      </p>

      <dl className="space-y-1.5 rounded-xl border border-edge bg-base/40 p-3 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-mute">Units that stop being expected</dt>
          <dd className="font-medium text-warning">
            {expected > 0 ? formatNumber(expected) : 'None, everything had arrived'}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-mute">Units staying on the shelf</dt>
          <dd className={landed > 0 ? 'font-medium text-ink/85' : 'font-medium text-mute/60'}>
            {landed > 0 ? `${formatNumber(landed)} already received` : 'Nothing received yet'}
          </dd>
        </div>
        {row.balance > 0 && (
          <div className="flex justify-between gap-4">
            <dt className="text-mute">Still owed to {row.supplier}</dt>
            <dd className="font-medium text-danger">
              {row.paymentStatus === 'unrecorded'
                ? `${formatCurrency(row.balance)}, money not on file`
                : formatCurrency(row.balance)}
            </dd>
          </div>
        )}
        {landed > 0 && (
          <p className="pt-1 text-[11px] leading-4 text-mute/70">
            Sending received goods back to a supplier is a stock return, which is its own
            record with its own reason, cancelling does not move them off the shelf.
          </p>
        )}
      </dl>

      <Textarea
        label="Reason"
        value={values.reason}
        onChange={(event) => onChange('reason', event.target.value)}
        error={errors.reason}
        rows={2}
        placeholder="Supplier could not deliver, duplicate order, specification changed…"
        hint="Kept on the order for the audit trail"
        disabled={busy}
      />
    </form>
  )
}
