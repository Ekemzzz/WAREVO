import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowRightLeft, Ban, Info } from 'lucide-react'

import { Button, Modal, Select, Spinner } from '@/components/common'
import { STRATEGY_REASSIGN } from '@/services/suppliersService'
import { cn } from '@/utils/cn'
import { formatCurrency, formatNumber } from '@/utils/format'

function StrategyOption({ active, tone = 'teal', icon: Icon, title, description, onSelect, disabled }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors',
        active
          ? tone === 'warning'
            ? 'border-warning/60 bg-warning/[0.07]'
            : 'border-teal/60 bg-teal/[0.07]'
          : 'border-edge hover:border-teal/40 hover:bg-white/[0.03]',
        disabled && 'pointer-events-none opacity-50',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
          active
            ? tone === 'warning'
              ? 'bg-warning/15 text-warning'
              : 'bg-teal/15 text-teal-soft'
            : 'bg-white/5 text-mute',
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{title}</span>
        <span className="mt-0.5 block text-xs leading-5 text-mute">{description}</span>
      </span>
    </button>
  )
}

export function DeleteSupplierDialog({
  open,
  plan,
  busy = false,
  errors = {},
  onClose,
  onConfirm,
  onDeactivate,
}) {
  const [strategy, setStrategy] = useState('')
  const [target, setTarget] = useState('')

  const name = plan?.supplier?.name ?? 'supplier'
  const figures = plan?.figures ?? {}
  const needsStrategy = Boolean(plan?.needsStrategy)

  // A fresh plan means a fresh decision: never inherit the previous choice.
  useEffect(() => {
    if (!open) return
    setStrategy(needsStrategy ? '' : STRATEGY_REASSIGN)
    setTarget('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan?.supplier?.id])

  if (!plan) return null

  const ready = !needsStrategy || (strategy === STRATEGY_REASSIGN && Boolean(target))

  return (
    <Modal
      open={open}
      onClose={() => (busy ? undefined : onClose?.())}
      size="lg"
      title={`Delete ${name}?`}
      description={
        needsStrategy
          ? 'The purchase register still names this supplier. Choose what happens to those orders.'
          : 'Nothing on the register cites them.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {needsStrategy && strategy === '' && (
            <Button variant="outline" disabled={busy} onClick={() => onDeactivate?.(plan.supplier)}>
              <Ban className="h-4 w-4" />
              Deactivate instead
            </Button>
          )}
          <Button variant="danger" disabled={busy || !ready} onClick={() => onConfirm?.({ strategy: needsStrategy ? strategy : 'block', targetName: target || null })}>
            {busy && <Spinner className="h-4 w-4 text-white/80" />}
            {busy
              ? 'Working…'
              : needsStrategy && strategy === STRATEGY_REASSIGN
                ? `Move & delete ${name}`
                : `Delete ${name}`}
          </Button>
        </>
      }
    >
      {needsStrategy ? (
        <>
          <div className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/[0.07] px-4 py-3">
            <AlertTriangle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-warning" />
            <div className="text-sm">
              <p className="font-medium text-ink">
                {formatNumber(figures.orders)} purchase order{figures.orders === 1 ? '' : 's'} name{' '}
                {name}
              </p>
              <p className="mt-0.5 text-xs leading-5 text-mute">
                {formatNumber(figures.openOrders)} still awaiting{' '}
                {formatNumber(figures.awaitingUnits)} unit{figures.awaitingUnits === 1 ? '' : 's'} ·{' '}
                {formatCurrency(figures.spend)} committed
                {figures.owed > 0 ? ` · ${formatCurrency(figures.owed)} owed to them` : ''} ·{' '}
                {formatNumber(figures.skus)} SKU{figures.skus === 1 ? '' : 's'} bought from them. A
                directory row that is deleted while orders cite it leaves the register pointing at
                a name nobody can explain.
              </p>
            </div>
          </div>

          <div role="radiogroup" aria-label="What to do with their orders" className="mt-4 space-y-2">
            <StrategyOption
              active={strategy === ''}
              tone="warning"
              icon={Ban}
              title="Keep the record, stop new orders (deactivate)"
              description={plan.deactivateHint}
              onSelect={() => setStrategy('')}
            />

            <StrategyOption
              active={strategy === STRATEGY_REASSIGN}
              icon={ArrowRightLeft}
              title="Re-file their orders with another supplier, then delete"
              description="Every order that names them is re-titled to the supplier you pick. The orders, receipts and payments themselves are never deleted."
              onSelect={() => setStrategy(STRATEGY_REASSIGN)}
              disabled={!plan.canReassign}
            />

            {strategy === STRATEGY_REASSIGN && (
              <div className="pl-2 pr-1">
                <Select
                  label="Move their orders to"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                  error={errors.targetName}
                  disabled={busy}
                  aria-label="Target supplier"
                >
                  <option value="">Select a supplier…</option>
                  {plan.targets.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
                <p className="mt-1.5 text-xs text-mute/70">
                  Only your own suppliers who can still take orders are listed, an inactive one
                  cannot inherit another’s history.
                </p>
              </div>
            )}

            {!plan.canReassign && (
              <p className="flex items-start gap-2 text-xs text-mute">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {name} is your only supplier who can take orders, so there is nowhere to move the
                history to. Add another supplier first, or deactivate this one.
              </p>
            )}

            {strategy === STRATEGY_REASSIGN && target && (
              <p className="rounded-xl border border-danger/40 bg-danger/[0.05] px-3.5 py-3 text-xs leading-5 text-mute">
                <span className="font-medium text-ink">
                  {formatNumber(figures.orders)} order{figures.orders === 1 ? '' : 's'} move to{' '}
                  {target}
                </span>{' '}
                and {name} leaves the directory, the purchase picker and every search. Their stock
                movements keep the reason they were posted with, so the audit trail still reads as
                it did on the day. This cannot be undone from the app.
              </p>
            )}
          </div>
        </>
      ) : (
        <div className="flex items-start gap-3 rounded-xl border border-edge bg-base/40 px-4 py-3">
          <Info className="mt-0.5 h-4.5 w-4.5 shrink-0 text-teal-soft" />
          <div className="text-sm">
            <p className="font-medium text-ink">No purchase order names {name}</p>
            <p className="mt-0.5 text-xs leading-5 text-mute">
              Nothing on the register cites them
              {plan.supplier.categories?.length
                ? `, and their stated categories (${plan.supplier.categories.join(', ')}) are a claim no order has tested yet`
                : ''}
              . Deleting drops the directory record only, no order, receipt, payment or stock
              movement is affected.
            </p>
          </div>
        </div>
      )}
    </Modal>
  )
}
