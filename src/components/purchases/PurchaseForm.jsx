import { Plus, Trash2 } from 'lucide-react'

import { Button, Input, Select, Textarea } from '@/components/common'
import { MoneyStatusBadge } from './purchaseMeta'
import { previewPurchase } from '@/services/purchasesService'
import { cn } from '@/utils/cn'
import { formatCurrency, formatNumber } from '@/utils/format'
import { PAYMENT_METHOD_LIST } from '@/utils/sales'
import { lineValue, moneyState } from '@/utils/purchases'
import { canOrderFrom, leadTimeLabel, statusLabelSp } from '@/utils/suppliers'

const PLANTING = [
  {
    value: 'ordered',
    label: 'Place with the supplier',
    hint: 'The order is live from today: it counts as committed spend and can take deliveries.',
  },
  {
    value: 'draft',
    label: 'Keep as a draft',
    hint: 'Nothing has been promised yet. A draft owes the supplier nothing and books no stock.',
  },
]


//   New purchase order / edit form.
 
//  Presentational: the page owns the values, the field errors and the submit. Every figure in
//  the panel on the right comes from `previewPurchase`, the same totals helper the write runs
//  over the same lines, so the number typed and the number filed cannot disagree.
 
//  Two things are deliberately absent. There is no status dropdown — `received` and `partial`
//  fall out of the receipt ledger, and letting a form pick them is exactly how a repeated
//  status update ends up double-counting stock. And in edit mode there is no money field: a
//  deposit is a payment event already on the ledger, so re-typing it here would book it twice.
//
//  `dealLocked` is the third shape of the same idea. Once an order has gone to the supplier its
//  lines, its supplier and its terms are the agreement, not a draft being tidied, and the
//  workspace refuses an edit that re-cuts them. They are shown read-only rather than hidden, so
//  the buyer can see what the order says while correcting the date it is expected on.
 
export function PurchaseForm({
  formId = 'purchase-form',
  mode = 'new',
  values,
  errors = {},
  onChange,
  onLineChange,
  onAddLine,
  onRemoveLine,
  onSubmit,
  products = [],
  suppliers = [],
  nextPo,
  recordedBy,
  dealLocked = false,
  busy = false,
}) {
  const preview = previewPurchase(values)
  const byId = new Map(products.map((product) => [String(product.id), product]))
  const placing = values.place !== 'draft'
  const deposit = moneyState({ total: preview.total, amountPaid: values.amountPaid })
  const chosen = suppliers.find(
    (supplier) => supplier.name === String(values.supplier ?? '').trim(),
  )

  const set = (key) => (event) => onChange(key, event.target.value)

  const pickProduct = (line) => (event) => {
    const product = products.find((row) => String(row.id) === event.target.value)
    onLineChange(line.key, 'productId', event.target.value)
    if (!product) return
    // The catalog's cost price is the starting quote, not a verdict: the buyer types what
    // the supplier actually charged, and two lines of one SKU at two costs is a real quote.
    onLineChange(line.key, 'sku', product.sku)
    onLineChange(line.key, 'name', product.name)
    onLineChange(line.key, 'category', product.category)
    onLineChange(line.key, 'cost', String(product.costPrice))
  }

  return (
    <form id={formId} onSubmit={onSubmit} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-edge bg-base/40 px-3 py-2.5">
        <p className="text-xs text-mute">
          {mode === 'new' ? (
            <>
              <span className="font-medium text-ink/85">{nextPo ?? 'the next PO number'}</span>{' '}
              is issued when the order is saved.
            </>
          ) : dealLocked ? (
            'The delivery date, the reference and the note can be corrected. The lines, the supplier and the terms are what was agreed with them.'
          ) : (
            'Saving re-lines this order, no stock has landed against it yet.'
          )}
        </p>
        <p className="text-xs text-mute/80">
          Buyer <span className="text-ink/85">{recordedBy || 'the signed-in user'}</span>
        </p>
      </div>

      {/* Supplier and the dates the register watches */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="min-w-0">
          <Select
            label="Supplier"
            value={values.supplier}
            onChange={set('supplier')}
            error={errors.supplier}
            hint={
              chosen
                ? [
                    leadTimeLabel(chosen.leadTimeDays),
                    chosen.ordersHeld
                      ? `${formatNumber(chosen.ordersHeld)} placed order${chosen.ordersHeld === 1 ? '' : 's'}${
                          chosen.unitsAwaiting
                            ? ` · ${formatNumber(chosen.unitsAwaiting)} unit${chosen.unitsAwaiting === 1 ? '' : 's'} still with them`
                            : ' · nothing outstanding'
                        }`
                      : 'no order placed with them yet',
                    canOrderFrom(chosen)
                      ? ''
                      : `${statusLabelSp(chosen.status).toLowerCase()} on the supplier master`,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : 'Who this order goes to'
            }
            disabled={busy || dealLocked}
          >
            <option value="">Select a supplier…</option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.name}>
                {supplier.name}, {leadTimeLabel(supplier.leadTimeDays)}
                {canOrderFrom(supplier) ? '' : ` (${statusLabelSp(supplier.status).toLowerCase()})`}
              </option>
            ))}
          </Select>
          {/* Contact stays as text rather than a link: the record is a navigation away
              from an order half-typed, and the picker only needs to answer "can I reach
              them". The purchase sheet carries the link to the full record. */}
          {chosen && (
            <p className="mt-1.5 truncate text-[11px] text-mute/70">
              {chosen.contact?.trim() ? `${chosen.contact} · ` : ''}
              {chosen.email || chosen.phone || 'no email or phone on file'}
              {chosen.businessName?.trim() ? ` · ${chosen.businessName}` : ''}
            </p>
          )}
        </div>
        <Input
          label="Expected delivery"
          type="date"
          value={values.expected}
          onChange={set('expected')}
          error={errors.expected}
          hint="Optional, what the late-delivery watch reads"
          disabled={busy}
        />
        <Input
          label="Supplier reference"
          value={values.reference}
          onChange={(event) => onChange('reference', event.target.value.toUpperCase())}
          error={errors.reference}
          placeholder="Quote or invoice number"
          hint="Must not repeat a reference already on an order"
          disabled={busy}
        />
      </section>

      {/* Lines */}
      <section>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-mute">Products</h3>
          <Button
            variant="secondary"
            size="sm"
            type="button"
            onClick={() => onAddLine?.()}
            disabled={busy || dealLocked}
          >
            <Plus className="h-3.5 w-3.5" />
            Add product
          </Button>
        </div>

        <div className="mt-2 space-y-2">
          <div className="hidden grid-cols-[minmax(0,1fr)_5.5rem_7rem_7rem_2.25rem] gap-2 px-1 text-[11px] uppercase tracking-wider text-mute/60 sm:grid">
            <span>Product</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Unit cost</span>
            <span className="text-right">Line total</span>
            <span aria-hidden="true" />
          </div>

          {(values.lines ?? []).map((line, index) => {
            const product = byId.get(String(line.productId))
            const lineError = errors[`${line.key}.sku`]
            const qtyError = errors[`${line.key}.qty`]
            const costError = errors[`${line.key}.cost`]
            const units = Math.trunc(Number(line.qty) || 0)
            const below = product ? product.quantity < product.reorderPoint : false
            return (
              <div key={line.key} className="space-y-1">
                <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[minmax(0,1fr)_5.5rem_7rem_7rem_2.25rem]">
                  <div className="min-w-0">
                    <Select
                      aria-label={`Product on line ${index + 1}`}
                      value={String(line.productId ?? '')}
                      onChange={pickProduct(line)}
                      error={lineError}
                      disabled={busy || dealLocked}
                    >
                      <option value="">Select a product…</option>
                      {products.map((row) => (
                        <option key={row.id} value={String(row.id)}>
                          {row.sku}, {row.name} ({formatNumber(row.quantity)} on hand)
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="min-w-0">
                    <Input
                      aria-label={`Quantity for ${line.sku || `line ${index + 1}`}`}
                      type="number"
                      min="1"
                      step="1"
                      inputMode="numeric"
                      value={line.qty}
                      onChange={(event) => onLineChange(line.key, 'qty', event.target.value)}
                      error={qtyError}
                      placeholder="0"
                      className="text-right"
                      disabled={busy || dealLocked}
                    />
                  </div>
                  <div className="min-w-0">
                    <Input
                      aria-label={`Unit cost for ${line.sku || `line ${index + 1}`}`}
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.cost}
                      onChange={(event) => onLineChange(line.key, 'cost', event.target.value)}
                      error={costError}
                      placeholder="0.00"
                      className="text-right"
                      disabled={busy || dealLocked}
                    />
                  </div>
                  <p className="pt-2 text-right text-sm font-medium text-ink/90">
                    {formatCurrency(lineValue(line))}
                  </p>
                  <button
                    type="button"
                    onClick={() => onRemoveLine?.(line.key)}
                    disabled={busy || dealLocked || (values.lines ?? []).length === 1}
                    aria-label={`Remove line ${index + 1}`}
                    className="mt-1.5 rounded-lg p-1.5 text-mute/70 transition-colors hover:bg-danger/10 hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                {product && !qtyError && (
                  <p className={cn('px-1 text-[11px] leading-4', below ? 'text-warning' : 'text-mute/60')}>
                    {below &&
                      `${formatNumber(product.quantity)} on hand against a reorder point of ${formatNumber(product.reorderPoint)}, `}
                    {placing
                      ? `lands at ${formatNumber(product.quantity + units)} once this order is received.`
                      : `would land at ${formatNumber(product.quantity + units)} if this draft is placed and received.`}
                  </p>
                )}
              </div>
            )
          })}
        </div>

        {errors.lines && <p className="mt-2 text-xs text-danger">{errors.lines}</p>}
        {dealLocked && !errors.lines && (
          <p className="mt-2 text-xs text-mute/70">
            These are the lines {values.supplier || 'the supplier'} was given. To change what is
            ordered, cancel this order and raise a new one — a cancelled order keeps its receipts,
            so what has already arrived stays on the shelf.
          </p>
        )}
      </section>

      {/* Freight, discount, tax — and the state of the document */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto]">
        <div className="space-y-4">
          {/* md, not sm: at 640px the money panel already takes 15rem of the dialog,
              and three number boxes in what remains would crush their labels. */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Input
              label="Freight"
              type="number"
              min="0"
              step="0.01"
              value={values.freight}
              onChange={set('freight')}
              error={errors.freight}
              placeholder="0.00"
              hint="Part of what the goods cost"
              disabled={busy || dealLocked}
            />
            <Input
              label="Discount"
              type="number"
              min="0"
              step="0.01"
              value={values.discount}
              onChange={set('discount')}
              error={errors.discount}
              placeholder="0.00"
              hint="Off the goods only"
              disabled={busy || dealLocked}
            />
            <Input
              label="Tax rate (%)"
              type="number"
              min="0"
              step="0.01"
              value={values.taxRate}
              onChange={set('taxRate')}
              error={errors.taxRate}
              placeholder="0"
              hint="On goods plus freight"
              disabled={busy || dealLocked}
            />
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-mute">
              What happens on save
            </h3>
            <div
              role="radiogroup"
              aria-label="Order state"
              className={cn('mt-2 grid gap-2 sm:grid-cols-2', busy && 'pointer-events-none opacity-60')}
            >
              {PLANTING.map((option) => {
                const active = (values.place ?? 'ordered') === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChange('place', option.value)}
                    title={option.hint}
                    className={cn(
                      'rounded-xl border px-3 py-2 text-left text-sm transition-colors',
                      active
                        ? 'border-teal/60 bg-teal/10 text-ink'
                        : 'border-edge bg-base/40 text-mute hover:border-teal/40 hover:text-ink',
                    )}
                  >
                    <span className="font-medium">{option.label}</span>
                    <span className="mt-0.5 block text-[11px] leading-4 text-mute/70">
                      {option.hint}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {mode === 'new' ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Deposit paid"
                type="number"
                min="0"
                step="0.01"
                value={values.amountPaid}
                onChange={set('amountPaid')}
                error={errors.amountPaid}
                placeholder={formatCurrency(preview.total)}
                hint="Leave blank if nothing has left the till yet"
                disabled={busy}
              />
              <Select
                label="How it was paid"
                value={values.method}
                onChange={set('method')}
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
          ) : (
            <p className="rounded-xl border border-edge/60 bg-base/40 px-3 py-2.5 text-xs leading-5 text-mute">
              Money already paid to this supplier stays where it was booked, on the payment
              ledger. Record further payments from the order sheet rather than editing them
              into the lines.
            </p>
          )}
        </div>

        <dl className="min-w-[15rem] space-y-1.5 rounded-xl border border-edge bg-base/40 p-3 text-sm">
          <Row label={`Goods · ${formatNumber(preview.units)} units, ${preview.skus} SKU${preview.skus === 1 ? '' : 's'}`} value={preview.subtotal} />
          {preview.discount > 0 && <Row label="Discount" value={-preview.discount} />}
          {preview.freight > 0 && <Row label="Freight" value={preview.freight} />}
          {preview.taxRate > 0 && <Row label={`Tax · ${preview.taxRate}%`} value={preview.tax} />}
          <div className="flex items-baseline justify-between gap-4 border-t border-edge pt-2 text-base font-semibold text-ink">
            <dt>Total</dt>
            <dd>{formatCurrency(preview.total)}</dd>
          </div>
          {mode === 'new' && deposit.amountPaid > 0 && (
            <>
              <Row label="Paid now" value={deposit.amountPaid} tone="success" />
              <Row label={placing ? 'Balance owed' : 'Balance once placed'} value={deposit.balance} tone="danger" />
            </>
          )}
          <div className="flex items-center justify-between gap-4 border-t border-edge pt-2">
            <dt className="text-xs text-mute">Payment status</dt>
            <dd>
              {preview.total > 0 ? (
                <MoneyStatusBadge status={deposit.status} />
              ) : (
                <span className="text-xs text-mute/60">Nothing ordered yet</span>
              )}
            </dd>
          </div>
          <p className="pt-1 text-[11px] leading-4 text-mute/60">
            Both clocks are derived, the totals from the lines, the money from what is
            recorded. Neither is typed in.
          </p>
        </dl>
      </section>

      <Textarea
        label="Note"
        value={values.note}
        onChange={set('note')}
        error={errors.note}
        rows={2}
        placeholder="Packaging, delivery window, payment terms…"
        disabled={busy}
      />

      {errors.po && (
        <p className="rounded-xl border border-danger/40 bg-danger/5 px-3 py-2.5 text-xs leading-5 text-danger">
          {errors.po}
        </p>
      )}

      <p className="rounded-xl border border-edge/60 bg-base/40 px-3 py-2.5 text-xs leading-5 text-mute">
        Saving writes the order and moves nothing. Stock goes up when a delivery is booked
        in, which posts the movements, so re-saving this document cannot put the same crate
        on the shelf twice.{' '}
        <span className="text-mute/70">No payment is processed by this system.</span>
      </p>
    </form>
  )
}

function Row({ label, value, tone }) {
  const toneClass =
    tone === 'danger'
      ? 'text-danger'
      : tone === 'success'
        ? 'text-success'
        : tone === 'teal'
          ? 'text-teal-soft'
          : 'text-ink/85'
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-mute">{label}</dt>
      <dd className={cn('font-medium', toneClass)}>{formatCurrency(value)}</dd>
    </div>
  )
}
