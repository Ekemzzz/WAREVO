import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowRightLeft, Info, Trash2 } from 'lucide-react'

import { Button, Modal, Select, Spinner } from '@/components/common'
import { STRATEGY_DELETE_PRODUCTS, STRATEGY_MOVE } from '@/services/categoriesService'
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
          ? tone === 'danger'
            ? 'border-danger/60 bg-danger/[0.07]'
            : 'border-teal/60 bg-teal/[0.07]'
          : 'border-edge hover:border-teal/40 hover:bg-white/[0.03]',
        disabled && 'pointer-events-none opacity-50',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
          active
            ? tone === 'danger'
              ? 'bg-danger/15 text-danger'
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

export function CategoryDeleteDialog({ open, plan, busy = false, errors = {}, onClose, onConfirm }) {
  const [strategy, setStrategy] = useState('')
  const [target, setTarget] = useState('')
  const [armText, setArmText] = useState('')

  const name = plan?.category?.name ?? 'category'
  const needsStrategy = Boolean(plan?.needsStrategy)

  // A fresh plan means a fresh decision: never inherit the previous choice.
  useEffect(() => {
    if (!open) return
    setStrategy('')
    setTarget(plan?.targets?.[0]?.value ?? '')
    setArmText('')
  }, [open, plan?.category?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!plan) return null

  const armed = armText.trim() === name
  const ready =
    !needsStrategy ||
    (strategy === STRATEGY_MOVE && Boolean(target)) ||
    (strategy === STRATEGY_DELETE_PRODUCTS && armed)

  const confirm = () =>
    onConfirm?.({
      strategy: needsStrategy ? strategy : 'block',
      targetName: strategy === STRATEGY_MOVE ? target : null,
    })

  return (
    <Modal
      open={open}
      onClose={() => (busy ? undefined : onClose?.())}
      size="lg"
      title={`Delete ${name}?`}
      description={
        needsStrategy
          ? 'This category still holds products. Pick what should happen to them.'
          : 'Nothing is filed under this category.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" disabled={busy || !ready} onClick={confirm}>
            {busy && <Spinner className="h-4 w-4 text-white/80" />}
            {busy
              ? 'Working…'
              : strategy === STRATEGY_DELETE_PRODUCTS
                ? 'Delete category + products'
                : strategy === STRATEGY_MOVE
                  ? 'Move & delete category'
                  : 'Delete category'}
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
                {formatNumber(plan.productCount)} product
                {plan.productCount === 1 ? '' : 's'} sit in {name}
              </p>
              <p className="mt-0.5 text-xs text-mute">
                {formatNumber(plan.units)} units on hand · {formatCurrency(plan.stockValue)} at
                cost. Deleting without a decision would leave those SKUs pointing at a category
                that no longer exists.
              </p>
            </div>
          </div>

          <div role="radiogroup" aria-label="Deletion strategy" className="mt-4 space-y-2">
            <StrategyOption
              active={strategy === STRATEGY_MOVE}
              icon={ArrowRightLeft}
              title="Move them to another category"
              description="Recommended. Each SKU keeps its stock, pricing and history under a new category."
              onSelect={() => setStrategy(STRATEGY_MOVE)}
              disabled={!plan.canMove}
            />

            {strategy === STRATEGY_MOVE && (
              <div className="pl-2 pr-1">
                <Select
                  label="Move into"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                  error={errors.targetName}
                  disabled={busy}
                  aria-label="Target category"
                >
                  <option value="">Select a category…</option>
                  {plan.targets.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
                <p className="mt-1.5 text-xs text-mute/70">
                  Only your own active categories are listed, an archived or foreign category
                  cannot receive products.
                </p>
              </div>
            )}

            <StrategyOption
              active={strategy === STRATEGY_DELETE_PRODUCTS}
              tone="danger"
              icon={Trash2}
              title="Delete the products with the category"
              description={`Removes ${plan.productCount} SKUs from the catalog and writes their stock off as ledger entries. Past movements stay as recorded.`}
              onSelect={() => setStrategy(STRATEGY_DELETE_PRODUCTS)}
            />

            {strategy === STRATEGY_DELETE_PRODUCTS && (
              <div className="rounded-xl border border-danger/40 bg-danger/[0.05] px-3.5 py-3">
                <label
                  htmlFor="category-delete-arm"
                  className="text-sm font-medium text-ink/90"
                >
                  Type “{name}” to confirm
                </label>
                <input
                  id="category-delete-arm"
                  value={armText}
                  onChange={(event) => setArmText(event.target.value)}
                  disabled={busy}
                  placeholder={name}
                  autoComplete="off"
                  className={cn(
                    'mt-1.5 h-9 w-full rounded-lg border bg-base px-3 text-sm text-ink transition-colors placeholder:text-mute/60 focus:outline-none focus:ring-2',
                    armText && !armed
                      ? 'border-danger focus:border-danger focus:ring-danger/20'
                      : 'border-edge focus:border-danger focus:ring-danger/20',
                  )}
                />
                <p className="mt-1.5 text-xs text-mute/70">
                  {armed
                    ? 'Armed. The products and the category go together.'
                    : 'This guard is here so a stray click cannot delete stock.'}
                </p>
              </div>
            )}

            {!plan.canMove && (
              <p className="flex items-start gap-2 text-xs text-mute">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {name} is your only remaining category, so there is nowhere to move the products
                to. Create or restore another category first.
              </p>
            )}
          </div>
        </>
      ) : (
        <div className="flex items-start gap-3 rounded-xl border border-edge bg-base/40 px-4 py-3">
          <Info className="mt-0.5 h-4.5 w-4.5 shrink-0 text-teal-soft" />
          <div className="text-sm">
            <p className="font-medium text-ink">{name} is empty</p>
            <p className="mt-0.5 text-xs text-mute">
              No products are filed under it, so removing it only drops the grouping and its{' '}
              {plan.category.subCategories.length} sub-categories. Nothing else changes.
            </p>
          </div>
        </div>
      )}
    </Modal>
  )
}
