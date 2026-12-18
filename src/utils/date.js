// ---------------------------------------------------------------------------
// Date helpers for the UI layer.
//
// The mock dataset stores timestamps as human labels ('Today, 12:04 PM',
// '2 hours ago', 'Dec 10, 2026'). Supabase will return ISO strings, so every
// consumer goes through parseDate() rather than reading raw values — swapping
// the source needs no changes in the components.
// ---------------------------------------------------------------------------

const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
}

export const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000
const MINUTE_MS = 60 * 1000

export function startOfDay(value = new Date()) {
  const date = new Date(value)
  date.setHours(0, 0, 0, 0)
  return date
}

/** `value` is at most `days` old (inclusive of today). */
export function isWithinDays(value, days, now = new Date()) {
  const date = parseDate(value, now)
  if (!date) return false
  return date.getTime() >= startOfDay(now).getTime() - (days - 1) * DAY_MS
}

/** The calendar month short name a date falls in, e.g. 'Dec'. */
export function monthKey(date) {
  return date.toLocaleDateString('en-US', { month: 'short' })
}

// ---- Date windows --------------------------------------------------------
//
// The list pages all filter by a period, so the window lives here rather than in
// one page: a quick chip and a hand-picked from/to pair resolve through the same
// two functions, and a filter can never disagree with the label above the table.

/** Preset chips. The value is a day count, so 'Today' is a one-day window. */
export const DATE_RANGES = [
  { value: '1', label: 'Today' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
]

/**
 * Chips that name a calendar period instead of a length. A report has to be able to
 * say "this month" — a business closing a month wants the month, not the last 30
 * days — so the picker accepts both kinds and resolves them to the same `{from, to}`
 * pair of 'YYYY-MM-DD' strings that `withinWindow` already understands.
 */
export const CALENDAR_RANGES = [
  { value: 'this-month', label: 'This month' },
  { value: 'last-month', label: 'Last month' },
  { value: 'this-year', label: 'This year' },
]

/** 'YYYY-MM-DD' in local time, which is what <input type="date"> exchanges. */
export function isoDay(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** The {from, to} a chip stands for, so a chip can light up when it matches. */
export function presetWindow(days, now = new Date()) {
  const start = new Date(startOfDay(now).getTime() - (Number(days) - 1) * DAY_MS)
  return { from: isoDay(start), to: isoDay(now) }
}

/**
 * The {from, to} a named calendar period covers. A period still running stops at
 * today rather than claiming days that have not happened, so the chip and the rows
 * under it always describe the same span.
 */
export function calendarWindow(value, now = new Date()) {
  const today = startOfDay(now)
  const year = today.getFullYear()
  const month = today.getMonth()

  if (value === 'this-month') {
    return { from: isoDay(new Date(year, month, 1)), to: isoDay(today) }
  }
  if (value === 'last-month') {
    return {
      from: isoDay(new Date(year, month - 1, 1)),
      to: isoDay(new Date(year, month, 0)),
    }
  }
  if (value === 'this-year') {
    return { from: isoDay(new Date(year, 0, 1)), to: isoDay(today) }
  }
  return null
}

/** The window any chip stands for, day-count or calendar. */
export function chipWindow(option, now = new Date()) {
  const value = typeof option === 'string' ? option : option?.value
  const days = Number(value)
  if (Number.isFinite(days) && days > 0) return presetWindow(days, now)
  return calendarWindow(value, now)
}

/** How many calendar days an inclusive {from, to} window covers. */
export function daySpan({ from, to } = {}, now = new Date()) {
  if (!from && !to) return null
  const start = from ? new Date(`${from}T00:00:00`).getTime() : null
  const end = to
    ? new Date(`${to}T00:00:00`).getTime()
    : startOfDay(now).getTime()
  if (start == null || !Number.isFinite(start) || !Number.isFinite(end)) return null
  return Math.round((end - start) / DAY_MS) + 1
}

/**
 * The equally long window immediately before this one. Comparison figures are
 * always measured backwards off the rows themselves — a previous period is never
 * typed in, so a card can only show a delta that the register actually supports.
 */
export function previousWindow({ from, to } = {}, now = new Date()) {
  const days = daySpan({ from, to }, now)
  if (!days) return null
  const anchor = from
    ? new Date(`${from}T00:00:00`).getTime()
    : startOfDay(now).getTime()
  const end = anchor - DAY_MS
  return { from: isoDay(new Date(end - (days - 1) * DAY_MS)), to: isoDay(new Date(end)) }
}

/** Inclusive {from, to} timestamps for a preset, in local ms. */
export function rangeWindow(value, now = new Date()) {
  const days = Number(value)
  if (!Number.isFinite(days) || days <= 0) return null
  const end = startOfDay(now).getTime() + DAY_MS
  return { from: end - days * DAY_MS, to: end }
}

/**
 * Is a timestamp inside the window? Either shape is accepted: a preset day count
 * (`range`) or an inclusive `from`/`to` pair of 'YYYY-MM-DD'. The `to` day counts
 * whole, so a record stamped at 23:59 on the closing day is still in.
 */
export function withinWindow(value, { range = '', from = '', to = '', now = new Date() } = {}) {
  const at = parseDate(value, now)
  if (!at) return false
  const time = at.getTime()
  if (range) {
    const window = rangeWindow(range, now)
    if (window) return time >= window.from && time < window.to
  }
  if (from) {
    const start = new Date(`${from}T00:00:00`).getTime()
    if (Number.isFinite(start) && time < start) return false
  }
  if (to) {
    const end = new Date(`${to}T00:00:00`).getTime() + DAY_MS
    if (Number.isFinite(end) && time >= end) return false
  }
  return true
}

/**
 * Loose timestamp parser: Date, ISO string, 'Today, 4:48 PM', 'Yesterday',
 * '2 hours ago', '12 min ago' or 'Dec 10, 2026'. Returns null when unparseable
 * so callers can decide whether to keep the record.
 */
export function parseDate(value, now = new Date()) {
  if (!value) return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value

  const label = String(value).trim()
  const head = label.split(',')[0].trim().toLowerCase()
  const base = startOfDay(now)

  if (head === 'today') return new Date(base)
  if (head === 'yesterday') return new Date(base.getTime() - DAY_MS)

  const relative = label.match(/^(\d+)\s*(min|minute|hr|hour)s?\s*ago$/i)
  if (relative) {
    const amount = Number(relative[1])
    const unit = relative[2].toLowerCase().startsWith('min') ? MINUTE_MS : HOUR_MS
    return new Date(now.getTime() - amount * unit)
  }
  if (/^just now$/i.test(label)) return new Date(now)

  // 'Dec 10, 2026' | 'Dec 10' | 'Dec 08, 5:10 PM' | '2026-12-10T09:12:00Z'
  const iso = new Date(label)
  if (!Number.isNaN(iso.getTime()) && /\d{4}-\d{2}-\d{2}/.test(label)) return iso

  const textual = label.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:[,\s]+(\d{4}))?/i)
  const month = textual ? MONTHS[textual[1].slice(0, 3).toLowerCase()] : undefined
  if (textual && month != null) {
    const year = textual[3] ? Number(textual[3]) : now.getFullYear()
    // A future month/day belongs to last year's cycle (e.g. Jan on a Dec dataset).
    const date = new Date(year, month, Number(textual[2]))
    if (date.getTime() > now.getTime() + DAY_MS && !textual[3]) {
      date.setFullYear(year - 1)
    }
    return date
  }

  return Number.isNaN(iso.getTime()) ? null : iso
}
