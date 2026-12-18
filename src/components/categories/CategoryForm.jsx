import { Badge, Input, Select, Textarea } from '@/components/common'
import { ProductImageField } from '@/components/products'

//  Shape the category form starts from. Sub-categories are edited as one list. 
export function toCategoryFormState(category, fallback = {}) {
  if (!category) {
    return {
      name: '',
      code: '',
      status: 'active',
      description: '',
      subCategoriesText: fallback.subCategoriesText ?? '',
      image: '',
    }
  }
  return {
    name: category.name ?? '',
    code: category.code ?? '',
    status: category.status ?? 'active',
    description: category.description ?? '',
    subCategoriesText: (category.subCategories ?? []).join(', '),
    image: category.image ?? '',
  }
}

// Comma-separated input -> the array the service validates and stores. 
export function parseSubCategories(text) {
  return String(text ?? '')
    .split(',')
    .map((sub) => sub.trim())
    .filter(Boolean)
}


//  Create/edit category form
 
export function CategoryForm({
  formId = 'category-form',
  values,
  errors = {},
  onChange,
  onSubmit,
  busy = false,
  originalName = null,
  productCount = 0,
}) {
  const set = (key) => (event) => onChange(key, event.target.value)
  const subs = parseSubCategories(values.subCategoriesText)
  const proposed = values.name.trim() || originalName || 'this category'
  const renaming = Boolean(originalName) && values.name.trim() !== originalName
  const affected = renaming ? productCount : 0

  return (
    <form id={formId} onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Input
        label="Category name"
        value={values.name}
        onChange={set('name')}
        error={errors.name}
        placeholder="Home & Kitchen"
        hint={
          affected > 0
            ? `${affected} product${affected === 1 ? '' : 's'} will be re-tagged to “${proposed}”`
            : undefined
        }
        disabled={busy}
        autoFocus
        className="sm:col-span-2"
      />

      <Input
        label="Short code"
        value={values.code}
        onChange={(event) => onChange('code', event.target.value.toUpperCase())}
        error={errors.code}
        placeholder="HMK"
        hint="Used in SKUs and column headers, leave blank to derive it"
        disabled={busy}
      />

      <Select label="Status" value={values.status} onChange={set('status')} error={errors.status} disabled={busy}>
        <option value="active">Active</option>
        <option value="archived">Archived</option>
      </Select>

      <Input
        label="Sub-categories"
        value={values.subCategoriesText}
        onChange={set('subCategoriesText')}
        error={errors.subCategories}
        placeholder="Cookware, Small Appliances, Tableware"
        hint="Comma separated, these group products inside the category"
        disabled={busy}
        className="sm:col-span-2"
      />

      {subs.length > 0 && (
        <div className="-mt-2 flex flex-wrap gap-1.5 sm:col-span-2">
          {subs.slice(0, 10).map((sub, index) => (
            <Badge key={`${sub}-${index}`} tone="neutral">
              {sub}
            </Badge>
          ))}
          {subs.length > 10 && <Badge tone="teal">+{subs.length - 10}</Badge>}
        </div>
      )}

      <Textarea
        label="Description"
        value={values.description}
        onChange={set('description')}
        error={errors.description}
        placeholder="What belongs in this category?"
        rows={2}
        hint="Shown on the category card and in report breakdowns"
        disabled={busy}
        className="sm:col-span-2"
      />

      <ProductImageField
        value={values.image}
        onChange={(image) => onChange('image', image)}
        error={errors.image}
        label="Category image"
        name={values.name || 'this category'}
      />

      <p className="text-xs text-mute/70 sm:col-span-2">
        {values.status === 'archived'
          ? 'Archived categories stay on their products but drop out of the product form picker.'
          : 'Every product you file here inherits this category’s filters and valuation group.'}
      </p>
    </form>
  )
}
