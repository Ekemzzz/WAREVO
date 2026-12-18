import { CURRENCY_CODE, LOCALE } from '@/config/constants'
import { DAY_MS, parseDate, startOfDay } from '@/utils/date'

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS

// ---- The workspace seam --------------------------------------------------
//
// A currency, a locale, a zone and a date style belong to the business, not to the
// build. `sessionService` registers the getter here — utils never import a service,
// so the direction is the same one-way seam the category, sale and supplier
// registers already use — and every formatter below falls back to it before it
// falls back to the constant. That is what makes the Settings page's currency choice
// land on an invoice, a stock value and a report without a single formatter taking a
// currency argument.
//
// With nothing registered, or a settings module that has not loaded yet, every
// answer below is the system default, which is exactly what it was before a
// workspace could choose.
let workspaceFormat = null

export function registerWorkspaceFormat(getter) {
  workspaceFormat = typeof getter === 'function' ? getter : null
}

function prefs() {
  try {
    return workspaceFormat?.() ?? {}
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[WAREVO] the workspace format seam failed', error)
    return {}
  }
}

// Formatters are often handed straight to .map() or a chart tickFormatter,
// which pass extra positional arguments — ignore anything that isn't a real
// currency code / locale instead of throwing.
const pickCurrency = (value) =>
  typeof value === 'string' && /^[A-Za-z]{3}$/.test(value) ? value : prefs().currency || CURRENCY_CODE
const pickLocale = (value) =>
  typeof value === 'string' && value.length >= 2 ? value : prefs().locale || LOCALE
/** The business zone, or undefined so the runtime's own zone answers. */
const pickZone = () => {
  const zone = prefs().timeZone
  return typeof zone === 'string' && zone ? zone : undefined
}

/** Locale-formatted number, e.g. 12345 → "12,345". */
export function formatNumber(value, locale) {
  return new Intl.NumberFormat(pickLocale(locale)).format(value ?? 0)
}

/** Locale-formatted currency, e.g. 1234.5 → "$1,234.50". */
export function formatCurrency(value, currency, locale) {
  return new Intl.NumberFormat(pickLocale(locale), {
    style: 'currency',
    currency: pickCurrency(currency),
  }).format(value ?? 0)
}

/**
 * Currency without decimals, for tight slots: 1234.5 → "$1,235".
 * Keeps KPI cards and table cells from wrapping.
 */
export function formatCurrencyWhole(value, currency, locale) {
  return new Intl.NumberFormat(pickLocale(locale), {
    style: 'currency',
    currency: pickCurrency(currency),
    maximumFractionDigits: 0,
  }).format(value ?? 0)
}

/** Axis-label currency, e.g. 46910 → "$46.9k" (falls back to whole units below 1k). */
export function formatCompactCurrency(value, currency, locale) {
  return new Intl.NumberFormat(pickLocale(locale), {
    style: 'currency',
    currency: pickCurrency(currency),
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value ?? 0)
}

/** Percentage from an already-computed ratio, e.g. 0.124 → "12.4%". */
export function formatPercent(ratio, digits = 1, locale) {
  return new Intl.NumberFormat(pickLocale(locale), {
    style: 'percent',
    maximumFractionDigits: digits,
  }).format(ratio ?? 0)
}

/** Signed change label, e.g. 12.4 → "+12.4%", -4.2 → "-4.2%". */
export function formatDelta(value, digits = 1, suffix = '%') {
  if (value == null || Number.isNaN(value)) return '—'
  const rounded = value.toFixed(digits)
  return `${value > 0 ? '+' : ''}${rounded}${suffix}`
}

/**
 * The styles a workspace can pick on the Settings page, keyed by the same ids
 * `DATE_FORMATS` lists. `ll` is what the app has always printed, so a business that
 * has not chosen gets the strings every other screen already shows.
 */
export const DATE_STYLE_OPTIONS = {
  ll: { dateStyle: 'medium', timeStyle: 'short' },
  iso: { dateStyle: 'short', timeStyle: 'short' },
  full: { dateStyle: 'full', timeStyle: 'short' },
}

const partsOf = (date, locale, zone, options) =>
  new Intl.DateTimeFormat(locale, { ...options, ...(zone ? { timeZone: zone } : {}), hour12: false })
    .formatToParts(date)
    .reduce((acc, part) => (part.type === 'literal' ? acc : { ...acc, [part.type]: part.value }), {})

/**
 * One date, in one of the three styles, in the workspace's zone.
 *
 * `iso` is assembled from its parts rather than formatted through a locale, because
 * ISO 8601 is a standard and not a regional habit: a workspace that picks it wants
 * `2026-12-13` in every language, which is also the only one of the three that sorts
 * as text. `time: false` gives the date alone, which is what a picker's preview needs
 * so two options can be compared without one of them having moved.
 */
export function renderDate(date, style = 'll', locale = LOCALE, zone = null, { time = true } = {}) {
  if (Number.isNaN(date.getTime())) return '—'
  if (style === 'iso') {
    const parts = partsOf(date, 'en-GB', zone, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(time ? { hour: '2-digit', minute: '2-digit' } : {}),
    })
    const day = `${parts.year}-${parts.month}-${parts.day}`
    if (!time) return day
    return `${day} ${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`
  }
  const options = DATE_STYLE_OPTIONS[style] ?? DATE_STYLE_OPTIONS.ll
  const picked = time
    ? options
    : Object.fromEntries(Object.entries(options).filter(([key]) => key !== 'timeStyle'))
  return new Intl.DateTimeFormat(locale, { ...picked, ...(zone ? { timeZone: zone } : {}) }).format(date)
}

/** Date (or ISO string) → readable string; invalid dates render as an em dash. */
export function formatDate(value, options = null) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const workspace = prefs()
  // `.map(formatDate)` hands us an index, so only a real options object counts as an
  // override. A caller that names its own style owns it, zone included.
  if (typeof options === 'object' && options !== null) {
    return new Intl.DateTimeFormat(workspace.locale || LOCALE, options).format(date)
  }
  return renderDate(date, workspace.dateFormat ?? 'll', workspace.locale || LOCALE, workspace.timeZone ?? null)
}

/** Short calendar date, e.g. Dec 10, 2026 → "Dec 10". */
export function formatShortDate(value) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const zone = pickZone()
  return new Intl.DateTimeFormat(pickLocale(), { month: 'short', day: 'numeric', ...(zone ? { timeZone: zone } : {}) }).format(date)
}

/**
 * How long ago something happened: "just now", "12 min ago", "4 hr ago",
 * "yesterday", "Monday", then a calendar date. Used by the notification feed,
 * where the age of an alert is the point of showing it.
 *
 * Accepts anything utils/date parses, so a stored ISO timestamp and a demo
 * label read the same way. An unparseable value comes back as an em dash rather
 * than a made-up age.
 */
export function formatRelativeTime(value, now = new Date()) {
  const date = parseDate(value, now)
  if (!date) return '—'

  const diff = now.getTime() - date.getTime()
  // A stamp in the real future means clock skew, so quote the date instead of a
  // negative age. Anything inside a minute reads as "just now".
  if (diff < -MINUTE_MS) return formatDate(date)
  if (diff < MINUTE_MS) return 'just now'
  if (diff < HOUR_MS) return `${Math.floor(diff / MINUTE_MS)} min ago`

  const today = startOfDay(now).getTime()
  if (diff < DAY_MS && startOfDay(date).getTime() === today) {
    return `${Math.floor(diff / HOUR_MS)} hr ago`
  }

  const days = Math.round((today - startOfDay(date).getTime()) / DAY_MS)
  if (days === 1) return 'yesterday'
  const zone = pickZone()
  if (days > 1 && days < 7) {
    return new Intl.DateTimeFormat(pickLocale(), { weekday: 'long', ...(zone ? { timeZone: zone } : {}) }).format(date)
  }
  return new Intl.DateTimeFormat(pickLocale(), {
    month: 'short',
    day: 'numeric',
    ...(zone ? { timeZone: zone } : {}),
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(date)
}
