import { formatNumber } from '@/utils/format'
import { Input, Select, Textarea } from '@/components/common'
import { cn } from '@/utils/cn'
import {
  DIRECTION_DOWN,
  DIRECTION_UP,
  MOVEMENT_TYPES,
  MOVEMENT_TYPE_LIST,
  isSignedType,
  isTransfer,
  projectStockChange,
} from '@/utils/movements'
import { movementIcon } from './movementMeta'

//  Starting point for the record dialog. `user` is the session's name. 
export function toMovementFormState(fallback = {}) {
  return {
    type: fallback.type ?? 'in',
    productId: fallback.productId ?? '',
    quantity: '',
    direction: DIRECTION_UP,
    reference: '',
    reason: '',
    user: fallback.user ?? '',
    fromLocation: fallback.fromLocation ?? '',
    toLocation: fallback.toLocation ?? '',
  }
}

const REASON_IDEAS = {
  in: ['Goods receipt', 'Purchase order part-delivered', 'Production run finished'],
  out: ['Counter sale', 'Online order batch', 'Wholesale order', 'Internal consumption'],
  adjust: ['Cycle count correction', 'Annual count variance', 'Mislabelled units corrected'],
  damage: ['Damaged in transit', 'Crushed in the inbound rack', 'Expired before use'],
  return: ['Customer return, resaleable', 'Returned from display', 'Warranty unit back on shelf'],
  transfer: ['Rebalance for retail display', 'Consolidating slow-moving stock', 'Overflow to port store'],
}

export function MovementForm({
  formId = 'movement-form',
  values,
  errors = {},
  onChange,
  onSubmit,
  products = [],
  locations = [],
  users = [],
  recordedBy,
  busy = false,
}) {
  const set = (key) => (event) => onChange(key, event.target.value)
  const product = products.find((row) => String(row.id) === String(values.productId))
  const spec = MOVEMENT_TYPES[values.type] ?? MOVEMENT_TYPES.in
  const transfer = isTransfer(values.type)
  const signed = isSignedType(values.type)

  const projection = projectStockChange({
    type: values.type,
    quantity: values.quantity,
    direction: values.direction,
    current: product?.quantity ?? 0,
  })
  const hasNumbers = Boolean(product) && String(values.quantity).trim() !== ''
  const blocked = hasNumbers && projection.breachesFloor

  // Picking a product fills the transfer source, since a SKU has one home until
  // the per-location balances land with the Supabase step.
  const selectProduct = (event) => {
    const next = products.find((row) => String(row.id) === event.target.value)
    onChange('productId', event.target.value)
    if (next) onChange('fromLocation', next.location)
  }

  return (
    <form id={formId} onSubmit={onSubmit} className="space-y-4">
      <div
        role="radiogroup"
        aria-label="Movement type"
        className={cn(
          'grid grid-cols-2 gap-2 sm:grid-cols-3',
          busy && 'pointer-events-none opacity-60',
        )}
      >
        {MOVEMENT_TYPE_LIST.map((option) => {
          const Icon = movementIcon(option.value)
          const active = values.type === option.value
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange('type', option.value)}
              className={cn(
                'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors',
                active
                  ? 'border-teal/60 bg-teal/10 text-ink'
                  : 'border-edge bg-base/40 text-mute hover:border-teal/40 hover:text-ink',
                errors.type && !active && 'border-danger/60',
              )}
            >
              <Icon
                className={cn('h-4 w-4 shrink-0', active ? 'text-teal-soft' : 'text-mute/70')}
                aria-hidden="true"
              />
              <span className="min-w-0 truncate font-medium">{option.label}</span>
            </button>
          )
        })}
      </div>
      {errors.type && <p className="-mt-2 text-xs text-danger">{errors.type}</p>}

      <Select
        label="Product"
        value={String(values.productId)}
        onChange={selectProduct}
        error={errors.productId}
        disabled={busy}
      >
        <option value="">Select a product…</option>
        {products.map((row) => (
          <option key={row.id} value={String(row.id)}>
            {row.sku}, {row.name} ({formatNumber(row.quantity)} on hand)
          </option>
        ))}
      </Select>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Quantity"
          type="number"
          min="1"
          step="1"
          inputMode="numeric"
          value={values.quantity}
          onChange={set('quantity')}
          error={errors.quantity}
          placeholder="0"
          hint={
            product
              ? `${formatNumber(product.quantity)} on hand at ${product.location}`
              : 'Whole units'
          }
          disabled={busy}
        />

        <Input
          label="Reference"
          value={values.reference}
          onChange={(event) => onChange('reference', event.target.value.toUpperCase())}
          error={errors.reference}
          placeholder={`${spec.prefix}-…`}
          hint={`Leave blank and the ledger stamps the next ${spec.prefix} number`}
          disabled={busy}
        />
      </div>

      {signed && (
        <Select
          label="Count moved"
          value={values.direction}
          onChange={set('direction')}
          error={errors.direction}
          disabled={busy}
          wrapperClassName="sm:max-w-sm"
        >
          <option value={DIRECTION_UP}>Up, found more than the books</option>
          <option value={DIRECTION_DOWN}>Down, fewer than the books</option>
        </Select>
      )}

      {transfer ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="From location"
            value={values.fromLocation}
            onChange={set('fromLocation')}
            error={errors.fromLocation}
            disabled={busy}
          >
            <option value="">Select the source…</option>
            {locations
              .filter((option) => option.active)
              .map((option) => (
                <option key={option.name} value={option.name}>
                  {option.name}
                </option>
              ))}
          </Select>
          <Select
            label="To location"
            value={values.toLocation}
            onChange={set('toLocation')}
            error={errors.toLocation}
            disabled={busy}
          >
            <option value="">Select the destination…</option>
            {locations
              .filter((option) => option.active && option.name !== values.fromLocation)
              .map((option) => (
                <option key={option.name} value={option.name}>
                  {option.name}
                  {option.address ? ` · ${option.address}` : ''}
                </option>
              ))}
          </Select>
        </div>
      ) : (
        <p className="rounded-xl border border-edge bg-base/40 px-3 py-2.5 text-xs leading-5 text-mute">
          Filed at{' '}
          <span className="font-medium text-ink/85">
            {product ? product.warehouse : "the SKU's home location"}
          </span>
          , this catalog keeps one location per product, so a movement that is not a
          transfer is recorded where the stock already sits.
        </p>
      )}

      {/* The pair every movement records, shown before anything is posted. */}
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2.5',
          blocked ? 'border-danger/40 bg-danger/5' : 'border-edge bg-base/40',
        )}
      >
        <p className="text-[11px] uppercase tracking-wider text-mute/70">
          {transfer ? 'Balance after transfer' : 'Balance after posting'}
        </p>
        {hasNumbers ? (
          <p
            className={cn(
              'flex items-center gap-2 text-lg font-semibold',
              blocked ? 'text-danger' : 'text-ink',
            )}
          >
            <span className="text-base font-normal text-mute">
              {formatNumber(projection.previousQuantity)}
            </span>
            <span className="text-mute/50" aria-hidden="true">
              →
            </span>
            <span>{formatNumber(projection.newQuantity)}</span>
            <span className="text-xs font-medium text-mute/70">
              units {transfer ? 'unchanged in total' : `(${projection.delta >= 0 ? '+' : '−'}${formatNumber(Math.abs(projection.delta))})`}
            </span>
          </p>
        ) : (
          <p className="text-sm text-mute/70">Pick a product and a quantity</p>
        )}
        {blocked && (
          <p className="w-full text-xs text-danger">
            That would leave {product.sku} below zero. Only{' '}
            {formatNumber(product.quantity)} units are on hand.
          </p>
        )}
      </div>

      <Textarea
        label="Reason"
        value={values.reason}
        onChange={set('reason')}
        error={errors.reason}
        rows={2}
        placeholder={`${spec.label}, why?`}
        disabled={busy}
      />
      <div className="flex flex-wrap gap-1.5">
        {(REASON_IDEAS[values.type] ?? []).map((idea) => (
          <button
            key={idea}
            type="button"
            onClick={() => onChange('reason', idea)}
            disabled={busy}
            className={cn(
              'rounded-full border px-2.5 py-1 text-xs transition-colors',
              values.reason === idea
                ? 'border-teal/60 bg-teal/10 text-teal-soft'
                : 'border-edge bg-base/40 text-mute hover:border-teal/40 hover:text-ink',
            )}
          >
            {idea}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label="User responsible"
          value={values.user}
          onChange={set('user')}
          disabled={busy}
          hint={
            recordedBy && values.user !== recordedBy
              ? `Posted by ${recordedBy} at the time of saving`
              : 'Stamped with the time you save'
          }
        >
          {users.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>

        <div className="rounded-xl border border-edge bg-base/40 px-3 py-2.5">
          <p className="text-[11px] uppercase tracking-wider text-mute/70">Date &amp; time</p>
          <p className="mt-1 text-sm text-ink/85">Stamped when you post</p>
          <p className="mt-0.5 text-xs text-mute/70">
            The ledger keeps the exact moment; it is never typed in.
          </p>
        </div>
      </div>

      {values.reference && !errors.reference && (
        <p className="text-xs text-mute/70">
          Posted as {values.reference.toUpperCase()}
          {product ? ` against ${product.sku}` : ''}.
        </p>
      )}
    </form>
  )
}
