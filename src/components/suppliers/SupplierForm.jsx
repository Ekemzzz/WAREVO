import { AlertTriangle } from 'lucide-react'

import { Badge, Input, Select, Textarea } from '@/components/common'
import { cn } from '@/utils/cn'
import { formatNumber } from '@/utils/format'
import {
  SUPPLIER_STATUSES,
  SUPPLIER_STATUS_LIST,
  contactRoutes,
  parseCategoryList,
  phoneDigits,
} from '@/utils/suppliers'

//  Shape the supplier form starts from. Categories and address are edited as text. 
export function toSupplierFormState(row, fallback = {}) {
  if (!row) {
    return {
      name: '',
      businessName: '',
      contact: '',
      email: '',
      phone: '',
      addressText: fallback.addressText ?? '',
      categoriesText: fallback.categoriesText ?? '',
      leadTimeDays: '',
      status: 'active',
      notes: '',
    }
  }
  return {
    name: row.name ?? '',
    businessName: row.businessName ?? '',
    contact: row.contact ?? '',
    email: row.email ?? '',
    phone: row.phone ?? '',
    addressText: row.address ?? '',
    categoriesText: (row.categories ?? []).join(', '),
    leadTimeDays: row.leadTimeDays == null ? '' : String(row.leadTimeDays),
    status: row.status ?? 'active',
    notes: row.notes ?? '',
  }
}

// Form state → the payload the service validates and stores. 
export function toSupplierPayload(values) {
  return {
    name: values.name,
    businessName: values.businessName,
    contact: values.contact,
    email: values.email,
    phone: values.phone,
    address: values.addressText,
    categories: parseCategoryList(values.categoriesText),
    leadTimeDays: values.leadTimeDays,
    status: values.status,
    notes: values.notes,
  }
}


//   Create/edit supplier form.
 
//  Presentational only, like CategoryForm: the page owns the values, the field errors
//  and the submit, so the same dialog can serve any place that edits the directory.
//  The fields live in a real <form> whose id the footer button references, so Enter
//  submits.
 
export function SupplierForm({
  formId = 'supplier-form',
  values,
  errors = {},
  onChange,
  onSubmit,
  busy = false,
  original = null,
  categoryOptions = [],
}) {
  const set = (key) => (event) => onChange(key, event.target.value)
  const stated = parseCategoryList(values.categoriesText)
  const known = new Set(categoryOptions.map((option) => option.value.toLowerCase()))
  const archived = new Set(
    categoryOptions.filter((option) => option.archived).map((option) => option.value.toLowerCase()),
  )
  const draft = { email: values.email, phone: values.phone }
  const routes = contactRoutes(draft)
  const digits = phoneDigits(values.phone)
  const renaming = Boolean(original) && values.name.trim() !== original.name
  const orders = original?.orders ?? 0
  const statusSpec = SUPPLIER_STATUSES[values.status]

  return (
    <form id={formId} onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-mute/70">
          Who they are
        </p>
      </div>

      <Input
        label="Supplier name"
        value={values.name}
        onChange={set('name')}
        error={errors.name}
        placeholder="Northwind Supplies"
        hint="The name purchase orders cite, renaming later re-files their orders"
        disabled={busy}
        autoFocus
        className="sm:col-span-2"
      />

      {renaming && orders > 0 && (
        <p className="-mt-2 flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/[0.07] px-3.5 py-2.5 text-xs leading-5 text-mute sm:col-span-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <span>
            <span className="font-medium text-ink">
              {formatNumber(orders)} purchase order{orders === 1 ? '' : 's'} name {original.name}
            </span>,{' '}
            saving re-titles every one of them to “{values.name.trim() || 'the new name'}”. Their
            receipts and payments follow the order; the stock ledger keeps the entries it already
            posted, because a movement reason records what was written at the time.
          </span>
        </p>
      )}

      <Input
        label="Business name"
        value={values.businessName}
        onChange={set('businessName')}
        error={errors.businessName}
        placeholder="Northwind Supplies Ltd"
        hint="The name on their invoice, if it differs"
        disabled={busy}
      />

      <Input
        label="Contact person"
        value={values.contact}
        onChange={set('contact')}
        error={errors.contact}
        placeholder="Grace Mwangi"
        hint="Who answers at the other end"
        disabled={busy}
      />

      <div className="mt-2 sm:col-span-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-mute/70">
          How to reach them
        </p>
      </div>

      <Input
        label="Email"
        type="email"
        value={values.email}
        onChange={set('email')}
        error={errors.email}
        placeholder="orders@supplier.example"
        disabled={busy}
      />

      <Input
        label="Phone"
        type="tel"
        value={values.phone}
        onChange={set('phone')}
        error={errors.phone}
        placeholder="+254 712 448 901"
        hint={
          digits > 0 && digits < 7
            ? `${digits} digit${digits === 1 ? '' : 's'} so far, a number needs at least 7`
            : 'Spaced as you like; the dial button strips it'
        }
        disabled={busy}
      />

      <Textarea
        label="Address"
        value={values.addressText}
        onChange={set('addressText')}
        error={errors.address}
        rows={3}
        placeholder={'Unit 7, Riverside Park\nNairobi, KE'}
        hint="One line per block. A trailing country code (KE, NG) groups the directory’s filters."
        disabled={busy}
        className="sm:col-span-2"
      />

      <p
        className={cn(
          '-mt-1 text-xs sm:col-span-2',
          routes.length === 0 ? 'text-warning' : 'text-mute/70',
        )}
      >
        {routes.length === 0
          ? 'With no email and no phone this is a note, not a supplier: nothing can be sent to them. The form asks for at least one.'
          : `Reachable by ${routes.join(' and ')}${values.contact.trim() ? `, ${values.contact.trim()}` : ''}.`}
      </p>

      <div className="mt-2 sm:col-span-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-mute/70">
          What they supply
        </p>
      </div>

      <Input
        label="Categories"
        value={values.categoriesText}
        onChange={set('categoriesText')}
        error={errors.categories}
        placeholder="Apparel, Accessories"
        hint="Comma separated, these must exist in your category master"
        disabled={busy}
        className="sm:col-span-2"
      />

      {stated.length > 0 && (
        <div className="-mt-2 flex flex-wrap gap-1.5 sm:col-span-2">
          {stated.map((category, index) => {
            const key = category.toLowerCase()
            const unknown = categoryOptions.length > 0 && !known.has(key)
            return (
              <Badge key={`${category}-${index}`} tone={unknown ? 'danger' : archived.has(key) ? 'neutral' : 'teal'}>
                {category}
                {unknown ? ', not in your master' : archived.has(key) ? ' (archived)' : ''}
              </Badge>
            )
          })}
        </div>
      )}

      <Input
        label="Quoted lead time (days)"
        type="number"
        min="0"
        max="365"
        value={values.leadTimeDays}
        onChange={set('leadTimeDays')}
        error={errors.leadTimeDays}
        placeholder="7"
        hint="What they promise. The record later shows what they actually take."
        disabled={busy}
      />

      <Select label="Status" value={values.status} onChange={set('status')} error={errors.status} disabled={busy}>
        {SUPPLIER_STATUS_LIST.map((spec) => (
          <option key={spec.value} value={spec.value}>
            {spec.label}
          </option>
        ))}
      </Select>

      {statusSpec && (
        <p className="-mt-2 text-xs text-mute/70 sm:col-span-2">{statusSpec.hint}</p>
      )}

      <Textarea
        label="Notes"
        value={values.notes}
        onChange={set('notes')}
        error={errors.notes}
        rows={3}
        placeholder="Payment terms, minimum order, who to chase when a delivery slips."
        hint={`${values.notes.trim().length}/500 characters`}
        disabled={busy}
        className="sm:col-span-2"
      />

      <p className="text-xs text-mute/70 sm:col-span-2">
        Orders held, money owed and delivery performance are not typed in anywhere on this form,
        they are counted from the purchase register, so this record cannot drift from it.
      </p>
    </form>
  )
}
