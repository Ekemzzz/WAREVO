import { useMemo } from 'react'
import {
  AlertTriangle,
  CalendarDays,
  Coins,
  Globe,
  Languages,
  RotateCcw,
} from 'lucide-react'

import { AccessNote, Button, Select } from '@/components/common'
import { cn } from '@/utils/cn'
import { formatCurrency } from '@/utils/format'
import {
  CURRENCIES,
  DATE_FORMATS,
  LANGUAGES,
  TIMEZONES,
  currencyName,
  currencyPreview,
  dateFormatPreview,
  guessTimeZone,
  timeZoneFacts,
  zoneParts,
} from '@/utils/settings'
import { FormFooter, SourceTag } from './meta'


//  Draft shape: an empty string is *not set*, which is a real state here and not a gap.

//  The form deliberately seeds from the chosen value rather than the effective one, so
//  a workspace that has never picked a currency sees "Not set — system default" instead
//  of a USD that looks like somebody's decision. Picking that same USD out of the list is
//  then visible as a change, because it is one: the row stops being a default.
 
export function toRegionalFormState(regional = {}) {
  return {
    currency: regional.currencyChosen ? regional.currency : '',
    locale: regional.localeChosen ? regional.locale : '',
    timeZone: regional.timeZone ?? '',
    dateFormat: regional.dateFormat ?? 'll',
  }
}

const LABELS = { currency: 'Currency', locale: 'Language', timeZone: 'Time zone', dateFormat: 'Date format' }

export function regionalDirtyLabels(values, original) {
  const state = original ?? {}
  return Object.keys(values)
    .filter((key) => String(values[key] ?? '') !== String(state[key] ?? ''))
    .map((key) => LABELS[key] ?? key)
}

/** Draft → patch. '' clears the override so the app falls back and says so. */
export function toRegionalPayload(values) {
  return {
    currency: values.currency,
    locale: values.locale,
    timeZone: values.timeZone,
    dateFormat: values.dateFormat,
  }
}

// Currency, language, time zone and date style — the four settings that change how every
//  other screen prints.

//  Everything shown as a fact here is measured, not remembered: a currency's symbol and
//  decimal count come from the same `Intl.NumberFormat` call a report will make, a zone's
//  abbreviation and offset come from the IANA database at this instant, and each date
//  style previews itself through `renderDate`, the function the pages actually use. A
//  person choosing Nairobi is therefore shown the thing they will get.
 
export function RegionalForm({
  values,
  original = null,
  regional = null,
  errors = {},
  onChange,
  onSubmit,
  onRevert,
  onResetDefaults,
  busy = false,
  canManage = true,
  lockedReason = null,
}) {
  const set = (key) => (event) => onChange(key, event.target.value)
  const dirtyList = regionalDirtyLabels(values, original)
  const dirty = dirtyList.length > 0

  // The effective half of every preview: what the app prints if this draft is saved.
  const previewCurrency = values.currency || regional?.currency || 'USD'
  const previewLocale = values.locale || regional?.locale || 'en-US'
  const browserZone = regional?.browserZone || guessTimeZone()
  const previewZone = values.timeZone || browserZone
  const zone = useMemo(() => timeZoneFacts(previewZone), [previewZone])
  const money = useMemo(
    () => ({
      exact: formatCurrency(1234.5, previewCurrency, previewLocale),
      whole: formatCurrency(46900, previewCurrency, previewLocale),
    }),
    [previewCurrency, previewLocale],
  )
  const zones = useMemo(() => {
    const list = [...TIMEZONES]
    if (!list.includes(browserZone)) list.unshift(browserZone)
    return list
  }, [browserZone])

  const clearing = dirtyList.length > 0 && !values.currency && !values.locale && !values.timeZone

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <AccessNote>{lockedReason}</AccessNote>

      {/* What the draft would print, live, so the choice can be read before it is saved. */}
      <div className="rounded-xl border border-edge bg-base/50 p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-mute/80">
          This is how figures would look
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Preview
            icon={Coins}
            label="Money"
            value={money.exact}
            caption={`${money.whole} on a whole-figure document`}
            tag={<SourceTag chosen={Boolean(values.currency)} defaultLabel={`System default (${regional?.currency ?? 'USD'})`} />}
          />
          <Preview
            icon={CalendarDays}
            label="Date and time"
            value={dateFormatPreview(values.dateFormat, previewLocale, previewZone)}
            caption={`A timestamp reads ${dateFormatPreview(values.dateFormat, previewLocale, previewZone, new Date('2026-12-13T10:30:00Z'))}`}
            tag={<SourceTag chosen={values.dateFormat !== 'll'} chosenLabel="Business choice" defaultLabel="App default" />}
          />
          <Preview
            icon={Globe}
            label="Business zone"
            value={zone.offset.label}
            caption={`${zone.abbr ?? previewZone} · local clock ${zone.clock}`}
            tag={<SourceTag chosen={Boolean(values.timeZone)} defaultLabel="Following this browser" />}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label="Currency"
          value={values.currency}
          onChange={set('currency')}
          error={errors.currency}
          hint="Every price, total, cost and margin in the workspace"
          disabled={busy || !canManage}
        >
          <option value="">
            Not set, system default ({regional?.currency ?? 'USD'})
          </option>
          {CURRENCIES.map((code) => (
            <option key={code} value={code}>
              {code}
              {currencyName(code, previewLocale) ? ` · ${currencyName(code, previewLocale)}` : ''},{' '}
              {currencyPreview(code, previewLocale).sample}
            </option>
          ))}
        </Select>

        <Select
          label="Language and region"
          value={values.locale}
          onChange={set('locale')}
          hint="Number grouping, date order and the words around them"
          disabled={busy || !canManage}
        >
          <option value="">Not set, system default ({regional?.locale ?? 'en-US'})</option>
          {LANGUAGES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label} ({option.value})
            </option>
          ))}
        </Select>

        <Select
          label="Time zone"
          value={values.timeZone}
          onChange={set('timeZone')}
          error={errors.timeZone}
          hint="Timestamps are stored as instants; this is the wall clock they are read on"
          disabled={busy || !canManage}
        >
          <option value="">Not set, follows this browser ({browserZone})</option>
          {zones.map((id) => {
            const parts = zoneParts(id)
            const facts = timeZoneFacts(id)
            return (
              <option key={id} value={id}>
                {parts.city ?? parts.id}
                {parts.region ? ` · ${parts.region}` : ''}, {facts.offset.label}
                {id === browserZone ? ' (this browser)' : ''}
              </option>
            )
          })}
        </Select>

        <div className="sm:col-span-2">
          <p className="mb-2 text-sm font-medium text-ink/90" id="date-style-label">
            Date format
          </p>
          <div
            role="radiogroup"
            aria-labelledby="date-style-label"
            className="grid grid-cols-1 gap-2 sm:grid-cols-3"
          >
            {DATE_FORMATS.map((option) => {
              const active = values.dateFormat === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={busy || !canManage}
                  onClick={() => onChange('dateFormat', option.value)}
                  className={cn(
                    'rounded-xl border px-3.5 py-3 text-left transition-colors disabled:opacity-60',
                    active
                      ? 'border-accent/60 bg-accent/[0.07]'
                      : 'border-edge bg-base/40 hover:border-teal/50',
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-ink">{option.label}</span>
                    <Languages className={cn('h-3.5 w-3.5', active ? 'text-accent' : 'text-mute/50')} aria-hidden="true" />
                  </span>
                  {/* The preview is rendered, not written: an option cannot promise a
                      shape the app does not produce. */}
                  <span className="mt-1 block font-mono text-xs text-teal-soft">
                    {dateFormatPreview(option.value, previewLocale, previewZone)}
                  </span>
                  <span className="mt-1 block text-[11px] text-mute">{option.hint}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {clearing && (
        <AccessNote tone="info">
          Saving clears the overrides you left on “Not set”, and those screens fall back to
          the system default again, the change log records that, too.
        </AccessNote>
      )}

      {regional && !regional.sameZone && values.timeZone && (
        <p className="flex items-start gap-2 text-xs leading-5 text-warning/90">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          The workspace runs on {values.timeZone} while this machine is on {browserZone}, so a
          timestamp here reads differently from the clock on the wall behind you.
        </p>
      )}

      {canManage && (regional?.currencyChosen || regional?.localeChosen || regional?.timeZoneChosen || (regional?.dateFormat ?? 'll') !== 'll') && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onResetDefaults}
          disabled={busy}
          className="-mt-1"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Drop every override and follow the system defaults
        </Button>
      )}

      <FormFooter
        dirty={dirty}
        dirtyLabels={dirtyList}
        busy={busy}
        canSave={canManage}
        onSave={onSubmit}
        onRevert={onRevert}
      />
    </form>
  )
}

function Preview({ icon: Icon, label, value, caption, tag }) {
  return (
    <div className="rounded-lg border border-edge bg-card/60 px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-mute/80">
        <Icon className="h-3 w-3" aria-hidden="true" />
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-ink">{value}</p>
      {caption && <p className="mt-0.5 text-[11px] leading-4 text-mute/80">{caption}</p>}
      <div className="mt-1.5">{tag}</div>
    </div>
  )
}
