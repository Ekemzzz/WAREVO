// ---------------------------------------------------------------------------
// Settings vocabulary: what may be chosen, whether it is valid, and what it costs.
//
// One rule runs through this file: nothing here asserts a fact the platform
// cannot show. A currency label is read out of `Intl`, so the symbol and the
// decimal count are the ones `formatCurrency` will actually print; a time zone
// abbreviation and its offset are computed from the IANA database at the moment
// of reading, so Nairobi does not get a hardcoded "+3" that forgets nothing (and
// a zone with daylight saving cannot drift a whole hour out of step). A date
// format previews itself through the same formatter the pages use.
//
// Pure module: no records, no React, no Supabase. `settingsService` stores what
// passes validation here, and the forms ask it whether a field is acceptable.
// ---------------------------------------------------------------------------

import { formatCurrency, renderDate } from '@/utils/format'
import { NOTIFICATION_TYPE_LIST } from '@/utils/notifications'

export const INDUSTRIES = [
  'Retail & eCommerce',
  'Wholesale distribution',
  'Manufacturing',
  'Food & Beverage',
  'Pharmaceuticals',
  'Building materials',
]

/**
 * Currencies the workspace may be run in. The code list is a product decision —
 * which money this app is offered in — but every *figure* about a currency
 * (symbol, decimals, how 1234.5 prints) is asked of `Intl` rather than typed in,
 * so what the picker says and what a report renders cannot disagree.
 */
export const CURRENCIES = ['USD', 'KES', 'EUR', 'GBP', 'NGN', 'GHS', 'XAF', 'CAD', 'AUD', 'INR', 'CNY']

export const LANGUAGES = [
  { value: 'en-US', label: 'English (United States)' },
  { value: 'en-GB', label: 'English (United Kingdom)' },
  { value: 'en-KE', label: 'English (Kenya)' },
  { value: 'fr-FR', label: 'Français (France)' },
  { value: 'pt-PT', label: 'Português (Portugal)' },
  { value: 'sw-KE', label: 'Kiswahili (Kenya)' },
]

/**
 * Zones the workspace may be set to: the ones this business kind of app is run
 * from. Anything `Intl` accepts is still *valid* on read (an older stored value
 * is never thrown away) — the list is a picker, not a whitelist.
 */
export const TIMEZONES = [
  'Africa/Nairobi',
  'Africa/Lagos',
  'Africa/Accra',
  'Africa/Johannesburg',
  'Africa/Cairo',
  'Africa/Casablanca',
  'Europe/London',
  'Europe/Lisbon',
  'Europe/Berlin',
  'Europe/Istanbul',
  'Asia/Dubai',
  'Asia/Karachi',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'America/Mexico_City',
  'Australia/Sydney',
  'Pacific/Auckland',
]

const PARTS = { hour12: false, timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }

/** The browser's own zone, which is what the app has been rendering in all along. */
export function guessTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC'
  } catch (error) {
    return 'UTC'
  }
}

/** Does this runtime know the zone? An IANA id is not a string we may invent. */
export function isUsableTimeZone(value) {
  const zone = String(value ?? '').trim()
  if (!zone) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
    return true
  } catch (error) {
    return false
  }
}

/**
 * Everything the settings screen says about a zone, measured right now:
 * short name, offset, and the wall clock the business is working by.
 *
 * `abbr` comes from `timeZoneName: 'short'`, and the offset is the difference
 * between what the same instant reads as in the zone and as in UTC — so a zone
 * that shifts for daylight saving reports the shift instead of a stale label.
 */
export function timeZoneFacts(zone, now = new Date()) {
  const id = isUsableTimeZone(zone) ? zone : 'UTC'
  const at = now instanceof Date ? now : new Date(now)
  const stamp = Number.isNaN(at.getTime()) ? new Date() : at

  let clock = '—'
  let abbr = null
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: id,
      hour12: false,
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    })
    const parts = formatter.formatToParts(stamp).reduce((acc, part) => ({ ...acc, [part.type]: part.value }), {})
    clock = `${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`
    abbr = parts.timeZoneName ?? null
  } catch (error) {
    clock = '—'
  }

  return { id, abbr, clock, offset: offsetOf(id, stamp), valid: isUsableTimeZone(zone), at: stamp.toISOString() }
}

function offsetOf(zone, stamp) {
  try {
    const inZone = new Date(
      new Intl.DateTimeFormat('en-US', { ...PARTS, timeZone: zone }).format(stamp),
    )
    const inUtc = new Date(new Intl.DateTimeFormat('en-US', PARTS).format(stamp))
    const minutes = Math.round((inZone.getTime() - inUtc.getTime()) / 60000)
    const sign = minutes < 0 ? '−' : '+'
    const abs = Math.abs(minutes)
    const hours = String(Math.floor(abs / 60)).padStart(2, '0')
    const mins = String(abs % 60).padStart(2, '0')
    return { minutes, label: `UTC${sign}${hours}:${mins}`, short: `${sign}${hours}:${mins}` }
  } catch (error) {
    return { minutes: 0, label: 'UTC±00:00', short: '±00:00' }
  }
}

/** How a currency prints a figure, asked of the same formatter the pages use. */
export function currencyPreview(code, locale = 'en-US') {
  const sample = formatCurrency(1234.5, code, locale)
  const unit = formatCurrency(1, code, locale)
  return { sample, unit, decimals: decimalsOf(unit, locale, code) }
}

function decimalsOf(unit, locale, code) {
  const digits = String(unit).replace(/[^\d.,]/g, '').split(/[.,]/)
  if (digits.length < 2) return 0
  // A grouping separator can be the last character; only a real tail of digits counts.
  const tail = digits.at(-1)
  return /^\d+$/.test(tail) ? tail.length : 0
}

export function isKnownCurrency(code) {
  if (!/^[A-Z]{3}$/.test(String(code ?? ''))) return false
  try {
    new Intl.NumberFormat('en-US', { style: 'currency', currency: code })
    return true
  } catch (error) {
    return false
  }
}

/**
 * The date style options a workspace may pick.
 *
 * Deliberately no example text: an option that claims to print "13 Dec 2026" is a
 * claim about a locale, and it would be wrong for every other one. The picker renders
 * each choice through `dateFormatPreview`, which is the same `Intl` call the pages
 * make, so what the option shows is what the app does.
 */
export const DATE_FORMATS = [
  { value: 'll', label: 'Medium', hint: 'The app default' },
  { value: 'iso', label: 'ISO 8601', hint: 'Sortable, unambiguous' },
  { value: 'full', label: 'Full', hint: 'Weekday and long month name' },
]

/**
 * A style, rendered — in the zone the workspace runs on, so the preview of a date is
 * the date a person would read on the document. Both this and the pages go through
 * `renderDate`, so an option cannot promise a shape the app does not produce.
 */
export function dateFormatPreview(style, locale = 'en-US', zone = null, now = new Date()) {
  const date = now instanceof Date ? now : new Date(now)
  // Date only, because a preview that changes while you are reading it cannot be compared.
  return renderDate(date, style, locale, zone, { time: false })
}

export function formatDateAs(value, style = 'll', locale = 'en-US', zone = null, { time = true } = {}) {
  const date = value instanceof Date ? value : new Date(value)
  return renderDate(date, style, locale, zone, { time })
}

/**
 * A currency's own name, read out of `Intl` rather than typed into a list. Display
 * names are locale-sensitive, so the picker asks in the locale the form is set to and
 * falls back to the bare code when this runtime has no name for it.
 */
export function currencyName(code, locale = 'en-US') {
  const id = String(code ?? '').toUpperCase()
  if (!/^[A-Z]{3}$/.test(id)) return null
  try {
    const label = new Intl.DisplayNames([locale], { type: 'currency' }).of(id)
    return label && label !== id ? label : null
  } catch (error) {
    return null
  }
}

/** How an IANA zone id reads to a person: the city is the useful half. */
export function zoneParts(zone) {
  const id = String(zone ?? '').trim()
  const [region, ...rest] = id.split('/')
  const city = rest.join(' / ').replace(/_/g, ' ')
  return { id, region: region || null, city: city || null }
}

// ---- Validation ----------------------------------------------------------

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const PHONE_PATTERN = /^[+()\d][\d\s()+.-]{5,19}$/
const HOST_PATTERN = /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(\/\S*)?$/i

/**
 * Field-by-field reasons, so a form can put each one under its input instead of
 * showing "invalid". The rules are the ones the migration's columns repeat:
 * a name that is only whitespace never reaches the table, and an email without
 * an @ is not a route to a person.
 *
 * `currency` and `timeZone` are validated only when a value is given — see below.
 */
export function validateProfile(draft = {}) {
  const errors = {}
  const name = String(draft.name ?? '').trim()
  if (!name) errors.name = 'The business needs a name, it is printed on every document.'
  else if (name.length > 80) errors.name = 'Keep the name under 80 characters so it fits a document header.'

  const email = String(draft.email ?? '').trim()
  if (email && !EMAIL_PATTERN.test(email)) errors.email = 'That does not look like an email address.'

  const phone = String(draft.phone ?? '').trim()
  if (phone && !PHONE_PATTERN.test(phone)) errors.phone = 'Digits, spaces and + ( ) - only, at least six characters.'

  const website = String(draft.website ?? '').trim()
  if (website && !HOST_PATTERN.test(website)) errors.website = 'A web address like warevo.app or https://warevo.app.'

  const legalId = String(draft.legalId ?? '').trim()
  if (legalId.length > 40) errors.legalId = 'Registration numbers do not run to 40 characters.'

  // A currency or a zone that has not been chosen yet is a legal state, not an error:
  // the app then reads its system default and says that is what it is doing. What is
  // refused is a value that is present and cannot be rendered — and the Settings form
  // seeds both pickers with the effective value, so a save from the page always names
  // one while a partial write from anywhere else cannot be blocked for lacking it.
  const currency = draft.currency == null ? '' : String(draft.currency).trim()
  if (currency && !isKnownCurrency(currency)) errors.currency = 'Pick a currency this app can print.'

  const zone = draft.timeZone == null ? '' : String(draft.timeZone).trim()
  if (zone && !isUsableTimeZone(zone)) errors.timeZone = 'That time zone is not recognised by this browser.'

  const address = String(draft.address ?? '').trim()
  if (address.length > 240) errors.address = 'Keep the address under 240 characters.'

  return { ok: Object.keys(errors).length === 0, errors, fields: Object.keys(errors) }
}

/** The account half: a person's own details, which do not touch the workspace. */
export function validateAccount(draft = {}) {
  const errors = {}
  const name = String(draft.name ?? '').trim()
  if (!name) errors.name = 'A display name is what colleagues see on a record they open.'
  else if (name.length > 60) errors.name = 'Keep the display name under 60 characters.'

  const email = String(draft.email ?? '').trim()
  if (!email) errors.email = 'An account needs an address to be reached at.'
  else if (!EMAIL_PATTERN.test(email)) errors.email = 'That does not look like an email address.'

  const phone = String(draft.phone ?? '').trim()
  if (phone && !PHONE_PATTERN.test(phone)) errors.phone = 'Digits, spaces and + ( ) - only, at least six characters.'

  return { ok: Object.keys(errors).length === 0, errors, fields: Object.keys(errors) }
}

// ---- The business logo ---------------------------------------------------

/**
 * Logo ceiling, set by the store rather than by taste.
 *
 * In demo mode the logo is kept as a data URL in this browser, and localStorage
 * gives up somewhere around 5 MB per origin. 160 kB of image is already a
 * generous mark for a document header, and it keeps a second workspace setting
 * from failing to save because the first one filled the quota.
 */
export const LOGO_MAX_BYTES = 160 * 1024
export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']

export function logoProblem(file) {
  if (!file) return 'Choose an image file.'
  const type = String(file.type ?? '').toLowerCase()
  // Some pickers report an empty type; the extension is then the only evidence.
  const byName = /\.(png|jpe?g|webp|svg)$/i.exec(String(file.name ?? ''))?.[1]?.toLowerCase()
  const ok = LOGO_TYPES.includes(type) || (type === '' && byName != null)
  if (!ok) return 'A logo has to be PNG, JPEG, WebP or SVG.'
  if (Number(file.size) > LOGO_MAX_BYTES) {
    // Rounded up: "160 kB is over the 160 kB limit" is the message a floor produces,
    // and it reads like a contradiction.
    return `${Math.ceil(Number(file.size) / 1024)} kB is over the ${Math.round(LOGO_MAX_BYTES / 1024)} kB limit for an image embedded in the profile row.`
  }
  return null
}

/** Is a stored value something an <img> may be given, or is it junk from an old row? */
export function isLogoSrc(value) {
  const src = String(value ?? '')
  return src.startsWith('data:image/') || /^https:\/\//i.test(src)
}

export function logoBytes(value) {
  const src = String(value ?? '')
  if (!src.startsWith('data:')) return null
  const base64 = src.slice(src.indexOf(',') + 1)
  return Math.round((base64.length * 3) / 4)
}

// ---- Notification routing -----------------------------------------------

/**
 * The routing defaults: every type the feed can produce arrives in the app.
 *
 * Derived from `NOTIFICATION_TYPES` rather than written out again, so a seventh
 * type added to the vocabulary is automatically offered here instead of silently
 * never reaching anybody.
 */
export function defaultNotificationPreferences() {
  return NOTIFICATION_TYPE_LIST.reduce(
    (acc, type) => ({ ...acc, [type.value]: { inApp: true } }),
    {},
  )
}

/**
 * Fills any type a stored preference is missing.
 *
 * A row saved before a type existed must not quietly stop alerting: the default
 * is on, so an unlisted type is an unedited one, not a disabled one.
 */
export function withPreferenceDefaults(stored) {
  const base = defaultNotificationPreferences()
  if (!stored || typeof stored !== 'object') return base
  return Object.keys(base).reduce(
    (acc, key) => ({
      ...acc,
      [key]: { inApp: stored[key]?.inApp !== false },
    }),
    base,
  )
}

export const isInAppEnabled = (preferences, type) => preferences?.[type]?.inApp !== false

/** Which types a workspace has switched off, in words the disclosure can print. */
export function mutedPreferenceLabels(preferences) {
  return NOTIFICATION_TYPE_LIST.filter((type) => !isInAppEnabled(preferences, type.value)).map((type) => type.label)
}

// ---- Field names ----------------------------------------------------------

/**
 * The account card's boxes, and what each one is called in the audit trail.
 *
 * They get their own keys rather than reusing the profile's: `name` and `email` mean the
 * business on the profile form, and a log line that read "Business name changed to
 * Ada Kariuki" after somebody edited their own display name would be a false record.
 */
export const ACCOUNT_FIELDS = [
  { field: 'accountName', key: 'name', label: 'Account display name' },
  { field: 'accountEmail', key: 'email', label: 'Account email address' },
  { field: 'accountPhone', key: 'phone', label: 'Account phone' },
  { field: 'accountTitle', key: 'title', label: 'Account job title' },
]

/** Which of the account's boxes a save moved. Everything else stays out of the log. */
export function movedAccountFields(before = {}, after = {}) {
  return ACCOUNT_FIELDS.filter(
    (spec) => String(before[spec.key] ?? '').trim() !== String(after[spec.key] ?? '').trim(),
  ).map((spec) => spec.field)
}

/**
 * What each writable field is called in a sentence.
 *
 * The audit trail writes it, the change log renders it and a toast names the field it
 * just saved, so the three cannot drift into calling the same box three different
 * things. It lives here rather than in the service because it is vocabulary, not data.
 */
export const FIELD_LABELS = {
  name: 'Business name',
  legalId: 'Registration number',
  industry: 'Industry',
  email: 'Contact email',
  phone: 'Phone',
  website: 'Website',
  address: 'Address',
  currency: 'Currency',
  locale: 'Language',
  timeZone: 'Time zone',
  dateFormat: 'Date format',
  logo: 'Business logo',
  preferences: 'Alert routing',
  account: 'Your account details',
  ...Object.fromEntries(ACCOUNT_FIELDS.map((spec) => [spec.field, spec.label])),
}

export const fieldLabel = (field) => FIELD_LABELS[field] ?? field

// ---- Disclosures ---------------------------------------------------------

/**
 * What this module can and cannot promise, in the order a reviewer asks.
 * Kept as a function of the state so the page never hardcodes a claim that has
 * since become false.
 */
export function settingsLimits({ supabaseConfigured, logoStored, timeZone, storedAt }) {
  const limits = []
  if (!supabaseConfigured) {
    limits.push(
      'Demo mode: these settings are saved in this browser, so another device or another person on the team sees the workspace defaults rather than what you just chose. The same values move to the businesses table in supabase/migrations once a project is connected.',
    )
  }
  limits.push(
    supabaseConfigured
      ? 'Your own account details go to Supabase Auth, not to the workspace row: an address change runs through auth.updateUser and may wait for a confirmation click. The businesses table stores what belongs to the business.'
      : 'Account details are stored beside these settings in this browser, because there is no auth user to write them to. It also means your email is how the roster recognises you here, changing it switches which membership row answers for this session.',
  )
  if (logoStored) {
    limits.push(
      'The logo is held with the profile rather than in Storage: a Storage bucket arrives with the file step, and until then an embedded image is the only way a mark on a printed receipt survives a reload.',
    )
  }
  if (timeZone) {
    limits.push(
      `Timestamps are stored as instants and printed in ${timeZone} from now on, the same instant keeps one name across the team, whatever machine each of them is sitting at. Ages ("12 min ago") still count from this browser's clock.`,
    )
  }
  if (!storedAt) {
    limits.push('Nothing has been saved from this screen yet, so every figure below is the workspace default rather than a choice somebody made.')
  }
  return limits
}
