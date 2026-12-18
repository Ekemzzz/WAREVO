import { Building2 } from 'lucide-react'

import { AccessNote, Input, Select, Textarea } from '@/components/common'
import { fieldLabel, validateProfile } from '@/utils/settings'
import { FormFooter } from './meta'

// Stored profile → the text a form edits. Nulls become empty boxes, never "null". 
export function toProfileFormState(profile = {}) {
  return {
    name: profile.name ?? '',
    legalId: profile.legalId ?? '',
    industry: profile.industry ?? '',
    email: profile.email ?? '',
    phone: profile.phone ?? '',
    website: profile.website ?? '',
    address: profile.address ?? '',
  }
}

const same = (draftValue, storedValue) =>
  String(draftValue ?? '').trim() === String(storedValue ?? '').trim()

export function profileDirtyLabels(values, original) {
  const state = original ?? {}
  return Object.keys(values)
    .filter((key) => !same(values[key], state[key]))
    .map(fieldLabel)
}

// Draft → the patch `saveProfile` accepts. Trimmed; empty means "clear this field". 
export function toProfilePayload(values) {
  return {
    name: values.name,
    legalId: values.legalId,
    industry: values.industry,
    email: values.email,
    phone: values.phone,
    website: values.website,
    address: values.address,
  }
}

//  The business profile form.
 
//  Presentational, like SupplierForm: the page owns the values, the field errors and the
//  submit. Local checking is only ever an early warning. `validateProfile` is the same
//  rule the service runs before it writes, and the migration's column checks repeat it
//  inside PostgreSQL, so a value that slips past this form still cannot reach a row.
 
export function ProfileForm({
  values,
  original = null,
  errors = {},
  onChange,
  onSubmit,
  onRevert,
  busy = false,
  canManage = true,
  lockedReason = null,
  industryOptions = [],
  plan = null,
}) {
  const set = (key) => (event) => onChange(key, event.target.value)
  const dirty = profileDirtyLabels(values, original).length > 0
  // Same verdict the service will reach, taken before submit so the button can say why
  // it is refusing — and still not trusted, because the write re-runs it anyway.
  const verdict = validateProfile(values)

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <AccessNote>{lockedReason}</AccessNote>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Business name"
          value={values.name}
          onChange={set('name')}
          error={errors.name}
          hint="Printed on every invoice, order and report header"
          disabled={busy || !canManage}
          maxLength={80}
        />
        <Input
          label="Registration number"
          value={values.legalId}
          onChange={set('legalId')}
          error={errors.legalId}
          hint="Optional, shown on documents that need it"
          disabled={busy || !canManage}
          placeholder="ARD-0118724"
          maxLength={40}
        />
        <div className="sm:col-span-2">
          <Select
            label="Industry"
            value={values.industry}
            onChange={set('industry')}
            disabled={busy || !canManage}
          >
            <option value="">Not set</option>
            {industryOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </Select>
        </div>
        <Input
          label="Contact email"
          type="email"
          value={values.email}
          onChange={set('email')}
          error={errors.email}
          hint="Where suppliers and customers reach the business"
          disabled={busy || !canManage}
        />
        <Input
          label="Phone"
          value={values.phone}
          onChange={set('phone')}
          error={errors.phone}
          disabled={busy || !canManage}
        />
        <Input
          label="Website"
          value={values.website}
          onChange={set('website')}
          error={errors.website}
          placeholder="adaretail.co.ke"
          disabled={busy || !canManage}
        />
        <div className="sm:col-span-2">
          <Textarea
            label="Address"
            value={values.address}
            onChange={set('address')}
            error={errors.address}
            hint="One line, as it should be printed on a delivery note"
            rows={2}
            disabled={busy || !canManage}
            maxLength={240}
          />
        </div>
      </div>

      {plan && (
        <p className="flex items-center gap-2 text-xs text-mute">
          <Building2 className="h-3.5 w-3.5 text-mute/70" aria-hidden="true" />
          Plan on file: <span className="text-ink/90 capitalize">{plan}</span>
          <span className="text-mute/70">billing is not changed from this screen.</span>
        </p>
      )}

      {!verdict.ok && dirty && canManage && (
        <AccessNote tone="info">
          {verdict.errors[verdict.fields[0]]} Fix it before saving, nothing has been written yet.
        </AccessNote>
      )}

      <FormFooter
        dirty={dirty}
        dirtyLabels={profileDirtyLabels(values, original)}
        busy={busy}
        canSave={canManage && verdict.ok}
        lockedReason={null}
        onSave={onSubmit}
        onRevert={onRevert}
      />
    </form>
  )
}
