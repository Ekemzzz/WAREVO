import { Link } from 'react-router-dom'
import { ArrowRightLeft, History, Link2, Package, RotateCcw } from 'lucide-react'

import { Badge, Button, Spinner } from '@/components/common'
import { BalanceShift, MovementTypeBadge, movementDate, movementLocationLabel, movementTime } from './movementMeta'
import { MOVEMENT_TYPES, isTransfer } from '@/utils/movements'
import { formatCurrency, formatNumber } from '@/utils/format'

function Metric({ label, value, hint, tone = 'default' }) {
  return (
    <div className="rounded-xl border border-edge bg-base/50 px-3 py-2.5">
      <p className="text-[11px] uppercase tracking-wider text-mute/70">{label}</p>
      <p
        className={
          tone === 'danger'
            ? 'mt-1 text-lg font-semibold text-danger'
            : tone === 'success'
              ? 'mt-1 text-lg font-semibold text-success'
              : tone === 'teal'
                ? 'mt-1 text-lg font-semibold text-teal-soft'
                : 'mt-1 text-lg font-semibold text-ink'
        }
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-mute/70">{hint}</p>}
    </div>
  )
}

function Field({ label, children }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <dt className="shrink-0 text-sm text-mute">{label}</dt>
      <dd className="min-w-0 text-right text-sm text-ink/90">{children}</dd>
    </div>
  )
}


//  One ledger entry, in full: the eight fields every movement carries, plus the
//  pair it recorded and the reversal it belongs to.
 
export function MovementDetail({
  row,
  product,
  entriesForSku = 0,
  onReverse,
  onViewOtherEntries,
  busy = false,
}) {
  if (!row) return null

  const spec = MOVEMENT_TYPES[row.type] ?? MOVEMENT_TYPES.adjust
  const transfer = isTransfer(row.type)
  const rising = Number(row.delta) > 0
  const unitCost = product?.costPrice
  const value = unitCost != null ? Math.abs(row.quantity) * unitCost : null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <MovementTypeBadge type={row.type} />
            <span className="font-medium text-ink/85">{row.ref}</span>
            {row.system && <Badge tone="neutral">System entry</Badge>}
            {row.reverses && <Badge tone="warning">Reverses {row.reverses}</Badge>}
          </div>
          <p className="mt-2 text-sm text-mute">
            {row.product} · <span className="font-medium text-ink/70">{row.sku}</span>
            {product ? ` · ${product.quantity} on hand now` : ' · no longer in the catalog'}
          </p>
        </div>
        <div className="text-right">
          <p className="text-sm text-ink/85">{movementDate(row)}</p>
          <p className="text-xs text-mute/70">{movementTime(row)}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metric
          label={transfer ? 'Units moved' : 'Quantity'}
          value={formatNumber(row.quantity)}
          hint={transfer ? 'between locations' : `${spec.label}`}
          tone={transfer ? 'teal' : rising ? 'success' : 'danger'}
        />
        <Metric
          label="Previous on hand"
          value={row.previousQuantity == null ? '—' : formatNumber(row.previousQuantity)}
          hint={row.previousQuantity == null ? 'not recorded on this legacy entry' : undefined}
        />
        <Metric
          label="New on hand"
          value={row.newQuantity == null ? '—' : formatNumber(row.newQuantity)}
          hint={
            row.previousQuantity == null || row.newQuantity == null
              ? undefined
              : `${transfer ? 'unchanged in total' : `${rising ? '+' : '−'}${formatNumber(Math.abs(row.delta))}`}`
          }
        />
        <Metric
          label="Value at cost"
          value={value == null ? '—' : formatCurrency(value)}
          hint={unitCost == null ? 'SKU not in the catalog' : `${formatNumber(row.quantity)} × ${formatCurrency(unitCost)}`}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-edge bg-base/50 p-4">
          <p className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-mute/70">
            <History className="h-3.5 w-3.5" />
            Balance trail
          </p>
          <p className="mt-2 flex items-center gap-2 text-lg font-semibold text-ink">
            <BalanceShift row={row} />
          </p>
          <p className="mt-1 text-xs text-mute/70">
            {row.newQuantity == null
              ? 'This entry predates the balance trail.'
              : transfer
                ? 'A transfer moves the SKU’s home location, not its total.'
                : `Recorded against ${row.ref} the moment it was posted.`}
          </p>
        </div>

        <div className="rounded-xl border border-edge bg-base/50 p-4">
          <p className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-mute/70">
            <ArrowRightLeft className="h-3.5 w-3.5" />
            Location
          </p>
          <p className="mt-2 text-sm text-ink/90">{movementLocationLabel(row)}</p>
          {transfer ? (
            <p className="mt-1 text-xs text-mute/70">
              From {row.fromLocation ?? '—'} to {row.toLocation ?? '—'}
            </p>
          ) : (
            <p className="mt-1 text-xs text-mute/70">
              One location per SKU until the per-location balances land.
            </p>
          )}
        </div>
      </div>

      <div>
        <p className="text-[11px] uppercase tracking-wider text-mute/70">Reason</p>
        <p className="mt-1.5 text-sm leading-6 text-mute">{row.reason || 'No reason recorded.'}</p>
      </div>

      <dl className="divide-y divide-edge/60 rounded-xl border border-edge px-4 py-1">
        <Field label="Movement type">{spec.label}</Field>
        <Field label="Quantity">{formatNumber(row.quantity)} units</Field>
        <Field label="Previous quantity">
          {row.previousQuantity == null ? '—' : formatNumber(row.previousQuantity)}
        </Field>
        <Field label="New quantity">
          {row.newQuantity == null ? '—' : formatNumber(row.newQuantity)}
        </Field>
        <Field label="Date and time">
          {movementDate(row)} · {movementTime(row)}
        </Field>
        <Field label="User responsible">{row.user}</Field>
        <Field label="Recorded by">{row.recordedBy || row.user}</Field>
        <Field label="Business record">
          <span className="text-xs text-mute/80">
            Filed under the signed-in business · append-only
          </span>
        </Field>
      </dl>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-edge bg-base/40 px-3 py-2.5">
        <Link2 className="h-4 w-4 shrink-0 text-mute/70" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-xs leading-5 text-mute">
          {entriesForSku > 1
            ? `${formatNumber(entriesForSku)} entries lead to ${row.sku}’s current figure. `
            : `This is the only entry for ${row.sku}. `}
          Entries are never edited or deleted: a wrong number is corrected by posting the
          opposite one, which leaves both records in place.
        </p>
        {onViewOtherEntries && (
          <Button variant="ghost" size="sm" onClick={() => onViewOtherEntries(row)}>
            {formatNumber(entriesForSku)} entries for this SKU
          </Button>
        )}
        {product && (
          <Link
            to={`/products?q=${encodeURIComponent(row.sku)}`}
            className="inline-flex h-8 items-center gap-2 rounded-lg px-3 text-xs text-mute transition-colors hover:bg-white/5 hover:text-ink"
          >
            <Package className="h-3.5 w-3.5" aria-hidden="true" />
            Open product
          </Link>
        )}
      </div>

      {onReverse && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-base/40 px-3 py-2.5">
          <p className="min-w-0 flex-1 text-xs leading-5 text-mute">
            {row.system
              ? 'System entries record a catalog event, so they are not reversed here.'
              : transfer
                ? `Reversing posts a ${spec.label.toLowerCase()} of ${formatNumber(row.quantity)} units back from ${row.toLocation ?? '?'} to ${row.fromLocation ?? '?'}.`
                : `Reversing posts ${formatNumber(row.quantity)} units the other way as a new entry. ${row.ref} stays in the ledger.`}
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || row.system}
            onClick={() => onReverse(row)}
          >
            {busy ? <Spinner className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}
            Reverse this entry
          </Button>
        </div>
      )}
    </div>
  )
}
