import { Plus, Trash2 } from 'lucide-react'

import { Button, Input, Select, Textarea } from '@/components/common'
import { PaymentStatusBadge, methodIcon } from './saleMeta'
import { previewSale } from '@/services/salesService'
import { cn } from '@/utils/cn'
import { formatCurrency, formatNumber } from '@/utils/format'
import {
  PAYMENT_METHOD_LIST,
  SALE_CHANNELS,
  WALK_IN_CUSTOMER,
  demandBySku,
  lineTotal,
} from '@/utils/sales'


//  New-sale form.
 
//   Presentational: the page owns the values, the field errors and the submit. The
//  money picture comes from `previewSale`, the same helper the write runs, so what
//  the counter sees while typing is arithmetically what the invoice will carry — a
//  subtotal is never added up twice in two places.

//  The stock guard below is a courtesy, not the rule. It reads the live catalog the
//  service loaded and warns while the order is being built; `createSale` still asks
//  the ledger, which plans every line against the running balance and refuses the
//  whole order if one line will not fit.
 
export function SaleForm({
  formId = 'sale-form',
  values,
  errors = {},
  onChange,
  onLineChange,
  onAddLine,
  onRemoveLine,
  onSubmit,
  products = [],
  customers = [],
  nextInvoice,
  recordedBy,
  busy = false,
}) {
  const preview = previewSale(values)
  const byId = new Map(products.map((product) => [String(product.id), product]))
  // Two lines of one SKU are checked together, because the shelf has what it has.
  const demand = demandBySku(values.lines ?? [])
  const short = [...demand.entries()].filter(([sku, units]) => {
    const product = products.find((row) => String(row.sku).toUpperCase() === sku)
    return product && units > product.quantity
  })
  const cash = values.method === 'cash'

  const set = (key) => (event) => onChange(key, event.target.value)

  const pickProduct = (line) => (event) => {
    const product = products.find((row) => String(row.id) === event.target.value)
    onLineChange(line.key, 'productId', event.target.value)
    if (!product) return
    // A picked SKU arrives with its identity and its shelf price; the counter is
    // free to overwrite the price, which is how a negotiated sale gets filed.
    onLineChange(line.key, 'sku', product.sku)
    onLineChange(line.key, 'name', product.name)
    onLineChange(line.key, 'category', product.category)
    onLineChange(line.key, 'costPrice', product.costPrice)
    onLineChange(line.key, 'price', String(product.sellingPrice))
  }

  return (
    <form id={formId} onSubmit={onSubmit} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-edge bg-base/40 px-3 py-2.5">
        <p className="text-xs text-mute">
          Invoice{' '}
          <span className="font-medium text-ink/85">{nextInvoice ?? 'next in sequence'}</span>{' '}
          is issued when the sale is saved.
        </p>
        <p className="text-xs text-mute/80">
          Sold by <span className="text-ink/85">{recordedBy || 'the signed-in user'}</span>
        </p>
      </div>

      {/* Customer — optional, per the brief */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="min-w-0">
          <Input
            label="Customer"
            list={`${formId}-customers`}
            value={values.customer}
            onChange={set('customer')}
            error={errors.customer}
            placeholder={WALK_IN_CUSTOMER}
            hint="Leave blank for a walk-in sale"
            disabled={busy}
          />
          <datalist id={`${formId}-customers`}>
            {customers.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>
        <Input
          label="Contact"
          value={values.contact}
          onChange={set('contact')}
          error={errors.contact}
          placeholder="Phone or email"
          hint="Optional, printed on the receipt"
          disabled={busy}
        />
        <Select label="Channel" value={values.channel} onChange={set('channel')} error={errors.channel} disabled={busy}>
          {SALE_CHANNELS.map((channel) => (
            <option key={channel} value={channel}>
              {channel}
            </option>
          ))}
        </Select>
      </section>

      {/* Lines */}
      <section>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-mute">Products</h3>
          <Button variant="secondary" size="sm" type="button" onClick={() => onAddLine?.()} disabled={busy}>
            <Plus className="h-3.5 w-3.5" />
            Add product
          </Button>
        </div>

        <div className="mt-2 space-y-2">
          <div className="hidden grid-cols-[minmax(0,1fr)_5.5rem_7rem_7rem_2.25rem] gap-2 px-1 text-[11px] uppercase tracking-wider text-mute/60 sm:grid">
            <span>Product</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Unit price</span>
            <span className="text-right">Line total</span>
            <span aria-hidden="true" />
          </div>

          {(values.lines ?? []).map((line, index) => {
            const product = byId.get(String(line.productId))
            const lineError = errors[`${line.key}.sku`] ?? errors[`${line.key}.productId`]
            const qtyError = errors[`${line.key}.qty`]
            const priceError = errors[`${line.key}.price`]
            const units = Math.trunc(Number(line.qty) || 0)
            const over = product ? units > product.quantity : false
            return (
              <div key={line.key} className="space-y-1">
                <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[minmax(0,1fr)_5.5rem_7rem_7rem_2.25rem]">
                  <div className="min-w-0">
                    <Select
                      aria-label={`Product on line ${index + 1}`}
                      value={String(line.productId ?? '')}
                      onChange={pickProduct(line)}
                      error={lineError}
                      disabled={busy}
                      className={cn(over && !lineError && 'border-warning')}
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
                      disabled={busy}
                    />
                  </div>
                  <div className="min-w-0">
                    <Input
                      aria-label={`Unit price for ${line.sku || `line ${index + 1}`}`}
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.price}
                      onChange={(event) => onLineChange(line.key, 'price', event.target.value)}
                      error={priceError}
                      placeholder="0.00"
                      className="text-right"
                      disabled={busy}
                    />
                  </div>
                  <p className="pt-2 text-right text-sm font-medium text-ink/90">
                    {formatCurrency(lineTotal(line))}
                  </p>
                  <button
                    type="button"
                    onClick={() => onRemoveLine?.(line.key)}
                    disabled={busy || (values.lines ?? []).length === 1}
                    aria-label={`Remove line ${index + 1}`}
                    className="mt-1.5 rounded-lg p-1.5 text-mute/70 transition-colors hover:bg-danger/10 hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                {product && !qtyError && (
                  <p className={cn('px-1 text-[11px]', over ? 'text-warning' : 'text-mute/60')}>
                    {over
                      ? `${formatNumber(units)} requested, only ${formatNumber(product.quantity)} of ${product.sku} on hand.`
                      : `${formatNumber(product.quantity - units)} of ${product.sku} left after this sale.`}
                  </p>
                )}
              </div>
            )
          })}
        </div>

        {errors.lines && <p className="mt-2 text-xs text-danger">{errors.lines}</p>}

        {short.length > 0 && (
          <p className="mt-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-xs leading-5 text-warning">
            More are ordered than the shelf holds:
            {short.map(([sku, units]) => {
              const product = products.find((row) => String(row.sku).toUpperCase() === sku)
              return ` ${sku} (${formatNumber(units)} ordered, ${formatNumber(product.quantity)} on hand)`
            })}
            . Save a stock movement first, or reduce the quantity, the ledger refuses
            an order that would go below zero and nothing is written.
          </p>
        )}
      </section>

      {/* Money */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto]">
        <div className="space-y-4">
          {/* One column on a phone: two number boxes side by side leave no room for their labels. */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Discount"
              type="number"
              min="0"
              step="0.01"
              value={values.discount}
              onChange={set('discount')}
              error={errors.discount}
              placeholder="0.00"
              hint="Off the subtotal"
              disabled={busy}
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
              hint="Charged on the discounted amount"
              disabled={busy}
            />
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-mute">
              How the money arrived
            </h3>
            <div
              role="radiogroup"
              aria-label="Payment method"
              className={cn('mt-2 flex flex-wrap gap-2', busy && 'pointer-events-none opacity-60')}
            >
              {PAYMENT_METHOD_LIST.map((option) => {
                const Icon = methodIcon(option.value)
                const active = values.method === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChange('method', option.value)}
                    title={
                      option.settles
                        ? `${option.label} settles the invoice at the counter`
                        : `${option.label} is recorded as expected, collect it later`
                    }
                    className={cn(
                      'flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm transition-colors',
                      active
                        ? 'border-teal/60 bg-teal/10 text-ink'
                        : 'border-edge bg-base/40 text-mute hover:border-teal/40 hover:text-ink',
                    )}
                  >
                    <Icon
                      className={cn('h-4 w-4', active ? 'text-teal-soft' : 'text-mute/70')}
                      aria-hidden="true"
                    />
                    <span className="font-medium">{option.label}</span>
                    {!option.settles && (
                      <span className="text-[11px] text-mute/70">later</span>
                    )}
                  </button>
                )
              })}
            </div>
            {errors.method && <p className="mt-1 text-xs text-danger">{errors.method}</p>}
          </div>

          <Input
            label={cash ? "Cash handed over" : 'Amount recorded'}
            type="number"
            min="0"
            step="0.01"
            value={values.tendered}
            onChange={set('tendered')}
            error={errors.tendered}
            placeholder={formatCurrency(preview.total)}
            hint={
              cash
                ? 'Over the total and the difference is counted as change, not as collected money.'
                : 'Blank means the full total was settled. Nothing is charged, WAREVO records payment, it does not process it.'
            }
            disabled={busy}
            className="sm:max-w-xs"
          />
        </div>

        <dl className="min-w-[15rem] space-y-1.5 rounded-xl border border-edge bg-base/40 p-3 text-sm">
          <Row label={`Subtotal · ${formatNumber(preview.units)} units`} value={preview.subtotal} />
          {preview.discount > 0 && <Row label="Discount" value={-preview.discount} />}
          {preview.taxRate > 0 && <Row label={`Tax · ${preview.taxRate}%`} value={preview.tax} />}
          <div className="flex items-baseline justify-between gap-4 border-t border-edge pt-2 text-base font-semibold text-ink">
            <dt>Total</dt>
            <dd>{formatCurrency(preview.total)}</dd>
          </div>
          {cash && preview.change > 0 && <Row label="Change due" value={preview.change} tone="teal" />}
          <Row label="Collected" value={preview.amountPaid} tone="success" />
          {preview.balance > 0 && <Row label="Outstanding" value={preview.balance} tone="danger" />}
          <div className="flex items-center justify-between gap-4 border-t border-edge pt-2">
            <dt className="text-xs text-mute">Payment status</dt>
            <dd>
              <PaymentStatusBadge status={preview.status} />
            </dd>
          </div>
          <p className="pt-1 text-[11px] leading-4 text-mute/60">
            Derived from the money recorded, it is never typed in.
          </p>
        </dl>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="External reference"
          value={values.reference}
          onChange={(event) => onChange('reference', event.target.value.toUpperCase())}
          error={errors.reference}
          placeholder="POS receipt, order id…"
          hint="Must not repeat an invoice already in the register"
          disabled={busy}
        />
        <Textarea
          label="Note"
          value={values.note}
          onChange={set('note')}
          error={errors.note}
          rows={2}
          placeholder="Delivery instructions, payment terms…"
          disabled={busy}
        />
      </section>

      <p className="rounded-xl border border-edge/60 bg-base/40 px-3 py-2.5 text-xs leading-5 text-mute">
        Saving deducts these units from stock and posts one outbound movement per line,
        under this invoice number. If a line will not fit on the shelf, the whole order is
        refused and nothing is written.{' '}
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
