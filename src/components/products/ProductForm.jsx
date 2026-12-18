import { Link } from 'react-router-dom'
import { ArrowLeftRight, Lock } from 'lucide-react'

import { formatCurrency } from '@/utils/format'
import { Input, Select, Textarea } from '@/components/common'
import { ProductImageField } from './ProductImageField'

//  Form-friendly copy of a product row (everything a string input can hold). 
export function toFormState(product, fallback = {}) {
  if (!product) {
    return {
      name: '',
      sku: '',
      category: fallback.category ?? '',
      variant: '',
      description: '',
      warehouse: fallback.warehouse ?? '',
      costPrice: '',
      sellingPrice: '',
      quantity: '',
      reorderPoint: String(fallback.threshold ?? ''),
      image: '',
    }
  }
  return {
    name: product.name ?? '',
    sku: product.sku ?? '',
    category: product.category ?? '',
    variant: product.variant ?? '',
    description: product.description ?? '',
    warehouse: product.warehouse ?? '',
    costPrice: String(product.costPrice ?? ''),
    sellingPrice: String(product.sellingPrice ?? ''),
    quantity: String(product.quantity ?? ''),
    reorderPoint: String(product.reorderPoint ?? ''),
    image: product.image ?? '',
  }
}


  // Create/edit product form.
export function ProductForm({
  formId = 'product-form',
  values,
  errors = {},
  onChange,
  onSubmit,
  categories = [],
  warehouses = [],
  thresholdHint = 'Low-stock alert at this quantity or below',
  quantityLocked = false,
  busy = false,
}) {
  const set = (key) => (event) => onChange(key, event.target.value)
  const quantity = Number(values.quantity)
  const cost = Number(values.costPrice)
  const price = Number(values.sellingPrice)
  const held = Number.isFinite(quantity) && Number.isFinite(cost) ? quantity * cost : null
  const margin =
    Number.isFinite(price) && Number.isFinite(cost) && price > 0
      ? ((price - cost) / price) * 100
      : null

  return (
    <form id={formId} onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Input
        label="Product name"
        value={values.name}
        onChange={set('name')}
        error={errors.name}
        placeholder="ZARSYN Breathable Sports Set"
        disabled={busy}
        autoFocus
        className="sm:col-span-2"
      />

      <Input
        label="SKU"
        value={values.sku}
        onChange={(event) => onChange('sku', event.target.value.toUpperCase())}
        error={errors.sku}
        placeholder="MRP-1094"
        hint="Letters, digits and dashes, must be unique"
        disabled={busy}
      />

      <Select
        label="Category"
        value={values.category}
        onChange={set('category')}
        error={errors.category}
        disabled={busy}
      >
        <option value="">Select a category…</option>
        {categories.map((category) => (
          <option key={category} value={category}>
            {category}
          </option>
        ))}
      </Select>

      <Textarea
        label="Description"
        value={values.description}
        onChange={set('description')}
        error={errors.description}
        placeholder="Short internal note about this product…"
        rows={2}
        disabled={busy}
        className="sm:col-span-2"
      />

      <Input
        label="Cost price"
        type="number"
        min="0"
        step="0.01"
        inputMode="decimal"
        value={values.costPrice}
        onChange={set('costPrice')}
        error={errors.costPrice}
        placeholder="0.00"
        disabled={busy}
      />

      <Input
        label="Selling price"
        type="number"
        min="0"
        step="0.01"
        inputMode="decimal"
        value={values.sellingPrice}
        onChange={set('sellingPrice')}
        error={errors.sellingPrice}
        placeholder="0.00"
        hint={margin == null ? undefined : `${margin.toFixed(0)}% margin on this price`}
        disabled={busy}
      />

      {quantityLocked && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-edge bg-base/50 px-3 py-2 text-xs leading-5 text-mute sm:col-span-2">
          <Lock className="h-3.5 w-3.5 shrink-0 text-mute/70" aria-hidden="true" />
          <span>On hand is locked here, a stock change only counts if it is recorded as a movement.</span>
          <Link
            to={`/stock-movements?record=${encodeURIComponent(values.sku)}`}
            className="inline-flex items-center gap-1 font-medium text-teal-soft hover:underline"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            Record a movement for {values.sku || 'this SKU'}
          </Link>
        </div>
      )}

      <Input
        label={quantityLocked ? 'Quantity on hand' : 'Initial quantity'}
        type="number"
        min="0"
        step="1"
        inputMode="numeric"
        value={values.quantity}
        onChange={quantityLocked ? undefined : set('quantity')}
        readOnly={quantityLocked}
        aria-readonly={quantityLocked || undefined}
        error={errors.quantity}
        placeholder="0"
        hint={
          quantityLocked
            ? 'Read-only. Received, issued, adjusted, damaged, returned or transferred on the Stock Movements page.'
            : held == null || held < 0
              ? undefined
              : `${formatCurrency(held)} at cost, saved as an opening balance movement`
        }
        disabled={busy}
      />

      <Input
        label="Minimum stock threshold"
        type="number"
        min="0"
        step="1"
        inputMode="numeric"
        value={values.reorderPoint}
        onChange={set('reorderPoint')}
        error={errors.reorderPoint}
        placeholder="15"
        hint={thresholdHint}
        disabled={busy}
      />

      <Input
        label="Variant"
        value={values.variant}
        onChange={set('variant')}
        placeholder="Navy · Size M"
        hint="Optional, colour, size or capacity"
        disabled={busy}
      />

      <Select
        label="Warehouse / location"
        value={values.warehouse}
        onChange={set('warehouse')}
        error={errors.warehouse}
        disabled={busy}
      >
        <option value="">Select a location…</option>
        {warehouses.map((warehouse) => (
          <option key={warehouse} value={warehouse}>
            {warehouse}
          </option>
        ))}
      </Select>

      <ProductImageField
        value={values.image}
        onChange={(image) => onChange('image', image)}
        error={errors.image}
        name={values.name || 'this product'}
        category={values.category}
      />
    </form>
  )
}
