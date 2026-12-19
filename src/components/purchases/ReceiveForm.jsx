import { CheckCheck, Eraser } from 'lucide-react'

import { Button, Input, Textarea } from '@/components/common'
import { cn } from '@/utils/cn'
import { formatNumber } from '@/utils/format'
import { outstandingAllocation, receiptPlan } from '@/services/purchasesService'


//  Booking a delivery, the only form in the app that puts stock on the shelf.
 
//  It is built around the remainder rather than the order: every line shows what the receipt
//  ledger has already booked and how much of that line can still come in, so a second copy of
//  the same crate has nowhere to be typed. The numbers below come from `receiptPlan`, the same
//  helper the write runs, so what the counter sees as it fills the form is what lands.
 
//  Where an order arrived with units counted at order level only — the demo history stores one
//  number per order and no line split — the form says so and refuses to guess. Those units are
//  subtracted from what is outstanding, so booking everything still expected cannot double them.
//
//  `liveRegister` changes one promise. Against the table the delivery is booked by
//  receive_purchase(), which posts each movement through post_stock_movement() — a function
//  with no timestamp argument at all — so the ledger dates a delivery the moment it is written
//  and a back-dated note cannot be filed. The date is shown as today's and locked rather than
//  left editable and then ignored, and the hint says why.
 
export function ReceiveForm({
  formId = 'receive-form',
  row,
  values,
  errors = {},
  onChange,
  onUnitChange,
  onSubmit,
  liveRegister = false,
  busy = false,
}) {
  if (!row) return null

  const { plan, total, headroom } = receiptPlan(row, { units: values.units ?? {} })
  const carrying = Math.trunc(Number(row.carriedReceived) || 0)
  const lines = row.lines ?? []
  const after = Math.max(0, headroom - total)

  // The fill button uses the service's own allocation, so the form cannot offer a split the
  // write would refuse.
  const fill = () => {
    const units = outstandingAllocation(row)
    Object.entries(units).forEach(([key, quantity]) => onUnitChange(key, String(quantity)))
  }
  const clear = () =>
    lines.forEach((line) => onUnitChange(line.key, ''))

  const filled = Object.values(values.units ?? {}).some((entry) => Number(entry) > 0)

  return (
    <form id={formId} onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-3 gap-3 rounded-xl border border-edge bg-base/40 p-3 text-sm">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-mute">Ordered</p>
          <p className="mt-0.5 font-medium text-ink">{formatNumber(row.units)}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-mute">Already in stock</p>
          <p className="mt-0.5 font-medium text-success">{formatNumber(row.receivedUnits)}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-mute">Still expected</p>
          <p className="mt-0.5 font-medium text-warning">{formatNumber(headroom)}</p>
        </div>
      </div>

      {carrying > 0 && (
        <p className="rounded-xl border border-warning/40 bg-warning/5 px-3 py-2.5 text-xs leading-5 text-warning">
          {formatNumber(carrying)} of these units are on the register as received but carry
          no line record, the history that brought them stored one count per order, not a
          split. They are already counted, so they are subtracted from what this form will
          book; only what is still outstanding can come in, and nothing here can double them.
        </p>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-mute">
            What arrived on this delivery
          </h3>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" type="button" onClick={clear} disabled={busy || !filled}>
              <Eraser className="h-3.5 w-3.5" />
              Clear
            </Button>
            <Button variant="secondary" size="sm" type="button" onClick={fill} disabled={busy}>
              <CheckCheck className="h-3.5 w-3.5" />
              Everything outstanding
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-edge">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="bg-base/60 text-[11px] uppercase tracking-wider text-mute">
              <tr>
                <th className="px-3 py-2.5 text-left font-semibold">Line</th>
                <th className="px-3 py-2.5 text-right font-semibold">Ordered</th>
                <th className="px-3 py-2.5 text-right font-semibold">Booked in</th>
                <th className="px-3 py-2.5 text-right font-semibold">Can still land</th>
                <th className="px-3 py-2.5 text-right font-semibold">This delivery</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => {
                const cap = Math.max(0, Math.trunc(Number(line.qty) || 0) - Math.trunc(Number(line.received) || 0))
                const entry = plan.find((item) => item.key === line.key)
                const lineError = errors[`${line.key}.units`]
                return (
                  <tr key={line.key} className="border-t border-edge/60 align-top">
                    <td className="px-3 py-2.5">
                      <p className="truncate font-medium text-ink/90">{line.name || line.sku}</p>
                      <p className="text-xs text-mute/70">
                        {line.sku}
                        {cap === 0 ? ' · complete' : ''}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-right text-mute">{formatNumber(line.qty)}</td>
                    <td className="px-3 py-2.5 text-right text-ink/80">
                      {formatNumber(line.received)}
                      {entry && entry.units > 0 && (
                        <span className="block text-[11px] text-success">
                          → {formatNumber(Number(line.received) + entry.units)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right text-mute/70">{formatNumber(cap)}</td>
                    <td className="px-3 py-2.5 text-right">
                      <Input
                        aria-label={`Units of ${line.sku} on this delivery`}
                        type="number"
                        min="0"
                        max={cap}
                        step="1"
                        inputMode="numeric"
                        value={values.units?.[line.key] ?? ''}
                        onChange={(event) => onUnitChange(line.key, event.target.value)}
                        error={lineError}
                        placeholder="0"
                        className="ml-auto w-24 text-right"
                        disabled={busy || cap === 0}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {(errors.units ?? errors.lines) && (
          <p className="text-xs text-danger">{errors.lines ?? errors.units}</p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Goods-receipt note"
          value={values.grn}
          onChange={(event) => onChange('grn', event.target.value.toUpperCase())}
          error={errors.grn}
          placeholder="GRN-… "
          hint="Blank lets the register number it. It must not repeat a note already on this order"
          disabled={busy}
        />
        <Input
          label="Date the goods arrived"
          type="date"
          value={values.receivedAt}
          onChange={(event) => onChange('receivedAt', event.target.value)}
          error={errors.receivedAt}
          hint={
            liveRegister
              ? 'Booked today: the ledger dates a delivery when it is written, so one entered a day late is filed a day late'
              : 'Back-dating is allowed, a note can be entered a day late'
          }
          disabled={busy || liveRegister}
        />
      </div>

      <Textarea
        label="Delivery note"
        value={values.note}
        onChange={(event) => onChange('note', event.target.value)}
        error={errors.note}
        rows={2}
        placeholder="Carrier, pallet count, short shipment…"
        disabled={busy}
      />

      <div
        className={cn(
          'rounded-xl border px-3 py-2.5 text-xs leading-5',
          total > 0
            ? 'border-teal/40 bg-teal/5 text-ink/85'
            : 'border-edge bg-base/40 text-mute',
        )}
      >
        {total > 0 ? (
          <>
            <span className="font-medium">
              {formatNumber(total)} unit{total === 1 ? '' : 's'} onto the shelf
            </span>{' '}
            across {formatNumber(plan.length)} line{plan.length === 1 ? '' : 's'}, in{' '}
            {formatNumber(plan.length)} stock movement{plan.length === 1 ? '' : 's'}
            {plan.length === 1 ? '' : 's'}
            {after > 0
              ? `, ${formatNumber(after)} unit${after === 1 ? '' : 's'} will still be expected afterwards, so the order reads partially received.`
              : ', that completes the order, and the status moves on its own.'}
          </>
        ) : (
          'Enter what arrived to see what will be booked. Nothing is written until the delivery is saved.'
        )}
      </div>

      <p className="rounded-xl border border-edge/60 bg-base/40 px-3 py-2.5 text-xs leading-5 text-mute">
        The movements and the receipt are written together: if any line cannot be posted, the
        whole delivery is refused and no quantity changes. Marking this order received a second
        time finds nothing outstanding and is rejected rather than counted again.
      </p>
    </form>
  )
}
